import test from 'node:test';
import assert from 'node:assert/strict';
import {briefDue,briefDirectory,briefTasks,buildBrief,runDailyBriefs,briefId,canViewBrief,briefsPage} from '../server/daily-briefs.mjs';
import {createDailyBriefSyncHandler} from '../api/daily-brief-sync.js';
import {handleStudio} from '../server/studio.mjs';

const owner='11111111-1111-4111-8111-111111111111',manager='22222222-2222-4222-8222-222222222222',staff='33333333-3333-4333-8333-333333333333',outsider='44444444-4444-4444-8444-444444444444';
const env={NUFI_ADMIN_USER_IDS:owner,VERCEL_ENV:'production',NUFI_DAILY_BRIEFS_ENABLED:'true',EXCHANGE_TENANT_ID:'test',EXCHANGE_CLIENT_ID:'test',EXCHANGE_CLIENT_SECRET:'test',CRON_SECRET:'test'};
function fixture(){
 const people=[{id:owner,name:'James',email:'james@example.test',code_hash:null},{id:manager,name:'Kasia',email:'kasia@example.test',code_hash:'enabled'},{id:staff,name:'Joyce',email:'joyce@example.test',code_hash:'enabled'},{id:outsider,name:'Other',email:'other@example.test',code_hash:null}];
 const rows=new Map(),sent=[],queries=[];let loadFailure=false;
 for(const [id,parent] of [[manager,owner],[staff,manager]]){const key='studio:team-profile:'+id;rows.set(key,{id:key,revision:1,payload:{id:key,fields:{reportsTo:'person:'+parent}}});}
 const tasks=[{id:'task-one',staff_id:staff,title:'Connect socials <script>alert(1)</script>',status:'To do',due_date:'2026-12-04'},{id:'task-two',staff_id:manager,title:'Review book',status:'Ready for review',due_date:'2026-12-02'}];
 const api=async(path,options={})=>{
  queries.push(path);
  if(path.includes('/rpc/nufi_studio_save')){const p=options.payload,old=rows.get(p.item);if((old?.revision||0)!==p.expected){const e=Error('conflict');e.status=409;throw e;}const row={id:p.item,payload:structuredClone(p.document),revision:p.expected+1};rows.set(p.item,row);return [structuredClone(row)];}
  if(path.includes('nufi_library_staff'))return structuredClone(people);
  if(path.includes('nufi_library_tasks')){if(loadFailure)throw Error('storage unavailable');return structuredClone(tasks);}
  if(path.includes('nufi_library_projects'))return [];
  if(path.includes('nufi_studio_items')){
   let found=[...rows.values()];const u=new URL(path,'https://example.test');
   if(u.searchParams.has('or'))found=found.filter(r=>!r.id.startsWith('studio:notification:'));
   if(u.searchParams.has('id')){const q=u.searchParams.get('id');if(q.startsWith('eq.'))found=found.filter(r=>r.id===q.slice(3));else if(q.startsWith('not.like.'))found=found.filter(r=>!r.id.startsWith('studio:notification:'));}
   if(u.searchParams.get('payload->fields->>type'))found=found.filter(r=>r.payload.fields?.type==='daily-brief');
   if(u.searchParams.get('payload->fields->>state'))found=found.filter(r=>r.payload.fields?.state==='accepted');
   const before=u.searchParams.get('payload->fields->>date');if(before)found=found.filter(r=>r.payload.fields?.date<before.slice(3));
   return structuredClone(found);
  }
  throw Error('Unexpected query: '+path);
 };
 const fetcher=async(url,options)=>{if(url.includes('oauth2'))return new Response(JSON.stringify({access_token:'fixture'}),{status:200});sent.push(JSON.parse(options.body));return new Response(null,{status:202});};
 return {people,rows,tasks,api,fetcher,sent,queries,failLoad(){loadFailure=true;}};
}
const now=new Date('2026-12-04T08:00:00Z');
test('weekday schedule remains 8am London through winter, summer and clock changes',()=>{
 for(const time of ['2026-12-04T08:00Z','2026-06-01T07:00Z','2026-03-30T07:00Z','2026-10-26T08:00Z'])assert.equal(briefDue(new Date(time)),true,time);
 for(const time of ['2026-12-05T08:00Z','2026-12-06T08:00Z','2026-06-01T08:00Z','2026-12-04T07:00Z','2026-12-04T09:00Z'])assert.equal(briefDue(new Date(time)),false,time);
});
test('reporting follows saved roles including acting occupants and AI support; profiles provide the fallback',async()=>{
 const f=fixture(),d=await briefDirectory(f.api,env);assert.ok(d.scope(manager).has('person:'+staff));assert.ok(!d.scope(staff).has('person:'+manager));assert.equal(d.active.length,3);
 const id='studio:team-organisation';f.rows.set(id,{id,revision:1,payload:{fields:{roles:[{id:'boss',parent:'',occupants:[{member:'person:'+owner}],support:[]},{id:'lead',parent:'boss',occupants:[{member:'person:'+manager,acting:true}],support:['nina']},{id:'worker',parent:'lead',occupants:[{member:'person:'+staff}],support:[]}]}}});
 const roles=await briefDirectory(f.api,env);assert.ok(roles.scope(manager).has('worker:nina'));assert.ok(roles.scope(owner).has('person:'+staff));
});
test('each brief contains only personal and reporting-team work, escaped titles and actual progress',async()=>{
 const f=fixture(),directory=await briefDirectory(f.api,env),tasks=briefTasks(f.tasks,[]);
 const personal=buildBrief({person:f.people[2],directory,tasks,date:'2026-12-04',env});assert.doesNotMatch(personal.briefHtml,/Review book|<script>/);assert.match(personal.briefHtml,/&lt;script&gt;/);assert.match(personal.briefHtml,/first brief/);
 const managerBrief=buildBrief({person:f.people[1],directory,tasks,date:'2026-12-04',env});assert.match(managerBrief.briefHtml,/Your team’s work|Review book|Joyce|Overdue/);
 tasks[0].status='Done';const next=buildBrief({person:f.people[2],directory,tasks,date:'2026-12-07',env,previous:{fields:{taskSnapshot:personal.taskSnapshot}}});assert.match(next.briefHtml,/Progress since your last brief/);assert.match(next.briefHtml,/Done/);
});
test('saved mail is private to the recipient and current managers, never another person or former manager',async()=>{
 const f=fixture(),directory=await briefDirectory(f.api,env),event=buildBrief({person:f.people[2],directory,tasks:[],date:'2026-12-04',env}),row={fields:event};
 for(const id of [owner,manager,staff])assert.ok(canViewBrief({id,role:id===owner?'admin':'staff'},row,directory));
 assert.equal(canViewBrief({id:outsider,role:'staff'},row,directory),false);
 f.rows.get('studio:team-profile:'+staff).payload.fields.reportsTo='person:'+owner;
 assert.equal(canViewBrief({id:manager,role:'staff'},row,await briefDirectory(f.api,env)),false);
 assert.equal(canViewBrief({id:staff,role:'staff'},{fields:{...event,type:'welcome'}},directory),false);
});
test('overlapping and repeated scheduler runs send once per person and preserve exact HTML',async()=>{
 const f=fixture();await Promise.all([runDailyBriefs({...f,env,now}),runDailyBriefs({...f,env,now})]);await runDailyBriefs({...f,env,now});assert.equal(f.sent.length,3);
 const event=f.rows.get(briefId('2026-12-04',staff)).payload.fields;
 assert.equal(event.state,'accepted');const mail=f.sent.find(m=>m.message.toRecipients[0].emailAddress.address==='joyce@example.test');assert.equal(mail.message.body.content,event.briefHtml);assert.equal(mail.saveToSentItems,true);
 const archive=await briefsPage(new URLSearchParams({id:briefId('2026-12-04',staff)}),{role:'staff',id:manager},f.api,env,{},'GET');assert.match(archive,/sandbox=""|Saved morning email/);
 await assert.rejects(briefsPage(new URLSearchParams({id:briefId('2026-12-04',manager)}),{role:'staff',id:staff},f.api,env,{},'GET'),e=>e.status===404);
});
test('unknown Graph sends are archived as uncertain and never sent again automatically',async()=>{
 const f=fixture();const fail=async(url,options)=>url.includes('oauth2')?f.fetcher(url,options):new Response(null,{status:503});await runDailyBriefs({...f,env,now,fetcher:fail});
 await runDailyBriefs({...f,env,now});assert.equal(f.sent.length,0);assert.equal(f.rows.get(briefId('2026-12-04',staff)).payload.fields.state,'unknown');
});
test('preview, weekend, disabled and preview-deployment runs never send; missing data stops sending',async()=>{
 const f=fixture();await runDailyBriefs({...f,env,now,dryRun:true});assert.equal(f.sent.length,0);assert.equal([...f.rows].filter(([id])=>id.startsWith('studio:notification:')).length,0);
 for(const overrides of [{env:{...env,VERCEL_ENV:'preview'}},{env:{...env,NUFI_DAILY_BRIEFS_ENABLED:'false'}},{now:new Date('2026-12-05T08:00Z')}])await runDailyBriefs({...f,env,now,...overrides});
 assert.equal(f.sent.length,0);f.failLoad();await assert.rejects(runDailyBriefs({...f,env,now}),/unavailable/);assert.equal(f.sent.length,0);
});
test('scheduler requires the cron secret and rejects browser-origin requests',async()=>{
 const f=fixture(),handler=createDailyBriefSyncHandler({...f,env,now:()=>now});
 for(const headers of [{},{authorization:'Bearer wrong'},{authorization:'Bearer test',origin:'https://team.nutrition.fitness'}]){
  const res={setHeader(){},status(n){this.statusCode=n;return this;},json(v){this.body=v;}};await handler({method:'GET',headers,url:'/api/daily-brief-sync/'},res);assert.ok([401,403].includes(res.statusCode));
 }
 assert.equal(f.sent.length,0);
});
test('briefs work without granting staff full workspace access and settings changes are admin-only',async()=>{
 const f=fixture(),res={headers:{},setHeader(k,v){this.headers[k]=v;},end(v){this.body=v;}};
 await handleStudio({method:'GET'},res,{params:new URLSearchParams({studio:'briefs'}),actor:{id:staff,role:'staff',access:{}},api:f.api,env,load:()=>{throw Error('unnecessary full load');}});assert.equal(res.statusCode,200);assert.match(res.body,/Morning briefs/);assert.equal(res.headers['Cache-Control'],'private, no-store');
 await assert.rejects(briefsPage(new URLSearchParams(),{role:'staff',id:staff},f.api,env,{action:'brief-settings-save'},'POST'),e=>e.status===403);
});
test('previewing real task data is read-only and cannot select someone outside the reporting team',async()=>{
 const f=fixture(),actor={id:manager,role:'staff'};
 const html=await briefsPage(new URLSearchParams({view:'preview',person:staff}),actor,f.api,env,{},'GET');assert.match(html,/Morning email preview|does not send/);assert.equal(f.sent.length,0);
 await assert.rejects(briefsPage(new URLSearchParams({view:'preview',person:owner}),actor,f.api,env,{},'GET'),e=>e.status===404);
});
test('revoking an account after claiming the outbox entry cancels the send',async()=>{
 const f=fixture(),api=async(path,options={})=>{const result=await f.api(path,options);if(path.includes('/rpc/')&&options.payload?.expected===1&&options.payload.document.fields?.recipientId===staff)f.people[2].code_hash=null;return result;};
 await runDailyBriefs({...f,api,env,now});assert.equal(f.sent.length,2);assert.equal(f.rows.get(briefId('2026-12-04',staff)).payload.fields.state,'cancelled');
});
