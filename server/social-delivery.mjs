import {createHash,createHmac,randomUUID,timingSafeEqual} from 'node:crypto';
import {HttpError} from './platform.mjs';
import {ghlLocation} from './ghl-newsletter-client.mjs';
import {ghlSocialClient,ghlSocialUrl} from './ghl-social-client.mjs';
import {readNewsletterConnection,sealGhlToken,openGhlToken} from './newsletter-sync.mjs';
import {canAccess,reviewsKind} from './library-permissions.mjs';
import {esc,url,heading,form,input,hidden,select,button} from './studio-ui.mjs';
const configId='private:ghl-social-sync',service={service:true};
export const deliveryId=id=>'studio:social-delivery:'+createHash('sha256').update(id).digest('hex');
const path=id=>'/rest/v1/nufi_studio_items?select=id,payload,revision&id=eq.'+encodeURIComponent(id);
const approved=r=>r?.fields?.socialPost?.enabled===true&&r.status==='Approved'&&r.approval?.revision===r.revision;
const platforms={Instagram:'instagram',Facebook:'facebook',TikTok:'tiktok',LinkedIn:'linkedin',YouTube:'youtube',Pinterest:'pinterest'};
const mediaTypes=new Set(['image/jpeg','image/png','video/mp4','video/webm']);
export async function socialConnection(api){return (await api('/rest/v1/nufi_library_display?select=payload&id=eq.'+configId,service))[0]?.payload||{};}
export async function socialDeliveryState(api,id){return (await api(path(deliveryId(id)),service))[0];}
export function deliveryMediaUrl(r,file,env,now=Date.now()){
 if(!approved(r)||!env.NUFI_GHL_SEAL_KEY)throw new HttpError(403,'Only a currently approved asset can be transferred.');
 const base=env.NUFI_NOTIFICATION_BASE_URL||'https://team.nutrition.fitness';if(new URL(base).origin!=='https://team.nutrition.fitness')throw new HttpError(503,'Configure the team website as the social transfer origin.');
 const params=new URLSearchParams({id:r.id,revision:String(r.revision),file:file.id,expires:String(now+15*60*1000)});
 const signature=createHmac('sha256',env.NUFI_GHL_SEAL_KEY).update(params.toString()).digest('hex');return base+'/api/social-media?'+params+'&signature='+signature;
}
export function verifyDeliveryMedia(params,env,now=Date.now()){
 const expires=Number(params.get('expires'));if(!env.NUFI_GHL_SEAL_KEY||!Number.isSafeInteger(expires)||expires<now||expires>now+16*60*1000)throw new HttpError(403,'This media transfer link expired.');
 const signed=new URLSearchParams(['id','revision','file','expires'].map(k=>[k,params.get(k)||'']));
 const expected=createHmac('sha256',env.NUFI_GHL_SEAL_KEY).update(signed.toString()).digest('hex'),actual=params.get('signature')||'';
 if(!/^[a-f0-9]{64}$/.test(actual)||!timingSafeEqual(Buffer.from(expected),Buffer.from(actual)))throw new HttpError(403,'Invalid media transfer link.');
}
export function socialPostPayload(r,mode,accounts,media,now=Date.now()){
 if(!approved(r))throw new HttpError(409,'Approve the current post and its assets before sending to GHL.');
 if(!['manual','auto'].includes(mode))throw new HttpError(400,'Choose manual or automatic scheduling.');
 const s=r.fields.socialPost,accountIds=[];
 for(const channel of s.channels){const candidates=accounts.filter(a=>a.platform?.toLowerCase()===platforms[channel]&&!a.isExpired&&(!a.locationId||a.locationId===ghlLocation));if(candidates.length!==1)throw new HttpError(400,'GHL needs one connected '+channel+' account. Check Connections before scheduling.');accountIds.push(candidates[0].id);}
 if(!accountIds.length)throw new HttpError(400,'Choose at least one social channel.');
 const summary=[r.fields.body,s.hashtags].filter(Boolean).join('\n\n');
 const max=Math.min(...s.channels.map(c=>({Instagram:2200,Facebook:63206,TikTok:2200,LinkedIn:3000,YouTube:5000,Pinterest:800})[c]||2200));if(summary.length>max)throw new HttpError(400,'Shorten the caption and hashtags for the selected channels before approval.');
 if(s.format!=='Text'&&!media.length)throw new HttpError(400,'Add a JPEG, PNG, MP4 or WebM export for GHL. Source ZIPs and PDFs stay in the workspace.');
 if(s.files?.some(f=>f.type==='image/webp'))throw new HttpError(400,'Export WebP images as JPEG or PNG before sending to GHL.');
 const type=s.format==='Reel'?'reel':s.format==='Story'?'story':'post';
 if(type==='reel'&&(media.length!==1||!media[0].type.startsWith('video/')))throw new HttpError(400,'A reel needs exactly one video.');
 if(mode==='auto'&&type==='story')throw new HttpError(400,'Use manual scheduling for stories so their caption and platform settings can be checked in GHL.');
 if(mode==='auto'&&s.channels.some(c=>['YouTube','Pinterest'].includes(c)))throw new HttpError(400,'Use manual scheduling for YouTube or Pinterest to finish platform-specific settings in GHL.');
 if(mode==='auto'&&(!Number.isFinite(Date.parse(s.publishAt))||Date.parse(s.publishAt)<now+60000))throw new HttpError(400,'Choose a planned time at least one minute in the future.');
 return {accountIds,summary,media,status:mode==='auto'?'scheduled':'draft',type,mediaOptimization:true,...(mode==='auto'?{scheduleDate:s.publishAt}:{}),...(s.channels.includes('TikTok')?{tiktokPostDetails:{privacyLevel:'PUBLIC_TO_EVERYONE',enableComment:true,enableDuet:false,enableStitch:false}}:{})};
}
async function saveState(api,row,fields){
 const document={id:row.id,kind:'settings',title:'GHL social transfer',status:'Draft',fields:{socialDelivery:true,...fields}};
 const saved=await api('/rest/v1/rpc/nufi_studio_save',{service:true,method:'POST',payload:{item:row.id,expected:row.revision||0,document,editor_name:'system:social-delivery'}});
 if(!saved?.length)throw new HttpError(409,'Another transfer is already handling this post.');return {...saved[0],id:row.id,payload:document};
}
export async function queueSocialDelivery(r,mode,api){
 if(!approved(r)||!['manual','auto'].includes(mode))throw new HttpError(400,'Approve this post and choose a GHL destination.');
 let row=await socialDeliveryState(api,r.id);
 if(row){const f=row.payload.fields;if(f.sourceRevision!==r.revision&&(f.postId||f.pendingCreate))throw new HttpError(409,'A previous approved version exists in GHL. Check that copy before transferring a replacement.');if(f.sourceRevision===r.revision){if(f.mode!==mode)throw new HttpError(409,'This version already has a GHL transfer mode. Open GHL to change its schedule.');return row;}}
 return saveState(api,row||{id:deliveryId(r.id),revision:0},{sourceId:r.id,sourceRevision:r.revision,mode,status:'queued',media:{},requestedAt:new Date().toISOString()});
}
export async function transferSocial({record,api,env,client,now=Date.now()}){
 let row=await socialDeliveryState(api,record.id);if(!row)return {status:'not-requested'};
 let state={...row.payload.fields,media:{...row.payload.fields.media}};
 if(state.sourceRevision!==record.revision||!approved(record)){await saveState(api,row,{...state,status:'stale',detail:'The source changed. Approve the current version before transferring.'});return {status:'stale'};}
 if(['draft','scheduled','needs-check'].includes(state.status))return {status:state.status};
 if(state.pendingCreate){if(!state.leaseUntil||Date.parse(state.leaseUntil)<=now)await saveState(api,row,{...state,status:'needs-check',detail:'GHL may have received this post. Check Social Planner before any replacement transfer.'});return {status:'needs-check'};}
 if(state.leaseUntil&&Date.parse(state.leaseUntil)>now)return {status:'busy'};
 const lease=randomUUID();state={...state,lease,leaseUntil:new Date(now+3*60*1000).toISOString(),status:'transferring'};
 row=await saveState(api,row,state);const persist=async()=>{row=await saveState(api,row,state);};
 try{
  if(!client){const connection=await socialConnection(api);if(!connection.enabled||!connection.sealedToken)throw new HttpError(503,'Connect GHL Social Planner under Connections.');client=ghlSocialClient(openGhlToken(connection.sealedToken,env),fetch,connection.apiVersion||'v3');}
  const accounts=await client.accounts();
  const exports=(record.fields.socialPost.files||[]).filter(f=>mediaTypes.has(f.type));
  // Validate the full post before any external media or post is created.
  socialPostPayload(record,state.mode,accounts,exports.map(f=>({type:f.type,url:'https://example.invalid/validation'})),now);
  for(const file of exports){if(!state.media[file.id]){state.media[file.id]=await client.upload(deliveryMediaUrl(record,file,env,now),file.name);await persist();}}
  const [fresh]=await api(path(record.id),service);if(!fresh||fresh.revision!==record.revision||!approved({...fresh.payload,revision:fresh.revision}))throw new HttpError(409,'The approved post changed during transfer. Nothing was scheduled.');
  const body=socialPostPayload(record,state.mode,accounts,exports.map(f=>({type:f.type,url:state.media[f.id],caption:f.name})),Date.now());
  state.pendingCreate=true;await persist();
  let remote;try{remote=await client.create(body);}catch(e){if(e.upstreamStatus>=400&&e.upstreamStatus<500)state.pendingCreate=false;throw e;}
  if(!remote?._id||remote.status!==body.status)throw new HttpError(503,'GHL did not confirm the expected post state. Check Social Planner before retrying.');
  state={...state,pendingCreate:false,postId:remote._id,status:remote.status,syncedAt:new Date().toISOString(),detail:remote.status==='scheduled'?'Scheduled in GHL for '+new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/London',dateStyle:'medium',timeStyle:'short'}).format(new Date(record.fields.socialPost.publishAt))+' UK time':'Saved in GHL for manual scheduling.',lease:null,leaseUntil:null};await persist();return {status:state.status,postId:state.postId};
 }catch(e){state={...state,status:state.pendingCreate?'needs-check':'failed',detail:e instanceof HttpError?e.message:'GHL could not confirm this transfer.',lease:null,leaseUntil:null};await persist();return {status:state.status};}
}
export async function runSocialTransfers({api,env,fetcher=fetch}){
 const connection=await ensureSocialConnection(api,env,fetcher);if(!connection.enabled)return {connection:'needs-attention',results:[]};
 const rows=await api('/rest/v1/nufi_studio_items?select=id,payload,revision&id=like.studio:social-delivery:*&payload->fields->>status=in.(queued,failed,transferring)&order=updated_at.asc&limit=2',service),results=[];
 for(const row of rows.filter(r=>['queued','failed','transferring'].includes(r.payload.fields.status)).slice(0,2)){const [source]=await api(path(row.payload.fields.sourceId),service);if(source)results.push(await transferSocial({record:{...source.payload,id:source.id,revision:source.revision},api,env}));}return {results};
}
export function socialDeliveryPanel(r,state,data){
 const eligible=approved(r)&&(data.actor.role==='admin'||reviewsKind(data.actor,'campaign')&&(!r.fields.socialPost.reviewerId||r.fields.socialPost.reviewerId===data.actor.id));
 const s=state?.payload?.fields;return '<section class="panel social-delivery"><h2>GHL scheduling</h2><p>'+esc(s?.detail||'After approval, send the caption and approved assets to GHL as a draft or schedule them for the planned time.')+'</p>'+(s?'<p><strong>'+esc({queued:'Transfer queued',transferring:'Transferring to GHL',draft:'GHL draft saved',scheduled:'Scheduled in GHL',failed:'Transfer needs attention','needs-check':'Check GHL before retrying'}[s.status]||s.status)+'</strong></p>':'')+(eligible&&!s?.postId&&!s?.pendingCreate?form('social-deliver',hidden('id',r.id)+hidden('revision',r.revision)+select('deliveryMode','After approval',{manual:'Manual — save a draft in GHL',auto:'Auto — schedule at the planned time'},s?.mode||'manual'),{section:'social',id:r.id},s?'Retry GHL transfer':'Send approved post to GHL'):'')+(s?.postId?'<p class="meta">Changes here do not alter the GHL copy. Manage any existing schedule in GHL.</p>':'')+button('Open GHL Social Planner',ghlSocialUrl)+'</section>';
}
export async function socialConnectionPanel(data,api){
 if(data.actor.role!=='admin')return '';const c=await socialConnection(api);
 return '<section class="panel"><h2>GHL Social Planner</h2><p>'+(c.enabled?'Connected':'Not connected')+'</p>'+(c.detail?'<p role="status">'+esc(c.detail)+'</p>':'')+'<p>Approval can save a GHL draft for manual scheduling, or schedule at the approved planned time. Connect one active account for each selected channel.</p>'+form('ghl-social-connect',input('token','GHL private integration token','','password','autocomplete="off"')+'<p>Leave blank to check the existing newsletter token. Required scopes: socialplanner/account.readonly, socialplanner/post.write, medias.write.</p>',{section:'connections'},'Connect / check Social Planner')+button('Open GHL Social Planner',ghlSocialUrl)+'</section>';
}
export async function connectSocial(f,data,api,env,fetcher=fetch){
 if(data.actor.role!=='admin')throw new HttpError(403,'Administrator access is required.');
 const prior=await socialConnection(api),newsletter=await readNewsletterConnection(api),sealed=prior.sealedToken||newsletter.sealedToken,token=f.token?.trim()||(sealed?openGhlToken(sealed,env):'');
 let accounts,apiVersion=prior.apiVersion||'v3';try{accounts=await ghlSocialClient(token,fetcher,apiVersion).accounts();}catch(e){if(e.upstreamStatus!==401||apiVersion!=='v3')throw e;apiVersion='2021-07-28';accounts=await ghlSocialClient(token,fetcher,apiVersion).accounts();}if(!accounts.length)throw new HttpError(400,'Connect your social accounts in GHL Social Planner first.');
 await api('/rest/v1/nufi_library_display?on_conflict=id',{service:true,method:'POST',headers:{Prefer:'resolution=merge-duplicates'},payload:{id:configId,payload:{enabled:true,apiVersion,lastCheckVersion:2,sealedToken:sealGhlToken(token,env),locationId:ghlLocation,connectedAt:new Date().toISOString(),connectedBy:data.actor.id,checkedAt:new Date().toISOString(),detail:'Connected account access verified.'}}});
}

export async function ensureSocialConnection(api,env,fetcher=fetch){
 const current=await socialConnection(api);if(current.enabled&&current.sealedToken)return current;
 if(current.lastCheckVersion===2&&current.checkedAt&&Date.now()-Date.parse(current.checkedAt)<15*60*1000)return current;
 try{await connectSocial({},{actor:{role:'admin',id:'system:social-connection-check'}},api,env,fetcher);return await socialConnection(api);}
 catch(e){const result={...current,enabled:false,lastCheckVersion:2,checkedAt:new Date().toISOString(),detail:e instanceof HttpError?e.message:'GHL Social Planner access could not be checked.'};await api('/rest/v1/nufi_library_display?on_conflict=id',{service:true,method:'POST',headers:{Prefer:'resolution=merge-duplicates'},payload:{id:configId,payload:result}});return result;}
}
