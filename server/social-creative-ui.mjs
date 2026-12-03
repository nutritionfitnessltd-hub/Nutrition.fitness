import {randomUUID} from 'node:crypto';
import {createGatewayProvider} from '@ai-sdk/gateway';
import {HttpError} from './platform.mjs';
import {esc,url,heading,button,form,hidden,input,textarea,select,list} from './studio-ui.mjs';
import {canAccess,canReadContent} from './library-permissions.mjs';
import {channels,formats,isSocialPost,socialRecord} from './social-schedule.mjs';
import {socialFiles} from './social-files.mjs';
import {creativeAccess,isCreative,isGeneration,ownsCreative,createCreative,saveCreative,queueCreativeJob} from './social-creative.mjs';
import {saveRecord} from './studio-store.mjs';
const route='social-studio',go=id=>url(route,id?{id}:{}),version=r=>hidden('id',r.id)+hidden('revision',r.revision);
const labels={queued:'Queued',running:'Generating',waiting:'Rendering video',materialize:'Saving drafts',completed:'Ready to edit',failed:'Needs attention',unknown:'Check generation'};
const panel=(title,body)=>'<section class="panel"><h2>'+esc(title)+'</h2>'+body+'</section>';
const status=r=>'<span class="studio-status">'+esc(labels[r.fields.state]||r.fields.state||r.status)+'</span>';
function briefForm(data,r){
 const b=r?.fields.brief||{},sources=data.items.filter(x=>['recipe','article','ebook','product','programme','course','communication','mealplan'].includes(x.kind)&&x.status!=='Archived'&&canReadContent(data,x));
 const body=(r?version(r):hidden('requestId',randomUUID()))+
 '<div class="creative-grid">'+input('title','Working title',b.title||'','text','required maxlength="160"')+select('mode','What are you creating?',{post:'Individual post',campaign:'Full campaign'},b.mode||'post')+select('format','Format',Object.fromEntries(formats.map(x=>[x,x])),b.format||'Post')+input('count','Posts in campaign',b.count||7,'number','min="1" max="30"')+'</div>'+
 textarea('brief','Tell the studio what you need',b.brief||'',5).replace('<textarea ','<textarea required maxlength="8000" placeholder="For example: create a week of practical high-protein breakfast ideas promoting our recipe book. Include a carousel and ideas for short videos." ')+
 '<fieldset><legend>Where will it appear?</legend><div class="creative-platforms">'+channels.map((c,i)=>'<label><input type="checkbox" name="channel'+i+'" value="1"'+((b.channels||['Instagram']).includes(c)?' checked':'')+'>'+esc(c)+'</label>').join('')+'</div></fieldset>'+
 '<div class="creative-grid">'+select('sourceId','Use existing content (optional)',{'':'Start from my brief',...Object.fromEntries(sources.sort((a,b)=>a.title.localeCompare(b.title)).map(x=>[x.id,x.title+' · '+x.kind]))},b.sourceId||'')+input('audience','Audience',b.audience||'')+input('goal','Goal',b.goal||'')+input('offer','Product or offer (verified details)',b.offer||'')+input('tone','Tone',b.tone||'Friendly, practical and credible')+input('callToAction','Call to action',b.callToAction||'')+input('start','First planned date (optional)',b.start||'','date')+input('end','Last planned date (optional)',b.end||'','date')+'</div>';
 return form(r?'creative-save':'creative-create',body,{section:route,...(r?{id:r.id}:{})},r?'Save brief':'Create workspace');
}
function jobCard(r){return '<div class="creative-job"><div><strong>'+esc(r.title)+'</strong><small>'+esc(r.fields.createdAt?.slice(0,16).replace('T',' ')||'')+'</small></div>'+status(r)+button('Open progress',go(r.id))+'</div>';}
function generationPage(job,data){
 const f=job.fields,busy=['queued','running','waiting','materialize'].includes(f.state),posts=(f.postIds||[]).map(id=>data.byId.get(id)).filter(Boolean);
 return heading(job.title,'Every generated output stays a draft.',button('Back to studio',go()))+
 panel('Generation progress','<div '+(busy?'data-creative-progress':'')+'>'+status(job)+'<p role="status">'+esc(f.detail||(busy?'You can leave this page. Generation continues in the background. This page checks progress automatically.':'Your results are saved below.'))+'</p>'+(f.kind==='image'?'<p>'+Number(f.completedCount||0)+' of '+Number(f.count)+' images saved.</p>':'')+'</div>')+
 (f.kind==='plan'?panel('Campaign posts',list(posts,p=>'<div><strong>'+esc(p.title)+'</strong><small>'+esc(p.status)+'</small></div>'+button('Edit and review',url('social',{id:p.id})),'Posts will appear here when generation finishes.')):panel('Your post',button('Open post and media',url('social',{id:f.sourceId}),true)))+
  (f.state==='completed'?'<p class="meta">Review the copy and media, choose the planned time, then submit each post to the approval queue.</p>':'')+
  (f.state==='failed'&&(f.plan||f.pendingFile||f.operation)?form('creative-resume',version(job),{section:route,id:job.id},'Resume saved generation'):'')+
 '';
}
function mediaPage(post,data){
 const s=post.fields.socialPost,jobs=data.items.filter(r=>isGeneration(r)&&r.fields.sourceId===post.id&&ownsCreative(data.actor,r)).sort((a,b)=>(b.fields.createdAt||'').localeCompare(a.fields.createdAt||'')),running=jobs.some(r=>['queued','running','waiting','materialize'].includes(r.fields.state));
 const fields=version(post)+hidden('postId',post.id)+hidden('requestId',randomUUID());
 const prompt=textarea('prompt','Describe the visual or video',[s.creativeBrief,s.videoScript?'Video script: '+s.videoScript:''].filter(Boolean).join('\n\n'),6).replace('<textarea ','<textarea required maxlength="8000" ');
 const settings='<div class="creative-grid">'+select('aspect','Shape',{'9:16':'Vertical · Reels / TikTok','16:9':'Landscape','1:1':'Square (images only)'},'9:16')+select('media','Create',{image:'AI images / carousel',video:'AI video'},['Reel','Video','Story'].includes(s.format)?'video':'image')+input('images','Images / slides',s.format==='Carousel'?Math.max(2,s.slideText?.length||5):1,'number','min="1" max="10"')+select('duration','Video length',{'4':'4 seconds','6':'6 seconds','8':'8 seconds'},'8')+select('audio','Video audio',{yes:'Generate audio',no:'Silent clip'},'yes')+'</div>';
 return heading('Create media',post.title,button('Back to post',url('social',{id:post.id})))+
 panel('AI images & video','<p>Generate ready-to-review visuals for this post. Video uses Veo via the connected AI Gateway. An AI request uses your service credit. Videos are short clips; describe any speech, sound and on-screen text in the brief.</p><p>Save your post first. Wait for generation to finish before editing or submitting it. Generated files stay private until approval.</p>'+
 (s.videoScript?'<details><summary>Video script</summary><pre class="source-text">'+esc(s.videoScript)+'</pre></details>':'')+
 (s.slideText?.length?'<details><summary>Carousel slide copy</summary><ol>'+s.slideText.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ol></details>':'')+
 (running?'<p>A generation is running. Open its progress below.</p>':post.status!=='Draft'?'<p>Save the post as a draft before generating media.</p>':canAccess(data.actor,'ai')?form('creative-media',fields+prompt+settings,{section:route,id:post.id},'Generate media'):'<p>Ask your administrator to enable AI drafting for your account.</p>'))+
 panel('Current media',socialFiles(post)||'<p>No media yet.</p>')+panel('Generation history',jobs.map(jobCard).join('')||'<p>No generations yet.</p>');
}
export function socialCreativePage(params,data){
 creativeAccess(data.actor);const id=params.get('id'),r=id&&data.byId.get(id);
 if(id){
  if(isSocialPost(r))return '<div class="creative-studio">'+mediaPage(socialRecord(data,id,true),data)+'</div>';
  if(!r||!ownsCreative(data.actor,r)||!isCreative(r)&&!isGeneration(r))throw new HttpError(404,'This studio workspace is unavailable.');
  if(isGeneration(r))return '<div class="creative-studio">'+generationPage(r,data)+'</div>';
  const posts=data.items.filter(x=>isSocialPost(x)&&x.fields.socialCreativeId===r.id),jobs=data.items.filter(x=>isGeneration(x)&&x.fields.sourceId===r.id).sort((a,b)=>(b.fields.createdAt||'').localeCompare(a.fields.createdAt||''));
  return '<div class="creative-studio">'+heading(r.title,'Your brief, campaign drafts and generated media in one workspace.',button('All workspaces',go()))+
   panel('Build your content','<p>Generate editable captions, hooks, hashtags, visual briefs, carousel copy and video scripts. Each generation creates a new set of drafts.</p>'+(canAccess(data.actor,'ai')?form('creative-generate',version(r)+hidden('requestId',randomUUID()),{section:route,id:r.id},'Generate '+(r.fields.brief.mode==='post'?'post':'campaign')):'<p>AI drafting permission is required to generate.</p>'))+
   panel('Your posts',list(posts,p=>'<div><strong>'+esc(p.title)+'</strong><small>'+esc(p.fields.socialPost.format)+' · '+esc(p.status)+'</small></div><div class="studio-actions">'+button('Edit / submit for approval',url('social',{id:p.id}))+button('Create AI media',go(p.id))+'</div>','Generate from your brief to create the first drafts.'))+
   panel('Your brief',briefForm(data,r))+panel('Generation history',jobs.map(jobCard).join('')||'<p>No generations yet.</p>')+'</div>';
 }
 const work=data.items.filter(r=>isCreative(r)&&ownsCreative(data.actor,r)).sort((a,b)=>(b.fields.createdAt||'').localeCompare(a.fields.createdAt||''));
 const jobs=data.items.filter(r=>isGeneration(r)&&ownsCreative(data.actor,r)&&['queued','running','waiting','materialize'].includes(r.fields.state));
 return '<div class="creative-studio">'+heading('Social Content Studio','From an idea to posts, campaigns, images and AI videos.',button('Content schedule',url('social')))+
  '<div class="creative-intro"><span>1. Brief</span><span>2. Generate & edit</span><span>3. Approve</span><span>4. Schedule in GHL</span></div>'+
  (jobs.length?panel('In progress',jobs.map(jobCard).join('')):'')+panel('Create what you need',briefForm(data))+
  panel('Your workspaces',list(work,r=>'<div><strong>'+esc(r.title)+'</strong><small>'+esc(r.fields.brief.mode==='campaign'?'Campaign':'Individual post')+' · '+Number(r.fields.postIds?.length||0)+' drafts</small></div>'+button('Open workspace',go(r.id)),'Your saved workspaces will appear here.'))+
  (data.actor.role==='admin'?panel('AI video connection','<p>'+esc(data.byId.get('studio:social-ai-connection')?.fields.detail||'Check the live video connection and available service credit.')+'</p>'+form('creative-check-connection','',{section:route},'Check video connection')):'')+'</div>';
}
export async function socialCreativeRequest(req,res,{params,data,api,env}){
 const submitted=typeof req.body==='string'?Object.fromEntries(new URLSearchParams(req.body)):req.body||{};
 creativeAccess(data.actor);if(req.method==='GET')return '<link rel="stylesheet" href="/social-creative.css"><link rel="stylesheet" href="/social-schedule.css">'+socialCreativePage(params,data)+'<script src="/social-creative.js" type="module"></script>';if(req.method!=='POST')throw new HttpError(405,'Use the studio forms.');
 if(submitted.action==='creative-check-connection'){
  if(data.actor.role!=='admin')throw new HttpError(403,'Administrator access is required to check the AI connection.');
  let detail,ready=false;try{const credits=await createGatewayProvider({...(env.AI_GATEWAY_API_KEY?{apiKey:env.AI_GATEWAY_API_KEY}:{})}).getCredits();ready=Number(credits.balance)>0;detail=ready?'Video connection ready. Available AI Gateway credit: $'+Number(credits.balance).toFixed(2)+'.':'The video connection is authenticated but needs AI Gateway credit before generating clips.';}catch{detail='The video connection could not be confirmed. Check AI Gateway access and credit in Vercel.';}
  const id='studio:social-ai-connection',old=data.byId.get(id);await saveRecord(api,data.actor,{id,kind:'settings',title:'Social AI connection',status:'Draft',createdBy:data.actor.id,fields:{detail,ready,checkedAt:new Date().toISOString()}},old?.revision||0);
  res.statusCode=303;res.setHeader('Location',go().replaceAll('&amp;','&'));res.end();return;
 }
 if(submitted.action==='creative-resume'){
  creativeAccess(data.actor,true);const r=data.byId.get(submitted.id),f=r?.fields;
  if(!isGeneration(r)||!ownsCreative(data.actor,r))throw new HttpError(404,'This generation is unavailable.');
  if(Number(submitted.revision)!==r.revision||f.state!=='failed'||!f.plan&&!f.pendingFile&&!f.operation)throw new HttpError(409,'This generation cannot safely resume.');
  const next=structuredClone(r);delete next.revision;delete next.updatedAt;next.fields={...f,state:f.plan||f.pendingFile?'materialize':'waiting',detail:'',leaseUntil:null};await saveRecord(api,data.actor,next,r.revision);
  res.statusCode=303;res.setHeader('Location',go(r.id).replaceAll('&amp;','&'));res.end();return;
 }
 const f=submitted;let result;if(f.action==='creative-create')result=await createCreative(f,data,api);else if(f.action==='creative-save')result=await saveCreative(f,data,api);else if(['creative-generate','creative-media'].includes(f.action))result=await queueCreativeJob(f,data,api,env);else throw new HttpError(400,'Choose a studio action.');
 res.statusCode=303;res.setHeader('Location',go(result.id).replaceAll('&amp;','&'));res.end();
}
