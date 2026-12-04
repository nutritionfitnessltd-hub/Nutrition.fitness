import {createHash,randomUUID} from 'node:crypto';
import {HttpError} from './platform.mjs';
import {allRows} from './studio-store.mjs';
import {saveAssignment} from './team-assignments.mjs';
import {teamsGraph,teamsOrganiser} from './teams-meeting-graph.mjs';
import {extractMeetingActions,normalText,transcriptText} from './teams-meeting-extract.mjs';
export const teamsConfigId='private:teams-meeting-sync';
const table='/rest/v1/nufi_library_display',receiptPrefix='private:teams-meeting:',service={service:true};
const hash=value=>createHash('sha256').update(value).digest('hex');
export const meetingTaskId=(meetingKey,action)=>{const h=hash(meetingKey+'|'+action.assigneeId+'|'+normalText(action.title).toLowerCase());return h.slice(0,8)+'-'+h.slice(8,12)+'-5'+h.slice(13,16)+'-a'+h.slice(17,20)+'-'+h.slice(20,32);};
const rowUrl=id=>table+'?id=eq.'+encodeURIComponent(id);
export async function readTeamsConfig(api){const [row]=await api(rowUrl(teamsConfigId)+'&select=payload',service);return row?.payload||null;}
async function createConfig(api,now){
 await api(table+'?on_conflict=id',{...service,method:'POST',headers:{Prefer:'resolution=ignore-duplicates,return=minimal'},payload:{id:teamsConfigId,payload:{enabled:true,version:randomUUID(),organiser:teamsOrganiser.email,activatedAt:now.toISOString(),status:'pending',detail:'Automatic task creation requested. Checking Microsoft transcript access.'}}});
 return readTeamsConfig(api);
}
async function configStatus(api,patch){const current=await readTeamsConfig(api);if(!current)return;await api(rowUrl(teamsConfigId)+'&payload->>version=eq.'+encodeURIComponent(current.version),{...service,method:'PATCH',payload:{payload:{...current,...patch,version:randomUUID()}}});}
export async function setTeamsEnabled(api,{enabled,version,now=new Date()}){
 const current=await readTeamsConfig(api)||await createConfig(api,now);if(current.version!==version)throw new HttpError(409,'The meeting connection changed. Reload Connections before changing it.');
 const rows=await api(rowUrl(teamsConfigId)+'&payload->>version=eq.'+encodeURIComponent(version),{...service,method:'PATCH',headers:{Prefer:'return=representation'},payload:{payload:{...current,enabled,version:randomUUID(),status:enabled?'pending':'paused',detail:enabled?'Automatic checks will resume shortly.':'Automatic task creation is paused.',...(!enabled?{}:{nextCheckAt:null})}}});
 if(!rows.length)throw new HttpError(409,'The meeting connection changed. Reload Connections.');
}
async function receipt(api,id){const [r]=await api(rowUrl(id)+'&select=payload',service);return r?.payload;}
async function claimReceipt(api,id,now){
 await api(table+'?on_conflict=id',{...service,method:'POST',headers:{Prefer:'resolution=ignore-duplicates,return=minimal'},payload:{id,payload:{version:randomUUID(),status:'pending'}}});
 const old=await receipt(api,id);if(old.status==='complete'||old.status==='processing'&&Date.parse(old.leaseUntil)>+now||Date.parse(old.retryAfter)>+now)return null;
 const claimed={...old,version:randomUUID(),status:'processing',leaseUntil:new Date(+now+180000).toISOString()};
 const rows=await api(rowUrl(id)+'&payload->>version=eq.'+encodeURIComponent(old.version),{...service,method:'PATCH',headers:{Prefer:'return=representation'},payload:{payload:claimed}});return rows.length?claimed:null;
}
async function storeReceipt(api,id,claim,patch){
 const next={...claim,...patch};const rows=await api(rowUrl(id)+'&payload->>version=eq.'+encodeURIComponent(claim.version),{...service,method:'PATCH',headers:{Prefer:'return=representation'},payload:{payload:next}});
 if(!rows.length)throw new HttpError(409,'Another meeting import is already handling this transcript.');Object.assign(claim,next);
}
export async function meetingDirectory(api){
 const [people,projects,members,enabled]=await Promise.all([allRows(api,'/rest/v1/nufi_library_staff?select=id,name,email,access&order=id'),allRows(api,'/rest/v1/nufi_library_projects?select=id,name,status&order=id'),api('/rest/v1/nufi_members?select=user_id&role=eq.admin&status=eq.active',service),allRows(api,'/rest/v1/nufi_library_staff?select=id&code_hash=not.is.null&order=id')]);
 const james=people.find(p=>p.email?.toLowerCase()===teamsOrganiser.email);if(!james||!members.some(m=>m.user_id===james.id))throw new HttpError(503,'James must have an active workspace administrator and team profile before meeting tasks can be assigned.');
 const staff=people.filter(p=>p.id===james.id||enabled.some(e=>e.id===p.id)&&(p.access?.administrator===true||p.access==null||p.access.work===true));
 return {staff,projects:projects.filter(p=>!['Complete','Archived'].includes(p.status)),james};
}
export async function runTeamsMeetings({api,env,fetcher=fetch,now=new Date(),checkOnly=false,graph,extract=extractMeetingActions}){
 const config=await readTeamsConfig(api)||await createConfig(api,now);
 if(!config.enabled&&!checkOnly)return {status:'paused'};
 if(!checkOnly&&Date.parse(config.nextCheckAt)>+now)return {status:config.status};
 let handled=0,tasks=0;
 try{
  const client=graph||await teamsGraph(env,fetcher);
  const since=new Date(Math.max(Date.parse(config.activatedAt),+now-7*86400000)).toISOString();
  const transcripts=await client.list(since,now.toISOString());
  if(checkOnly){await configStatus(api,{status:config.enabled?'ready':'paused',detail:'Microsoft transcript-list access verified. Tasks start when a new transcribed meeting becomes available.',checkedAt:now.toISOString(),nextCheckAt:null});return {status:'ready',availableTranscripts:transcripts.length};}
  const directory=await meetingDirectory(api);
  for(const t of transcripts.sort((a,b)=>Date.parse(a.createdDateTime)-Date.parse(b.createdDateTime))){
   if(handled>=1)break;
   if(t.meetingOrganizer?.user?.id!==teamsOrganiser.id||!Number.isFinite(Date.parse(t.createdDateTime))||Date.parse(t.createdDateTime)<Date.parse(config.activatedAt))continue;
   const receiptId=receiptPrefix+hash(teamsOrganiser.id+'|'+t.id),prior=await receipt(api,receiptId);
   if(prior?.status==='complete'||prior?.status==='processing'&&Date.parse(prior.leaseUntil)>+now||Date.parse(prior?.retryAfter)>+now)continue;
   // Never read or extract a transcript until Microsoft reports it has ended.
   if(!t.endDateTime&&client.metadata){const metadata=await client.metadata(t);t.endDateTime=metadata.endDateTime;t.callId=metadata.callId||t.callId;}
   if(!Number.isFinite(Date.parse(t.endDateTime))||Date.parse(t.endDateTime)>+now-120000)continue;
   if(!(await readTeamsConfig(api))?.enabled)break;
   const claim=await claimReceipt(api,receiptId,now);if(!claim)continue;handled++;
   try{
    const callKey='meeting:'+hash(t.meetingId+'|'+(t.callId||t.id));
    const existing=await api('/rest/v1/nufi_library_tasks?select=id,title,instructions&instructions=like.*teams-meeting-'+callKey.slice(8)+'*',service);
    const meetingDate=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/London'}).format(new Date(t.endDateTime));
    if(!claim.plan){
     const text=transcriptText(await client.content(t));if(!text||Buffer.byteLength(text)>220000)throw new HttpError(413,'This transcript could not be safely processed automatically.');
     const actions=await extract({text,...directory,meetingDate,existing:existing.map(x=>({title:x.title})),env,fetcher});
     const plan=actions.map(action=>{
      const owner=action.assigneeId?directory.staff.find(p=>p.id===action.assigneeId):null;
      const assigned={...action,assigneeId:owner?.id||directory.james.id};
      const instructions=[action.instructions,!owner?'Owner was not clear in the meeting. James: assign this task to the right person.':'', 'Source: Microsoft Teams meeting organised by '+teamsOrganiser.email+' on '+meetingDate+'.','Meeting evidence: “'+action.evidence+'”','Transcript reference: '+hash(t.id).slice(0,16),'Source reference: teams-meeting-'+callKey.slice(8)].filter(Boolean).join('\n\n');
      return {id:meetingTaskId(callKey,assigned),staff:assigned.assigneeId,title:action.title,instructions,project:action.projectId||'',due:action.dueDate||'',record_id:callKey,record_title:'Teams meeting · '+meetingDate};
     });
     await storeReceipt(api,receiptId,claim,{plan,meetingDate,callKey,transcriptId:t.id,taskCount:plan.length});
    }
    // The saved plan is reused after timeouts, rather than asking AI for different tasks.
    for(const task of claim.plan){
     if(!(await readTeamsConfig(api))?.enabled)throw new HttpError(409,'Automatic meeting tasks were paused. The import will resume when enabled.');
     const result=await saveAssignment(task,{id:directory.james.id,role:'admin'},directory.staff,directory.projects,async(path,options)=>{
      if(options?.payload?.id===task.id)options={...options,payload:{...options.payload,record_id:task.project?options.payload.record_id:task.record_id,record_title:task.project?options.payload.record_title:task.record_title}};
      return api(path,options);
     });
     if(!result)throw new HttpError(503,'The task save could not be confirmed.');
    }
    await storeReceipt(api,receiptId,claim,{status:'complete',leaseUntil:null,completedAt:now.toISOString(),plan:undefined,retryAfter:null});tasks+=claim.taskCount;
   }catch(error){
    await storeReceipt(api,receiptId,claim,{status:'failed',leaseUntil:null,retryAfter:new Date(+now+15*60000).toISOString(),detail:error instanceof HttpError?error.message:'The meeting import could not finish. It will be retried.'});
    throw error;
   }
  }
  await configStatus(api,{status:'ready',detail:tasks?'Created '+tasks+' task'+(tasks===1?'':'s')+' from Teams meetings.':'Automatic checks are running. No new completed meeting transcripts need importing.',checkedAt:now.toISOString(),nextCheckAt:null});
  return {status:'ready',handled,tasks};
 }catch(error){
  const detail=error instanceof HttpError?error.message:'The meeting sync could not finish. It will retry automatically.';
  await configStatus(api,{status:error.status===403?'needs-permission':'needs-attention',detail,checkedAt:now.toISOString(),nextCheckAt:new Date(+now+15*60000).toISOString()});
  return {status:error.status===403?'needs-permission':'needs-attention',detail,handled,tasks};
 }
}
