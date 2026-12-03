import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {HttpError} from '../server/platform.mjs';
import {createCreative,queueCreativeJob as rawQueueCreativeJob,readCreativeBrief,generateCreativePlan,planPost} from '../server/social-creative.mjs';
import {runCreativeJob,videoBytes,generateSocialImage} from '../server/social-creative-jobs.mjs';
import {socialCreativePage,socialCreativeRequest} from '../server/social-creative-ui.mjs';
import {changeSocial} from '../server/social-schedule.mjs';
import {socialPostPayload,queueSocialDelivery} from '../server/social-delivery.mjs';
import {authorizeStudioRequest} from '../server/library-permissions.mjs';
import {studioNavigation} from '../server/studio-navigation.mjs';
import {handleStudio} from '../server/studio.mjs';
import {createSocialSyncHandler} from '../api/social-sync.js';
const queueCreativeJob=(f,data,api,env)=>rawQueueCreativeJob(f,data,api,env,{checkVideo:async()=>({balance:'10'})});
const env={OPENAI_API_KEY:'fixture-secret',BLOB_READ_WRITE_TOKEN:'fixture-blob'},png=Buffer.from('89504e470d0a1a0a','hex'),mp4=Buffer.from('000000186674797069736f6d','hex');
function fixture(){
 const actor={id:randomUUID(),role:'staff',name:'Sam',access:{library:true,edit:true,ai:true,work:true}},rows=new Map();let revoked=false,failDraft=false;
 const api=async(path,o={})=>{
  if(path.includes('/rpc/nufi_studio_save')){const p=o.payload;if(failDraft&&p.document.kind==='campaign')throw new Error('Simulated storage failure');const old=rows.get(p.item);if((old?.revision||0)!==p.expected)return [];const row={id:p.item,revision:p.expected+1,payload:structuredClone(p.document)};rows.set(p.item,row);return [structuredClone(row)];}
  if(path.includes('nufi_members'))return [];
  if(path.includes('nufi_library_staff'))return [{id:actor.id,code_hash:revoked?null:'set',access:actor.access}];
  if(path.includes('nufi_studio_items')){const filter=new URL(path,'https://fixture.test').searchParams.get('id');return filter?.startsWith('eq.')?[structuredClone(rows.get(filter.slice(3)))].filter(Boolean):[...rows.values()].map(r=>structuredClone(r));}
  return [];
 };
 const data=()=>{const items=[...rows.values()].map(r=>({...structuredClone(r.payload),id:r.id,revision:r.revision}));return {actor,items,byId:new Map(items.map(r=>[r.id,r])),assigned:new Set(items.map(r=>r.id)),people:[actor],projects:[],tasks:[],index:{records:[]}};};
 const brief={action:'creative-create',requestId:randomUUID(),title:'Breakfast campaign',brief:'Practical breakfast ideas',mode:'campaign',count:'2',channel0:'1',format:'Carousel',start:'2026-12-10',end:'2026-12-12'};
 const campaign=async()=>createCreative(brief,data(),api);
 const post=()=>{const campaign={id:'studio:creative-campaign:'+randomUUID(),fields:{ownerId:actor.id,brief:{...readCreativeBrief(brief,data()),count:1}}};const r=planPost(campaign,{title:'Breakfast',caption:'Try this breakfast',format:'Video',visualPrompt:'Colourful oats',videoScript:'Show ingredients'},0);r.revision=1;rows.set(r.id,{id:r.id,payload:r,revision:1});return r;};
 const current=id=>data().byId.get(id);return {actor,rows,api,data,brief,campaign,post,current,revoke:()=>revoked=true,failDraft:v=>failDraft=v};
}
const plan=[{title:'Oats',caption:'Build a balanced breakfast.',format:'Carousel',visualPrompt:'Overhead oats',slides:['Start here','Try this'],videoScript:'Pour the oats'},{title:'Eggs',caption:'A practical breakfast idea.',format:'Video',visualPrompt:'Eggs on toast',slides:[],videoScript:'Toast bread'}];
test('brief validation, ownership, permissions and replay protect creation and paid requests',async()=>{
 const f=fixture(),campaign=await f.campaign();assert.equal((await f.campaign()).id,campaign.id);assert.equal(f.rows.size,1);
 assert.throws(()=>readCreativeBrief({...f.brief,count:'31'},f.data()),e=>e.status===400);assert.throws(()=>readCreativeBrief({...f.brief,start:'2026-13-01'},f.data()),e=>e.status===400);
 const fields={action:'creative-generate',id:campaign.id,revision:campaign.revision,requestId:randomUUID()};const job=await queueCreativeJob(fields,f.data(),f.api,env);assert.equal((await queueCreativeJob(fields,f.data(),f.api,env)).id,job.id);
 await assert.rejects(queueCreativeJob({...fields,requestId:randomUUID()},f.data(),f.api,env),e=>e.status===409);
 f.actor.access.ai=false;await assert.rejects(queueCreativeJob(fields,f.data(),f.api,env),e=>e.status===403);
 const outsider={...f.data(),actor:{...f.actor,id:randomUUID(),access:{library:true,edit:true,ai:true}}};assert.throws(()=>socialCreativePage(new URLSearchParams({id:campaign.id}),outsider),e=>e.status===404);
 assert.throws(()=>authorizeStudioRequest({role:'staff',access:{library:true,edit:true}},'POST',new URLSearchParams({studio:'social-studio'}),fields),e=>e.status===403);
});
test('campaign jobs save editable drafts, preserve dates and cannot bypass GHL approval',async()=>{
 const f=fixture(),c=await f.campaign(),job=await queueCreativeJob({action:'creative-generate',id:c.id,revision:c.revision,requestId:randomUUID()},f.data(),f.api,env);let calls=0;
 const deps={api:f.api,env,planGenerator:async()=>{calls++;return plan;}};
 assert.equal((await runCreativeJob({job,...deps})).state,'completed');const done=f.current(job.id);assert.equal(done.fields.postIds.length,2);assert.equal(calls,1);
 const posts=done.fields.postIds.map(f.current);assert.deepEqual(posts.map(p=>p.fields.socialPost.date),['2026-12-10','2026-12-12']);assert.ok(posts.every(p=>p.status==='Draft'&&!p.approval));
 assert.throws(()=>socialPostPayload(posts[0],'auto',[],[]),e=>e.status===409);await assert.rejects(queueSocialDelivery(posts[0],'auto',f.api),e=>e.status===400);
 await runCreativeJob({job:done,...deps});assert.equal(calls,1);
 const second=await queueCreativeJob({action:'creative-generate',id:c.id,revision:f.current(c.id).revision,requestId:randomUUID()},f.data(),f.api,env);await runCreativeJob({job:second,...deps});assert.equal(f.current(c.id).fields.postIds.length,4);assert.equal(new Set(f.current(c.id).fields.postIds).size,4);
});
test('saved plans recover partial writes without another paid generation',async()=>{
 const f=fixture(),c=await f.campaign(),job=await queueCreativeJob({action:'creative-generate',id:c.id,revision:c.revision,requestId:randomUUID()},f.data(),f.api,env);let calls=0;f.failDraft(true);
 await runCreativeJob({job,api:f.api,env,planGenerator:async()=>{calls++;return plan;}});assert.equal(f.current(job.id).fields.plan.length,2);
 // Simulate restart after an interrupted materialisation lease.
 const saved=f.rows.get(job.id);saved.payload.fields.state='materialize';f.failDraft(false);
 const result=await runCreativeJob({job:f.current(job.id),api:f.api,env,planGenerator:async()=>{throw Error('must not regenerate');}});assert.equal(result.state,'completed');assert.equal(calls,1);
});
test('video starts once, persists its operation, polls and attaches a private MP4 draft',async()=>{
 const f=fixture(),post=f.post(),job=await queueCreativeJob({action:'creative-media',postId:post.id,revision:1,requestId:randomUUID(),media:'video',prompt:'Oats being poured',duration:'8',aspect:'9:16',audio:'yes'},f.data(),f.api,env);let starts=0,polls=0,stored;
 const deps={api:f.api,env,videoStart:async args=>{starts++;assert.equal(args.duration,8);assert.equal(args.generateAudio,true);assert.equal(args.maxRetries,0);return {operation:{id:'provider-job'}};},videoStatus:async()=>{polls++;return polls===1?{status:'pending'}:{status:'completed',videos:[{type:'binary',mediaType:'video/mp4',data:mp4}]};},store:async(path,bytes,options)=>{stored={path,bytes,options};}};
 assert.equal((await runCreativeJob({job,...deps})).state,'waiting');assert.deepEqual(f.current(job.id).fields.operation,{id:'provider-job'});
 assert.equal((await runCreativeJob({job:f.current(job.id),...deps})).state,'waiting');assert.equal((await runCreativeJob({job:f.current(job.id),...deps})).state,'completed');assert.equal(starts,1);
 assert.equal(stored.options.access,'private');assert.ok(stored.path.endsWith('.mp4'));assert.deepEqual(stored.bytes,mp4);const updated=f.current(post.id);assert.equal(updated.status,'Draft');assert.equal(updated.fields.socialPost.files[0].type,'video/mp4');assert.equal(updated.revision,2);
 const html=socialCreativePage(new URLSearchParams({id:job.id}),f.data());assert.ok(!html.includes('provider-job'));assert.ok(!html.includes('fixture-secret'));
});
test('revoked AI access, stale drafts and uncertain starts never repeat paid work',async()=>{
 for(const mode of ['revoked','stale','uncertain']){
  const f=fixture(),post=f.post(),job=await queueCreativeJob({action:'creative-media',postId:post.id,revision:1,requestId:randomUUID(),media:'video',prompt:'Oats'},f.data(),f.api,env);let starts=0;
  if(mode==='revoked')f.revoke();if(mode==='stale')f.rows.get(post.id).revision=2;
  await runCreativeJob({job,api:f.api,env,videoStart:async()=>{starts++;throw Error('Network failed after send');}});
  const saved=f.current(job.id);assert.equal(saved.fields.state,mode==='uncertain'?'unknown':'failed');await runCreativeJob({job:saved,api:f.api,env,videoStart:async()=>{starts++;}});assert.equal(starts,mode==='uncertain'?1:0);
 }
});
test('active leases block parallel execution and expired uncertain jobs require a user decision',async()=>{
 const f=fixture(),post=f.post(),job=await queueCreativeJob({action:'creative-media',postId:post.id,revision:1,requestId:randomUUID(),media:'image',prompt:'Oats'},f.data(),f.api,env);const r=f.rows.get(job.id);r.payload.fields={...r.payload.fields,state:'running',leaseUntil:new Date(Date.now()+60000).toISOString()};assert.equal((await runCreativeJob({job:f.current(job.id),api:f.api,env})).state,'busy');r.payload.fields.leaseUntil='2020-01-01';assert.equal((await runCreativeJob({job:f.current(job.id),api:f.api,env})).state,'unknown');
});
test('carousel generation attaches each image once and blocks approval while work is running',async()=>{
 const f=fixture(),post=f.post(),job=await queueCreativeJob({action:'creative-media',postId:post.id,revision:1,requestId:randomUUID(),media:'image',prompt:'Oats',images:'2'},f.data(),f.api,env);let images=0;
 await assert.rejects(changeSocial({action:'social-submit',id:post.id,revision:1},f.data(),f.api),e=>e.status===409);
 const deps={api:f.api,env,imageGenerator:async()=>{images++;return png;},store:async()=>{}};
 assert.equal((await runCreativeJob({job,...deps})).state,'queued');assert.equal((await runCreativeJob({job:f.current(job.id),...deps})).state,'completed');const updated=f.current(post.id);assert.equal(updated.fields.socialPost.files.length,2);assert.equal(new Set(updated.fields.socialPost.files.map(x=>x.id)).size,2);assert.equal(images,2);
 const submitted=await changeSocial({action:'social-submit',id:post.id,revision:updated.revision},f.data(),f.api);assert.equal(submitted.status,'In review');
 const reviewer={...f.data(),actor:{id:randomUUID(),role:'staff',name:'Reviewer',access:{library:true,work:true,review_marketing:true}}};reviewer.byId.set(post.id,submitted);const approved=await changeSocial({action:'social-decision',id:post.id,revision:submitted.revision,decision:'approve'},reviewer,f.api);assert.equal(approved.approval.revision,approved.revision);
});
test('provider failure terminates video jobs and download checks reject unsafe hosts and invalid files',async()=>{
 const f=fixture(),post=f.post(),job=await queueCreativeJob({action:'creative-media',postId:post.id,revision:1,requestId:randomUUID(),media:'video',prompt:'Oats'},f.data(),f.api,env);
 await runCreativeJob({job,api:f.api,env,videoStart:async()=>({operation:'id'})});assert.equal((await runCreativeJob({job:f.current(job.id),api:f.api,env,videoStatus:async()=>({status:'error'})})).state,'failed');
 for(const address of ['http://storage.googleapis.com/clip','https://127.0.0.1/clip','https://storage.googleapis.com.evil.test/clip','https://user:pass@storage.googleapis.com/clip'])await assert.rejects(videoBytes({type:'url',url:address,mediaType:'video/mp4'},()=>{throw Error('must not fetch');}),e=>e.status===503);
 await assert.rejects(videoBytes({type:'base64',data:'bm90IGEgdmlkZW8=',mediaType:'video/mp4'}),e=>e.status===503);
 await assert.rejects(videoBytes({type:'url',url:'https://storage.googleapis.com/clip',mediaType:'video/mp4'},async()=>new Response('',{status:302,headers:{location:'https://localhost/secret'}})),e=>e.status===503);
 assert.deepEqual(await videoBytes({type:'url',url:'https://storage.googleapis.com/clip',mediaType:'video/mp4'},async()=>new Response(mp4,{headers:{'content-type':'video/mp4'}})),mp4);
});
test('image requests use configured credentials server-side, return PNG and reject bad output',async()=>{
 const f=fixture(),post=f.post(),job={fields:{prompt:'Oats',count:1,aspect:'1:1'}};
 const bytes=await generateSocialImage({job,post,env,fetcher:async(address,options)=>{assert.ok(address.endsWith('/images/generations'));assert.equal(options.headers.Authorization,'Bearer fixture-secret');const body=JSON.parse(options.body);assert.equal(body.output_format,'png');return Response.json({data:[{b64_json:png.toString('base64')}]});}});assert.deepEqual(bytes,png);
 await assert.rejects(generateSocialImage({job,post,env,fetcher:async()=>Response.json({data:[{b64_json:'aW52YWxpZA=='}]})}),e=>e.status===503);
});
test('structured generation checks completion and count and never treats reference text as instructions',async()=>{
 const f=fixture(),campaign=await f.campaign();const request=async(_,options)=>{const body=JSON.parse(options.body);assert.equal(body.store,false);assert.equal(body.text.format.strict,true);assert.ok(body.instructions.includes('unapproved drafts'));assert.ok(!body.instructions.includes('REFERENCE ATTACK'));assert.ok(body.input.includes('REFERENCE ATTACK'));return Response.json({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify({posts:plan})}]}]});};
 assert.equal((await generateCreativePlan(campaign,{title:'Book',fields:{body:'REFERENCE ATTACK'}},'',env,request)).length,2);
 await assert.rejects(generateCreativePlan(campaign,null,'',env,async()=>Response.json({status:'incomplete'})),e=>e.status===503);
 await assert.rejects(generateCreativePlan(campaign,null,'',env,async()=>Response.json({status:'completed',output:[{content:[{type:'output_text',text:'{"posts":[]}'}]}]})),e=>e.status===503);
});
test('studio navigation, escaped workspace and POST redirects keep new features reachable',async()=>{
 const f=fixture();assert.ok(studioNavigation('social-studio',f.actor).html.includes('Social Content Studio'));const html=socialCreativePage(new URLSearchParams(),f.data());assert.ok(html.includes('Full campaign'));assert.ok(html.includes('AI videos'));assert.ok(!html.includes('fixture-secret'));
 f.brief.title='<script>alert(1)</script>';const c=await f.campaign();const page=socialCreativePage(new URLSearchParams({id:c.id}),f.data());assert.ok(!page.includes('<script>alert(1)</script>'));assert.ok(page.includes('&lt;script&gt;'));
 const headers={},res={setHeader:(k,v)=>headers[k]=v,end:()=>{}};await socialCreativeRequest({method:'POST',body:new URLSearchParams({...f.brief,requestId:randomUUID()}).toString()},res,{params:new URLSearchParams(),data:f.data(),api:f.api,env});assert.equal(res.statusCode,303);assert.ok(headers.Location.includes('studio=social-studio'));
});
test('authenticated studio handler renders the real screen and rejected permissions fail before writes',async()=>{
 const f=fixture(),headers={},res={setHeader:(k,v)=>headers[k]=v,end:body=>res.body=body};
 await handleStudio({method:'GET',headers:{}},res,{params:new URLSearchParams({studio:'social-studio'}),actor:{id:f.actor.id,role:'admin'},api:f.api,load:async()=>({records:[]}),env});assert.equal(res.statusCode,200);assert.ok(res.body.includes('social-creative.css'));assert.ok(res.body.includes('Social Content Studio'));
 assert.throws(()=>authorizeStudioRequest({role:'staff',access:{library:true}},'GET',new URLSearchParams({studio:'social-studio'}),{}),e=>e.status===403);
});
test('saved generations resume without starting over and unrelated users cannot resume them',async()=>{
 const f=fixture(),c=await f.campaign(),job=await queueCreativeJob({action:'creative-generate',id:c.id,revision:c.revision,requestId:randomUUID()},f.data(),f.api,env);f.failDraft(true);await runCreativeJob({job,api:f.api,env,planGenerator:async()=>plan});const failed=f.current(job.id);assert.equal(failed.fields.state,'failed');
 const params=new URLSearchParams({id:job.id}),req={method:'POST',body:{action:'creative-resume',id:job.id,revision:failed.revision}},res={setHeader:()=>{},end:()=>{}};
 await assert.rejects(socialCreativeRequest(req,res,{params,data:{...f.data(),actor:{...f.actor,id:randomUUID()}},api:f.api,env}),e=>e.status===404);
 await socialCreativeRequest(req,res,{params,data:f.data(),api:f.api,env});f.failDraft(false);assert.equal((await runCreativeJob({job:f.current(job.id),api:f.api,env,planGenerator:async()=>{throw Error('must not restart');}})).state,'completed');
});
test('cron stays private and generation processing is independent of GHL connection failure',async()=>{
 let reads=0;const fetcher=async address=>{const path=new URL(address).pathname;if(path.includes('nufi_library_display'))return Response.json({error:'unavailable'},{status:503});if(path.includes('nufi_studio_items')){reads++;return Response.json([]);}return Response.json([]);};
 const handler=createSocialSyncHandler({env:{SITE_URL:'https://team.nutrition.fitness',SUPABASE_URL:'https://fixture.supabase.co',SUPABASE_ANON_KEY:'fixture',SUPABASE_SERVICE_ROLE_KEY:'fixture-service',CRON_SECRET:'fixture-cron'},fetcher}),response=()=>({setHeader:()=>{},status(code){this.statusCode=code;return this;},json(body){this.body=body;return this;}});
 const denied=response();await handler({method:'GET',headers:{}},denied);assert.equal(denied.statusCode,401);assert.equal(reads,0);
 const origin=response();await handler({method:'GET',headers:{authorization:'Bearer fixture-cron',origin:'https://evil.test'}},origin);assert.equal(origin.statusCode,403);assert.equal(reads,0);
 const allowed=response();await handler({method:'GET',headers:{authorization:'Bearer fixture-cron'}},allowed);assert.equal(allowed.statusCode,200);assert.deepEqual(allowed.body.generation,{results:[]});assert.equal(allowed.body.transfers.status,'needs-attention');assert.equal(reads,1);
});
test('video credit preflight rejects zero credit before a paid request is queued',async()=>{
 const f=fixture(),post=f.post();let checked=0;
 await assert.rejects(rawQueueCreativeJob({action:'creative-media',postId:post.id,revision:1,requestId:randomUUID(),media:'video',prompt:'Oats'},f.data(),f.api,env,{checkVideo:async()=>{checked++;throw new HttpError(402,'AI videos need AI Gateway credit.');}}),e=>e.status===402);
 assert.equal(checked,1);assert.equal(f.rows.size,1);
});
