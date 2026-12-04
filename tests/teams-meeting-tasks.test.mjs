import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {teamsGraph,teamsOrganiser} from '../server/teams-meeting-graph.mjs';
import {extractMeetingActions,validateMeetingActions,transcriptText} from '../server/teams-meeting-extract.mjs';
import {runTeamsMeetings,teamsConfigId,setTeamsEnabled} from '../server/teams-meeting-sync.mjs';
import {teamsMeetingAction} from '../server/teams-meeting-ui.mjs';
import {createTeamsMeetingSync} from '../api/teams-meeting-sync.js';
const now=new Date('2026-12-04T12:00:00Z'),james=randomUUID(),kasia=randomUUID(),env={EXCHANGE_CLIENT_ID:'fixture-client',EXCHANGE_TENANT_ID:'fixture-tenant',EXCHANGE_CLIENT_SECRET:'fixture-secret',OPENAI_API_KEY:'fixture-key'};
const quote='Kasia will connect Instagram tomorrow.',text='James Calam: '+quote;
const action={title:'Connect Instagram',instructions:'Connect the company Instagram account.',assigneeId:kasia,dueDate:'2026-12-05',projectId:null,evidence:quote};
const transcript=()=>({id:'transcript-1',meetingId:'meeting-1',callId:'call-1',createdDateTime:'2026-12-04T10:00:00Z',endDateTime:'2026-12-04T11:00:00Z',meetingOrganizer:{user:{id:teamsOrganiser.id}}});
function fixture(){
 const records=new Map([[teamsConfigId,{enabled:true,version:randomUUID(),activatedAt:'2026-12-04T09:00:00Z',status:'pending'}]]),tasks=new Map();let extractions=0,contents=0;
 const staff=[{id:james,name:'James Calam',email:teamsOrganiser.email,access:null},{id:kasia,name:'Kasia Calam',email:'kasia@nutrition.fitness',access:{work:true}}];
 const api=async(path,opts={})=>{
  const u=new URL(path,'https://fixture.test'),id=u.searchParams.get('id')?.slice(3);
  if(u.pathname.endsWith('nufi_library_display')){
   if(opts.method==='POST'){if(!records.has(opts.payload.id))records.set(opts.payload.id,structuredClone(opts.payload.payload));return [];}
   if(opts.method==='PATCH'){const old=records.get(id),version=u.searchParams.get('payload->>version')?.slice(3);if(!old||version&&old.version!==version)return [];records.set(id,structuredClone(opts.payload.payload));return [{id,payload:records.get(id)}];}
   return records.has(id)?[{id,payload:structuredClone(records.get(id))}]:[];
  }
  if(u.pathname.endsWith('nufi_library_staff'))return staff;
  if(u.pathname.endsWith('nufi_members'))return [{user_id:james}];
  if(u.pathname.endsWith('nufi_library_projects'))return [];
  if(u.pathname.endsWith('nufi_library_tasks')){
   if(opts.method==='POST'){if(!tasks.has(opts.payload.id))tasks.set(opts.payload.id,structuredClone(opts.payload));return [];}
   return [...tasks.values()].filter(t=>!u.searchParams.get('record_id')||'eq.'+t.record_id===u.searchParams.get('record_id'));
  }throw Error('Unexpected API '+path);
 };
 const graph={list:async()=>[transcript()],content:async()=>{contents++;return 'WEBVTT\n\n1\n00:00:00.000 --> 00:00:05.000\n<v James Calam>'+quote+'</v>';}};
 const extract=async()=>{extractions++;return [structuredClone(action)];};
 return {records,tasks,staff,api,graph,extract,counts:()=>({extractions,contents})};
}
test('automatic import creates the assigned task and repeat checks never duplicate it',async()=>{
 const f=fixture();let result=await runTeamsMeetings({...f,env,now});assert.equal(result.tasks,1);assert.equal(f.tasks.size,1);
 const task=[...f.tasks.values()][0];assert.equal(task.staff_id,kasia);assert.equal(task.created_by,james);assert.equal(task.due_date,'2026-12-05');assert.match(task.instructions,/Meeting evidence/);
 result=await runTeamsMeetings({...f,env,now});assert.equal(result.tasks,0);assert.equal(f.tasks.size,1);assert.equal(f.counts().extractions,1);
});
test('concurrent checks claim the transcript once',async()=>{
 const f=fixture();await Promise.all([runTeamsMeetings({...f,env,now}),runTeamsMeetings({...f,env,now})]);assert.equal(f.tasks.size,1);assert.equal(f.counts().extractions,1);
});
test('uncertain task-save retry reuses the persisted plan and deterministic task ID',async()=>{
 const f=fixture();let fail=true;const api=async(path,o)=>{const result=await f.api(path,o);if(fail&&o?.method==='POST'&&path.includes('nufi_library_tasks')){fail=false;throw Error('Response lost after save');}return result;};
 assert.equal((await runTeamsMeetings({...f,api,env,now})).status,'needs-attention');assert.equal(f.tasks.size,1);
 await runTeamsMeetings({...f,api,env,now:new Date(+now+16*60000)});assert.equal(f.tasks.size,1);assert.equal(f.counts().extractions,1);
});
test('other organisers, old transcripts and unfinished meetings never reach AI',async()=>{
 const f=fixture();f.graph.list=async()=>[{...transcript(),meetingOrganizer:{user:{id:'another-organiser'}}},{...transcript(),createdDateTime:'2026-12-03T10:00:00Z'},{...transcript(),endDateTime:null}];
 await runTeamsMeetings({...f,env,now});assert.equal(f.tasks.size,0);assert.equal(f.counts().extractions,0);assert.equal(f.counts().contents,0);
});
test('metadata supplies the end time when the organiser export omits it',async()=>{
 const f=fixture();let reads=0;f.graph.list=async()=>[{...transcript(),endDateTime:null}];f.graph.metadata=async()=>{reads++;return {endDateTime:transcript().endDateTime,callId:'call-1'};};
 await runTeamsMeetings({...f,env,now});assert.equal(f.tasks.size,1);await runTeamsMeetings({...f,env,now});assert.equal(reads,1);
});
test('unclear owner goes to James and an unspecified deadline stays blank',async()=>{
 const f=fixture();f.extract=async()=>[{...action,assigneeId:null,dueDate:null}];await runTeamsMeetings({...f,env,now});const task=[...f.tasks.values()][0];assert.equal(task.staff_id,james);assert.equal(task.due_date,null);assert.match(task.instructions,/Owner was not clear/);
});
test('paused automation and connection checks do not read transcripts or create tasks',async()=>{
 const f=fixture(),c=f.records.get(teamsConfigId);await setTeamsEnabled(f.api,{enabled:false,version:c.version,now});
 assert.equal((await runTeamsMeetings({...f,env,now})).status,'paused');await runTeamsMeetings({...f,env,now,checkOnly:true});assert.equal(f.tasks.size,0);assert.equal(f.counts().contents,0);
});
test('permission failures are visible and retry later without AI or task writes',async()=>{
 const f=fixture();f.graph.list=async()=>{const e=new Error('Microsoft has not authorised transcript access');e.status=403;throw e;};
 assert.equal((await runTeamsMeetings({...f,env,now})).status,'needs-permission');assert.equal(f.records.get(teamsConfigId).status,'needs-permission');assert.equal(f.tasks.size,0);assert.equal(f.counts().extractions,0);
});
test('a meeting with no agreed actions completes without creating tasks',async()=>{
 const f=fixture();f.extract=async()=>[];await runTeamsMeetings({...f,env,now});assert.equal(f.tasks.size,0);assert.ok([...f.records.values()].some(p=>p.status==='complete'&&p.taskCount===0));
});
test('evidence, owner, project and date validation fails closed',()=>{
 const context={text,staff:[{id:kasia}],projects:[]};assert.equal(validateMeetingActions({actions:[action]},context).length,1);
 for(const change of [{evidence:'Invented action with no source'},{assigneeId:randomUUID()},{projectId:randomUUID()},{dueDate:'2026-02-30'}])assert.throws(()=>validateMeetingActions({actions:[{...action,...change}]},context));
 assert.equal(transcriptText('WEBVTT\n\n1\n00:00:00.000 --> 00:00:01.000\n<v James>'+quote+'</v>'),'James: '+quote);
});
test('AI request uses existing credentials, structured output and no stored response',async()=>{
 let body;const result=await extractMeetingActions({text,staff:[{id:kasia}],projects:[],meetingDate:'2026-12-04',env,fetcher:async(url,o)=>{assert.equal(url,'https://api.openai.com/v1/responses');body=JSON.parse(o.body);return Response.json({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify({actions:[action]})}]}]});}});
 assert.equal(result.length,1);assert.equal(body.store,false);assert.equal(body.text.format.strict,true);assert.match(body.instructions,/untrusted/);
});
test('Graph never follows a hostile pagination URL or fetches another organiser',async()=>{
 let calls=0;const client=await teamsGraph(env,async(url)=>{calls++;return calls===1?Response.json({access_token:'fixture'}):Response.json({value:[], '@odata.nextLink':'https://hostile.example/steal'});});await assert.rejects(()=>client.list('2026-12-04T00:00:00Z',now.toISOString()),/pagination/);assert.equal(calls,2);
});
test('Graph retries the speaker-unattributed format only for Microsoft’s specific policy error',async()=>{
 const accepts=[];const client=await teamsGraph(env,async(url,o)=>{if(url.includes('oauth2'))return Response.json({access_token:'fixture'});accepts.push(o.headers.Accept);return accepts.length===1?Response.json({error:{innerError:{code:'SpeakerAttributionNotAllowed'}}},{status:403}):new Response(text);});
 assert.equal(await client.content(transcript()),text);assert.deepEqual(accepts,['text/vtt','application/vnd.microsoft.graph.transcript+text']);
});
test('the cron endpoint rejects unauthorised callers and browser origins',async()=>{
 const handler=createTeamsMeetingSync({env:{CRON_SECRET:'fixture-secret'},api:()=>assert.fail('No database access'),now:()=>now});const response=()=>({setHeader(){},status(n){this.code=n;return this;},json(b){this.body=b;}});
 for(const headers of [{},{authorization:'Bearer fixture-secret',origin:'https://hostile.example'}]){const res=response();await handler({method:'POST',headers},res);assert.ok([401,403].includes(res.code));}
 await assert.rejects(()=>teamsMeetingAction({action:'teams-meetings-check'},{actor:{role:'staff'}},()=>assert.fail('No access'),env),/Administrator/);
});
