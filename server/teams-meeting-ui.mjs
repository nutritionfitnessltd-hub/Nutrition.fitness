import {teamsOrganiser,teamsCredentialsReady} from './teams-meeting-graph.mjs';
import {teamsConfigId,readTeamsConfig,meetingDirectory,runTeamsMeetings,setTeamsEnabled} from './teams-meeting-sync.mjs';
import {extractMeetingActions} from './teams-meeting-extract.mjs';
import {HttpError} from './platform.mjs';
import {esc,form,hidden,button} from './studio-ui.mjs';
export async function teamsMeetingPanel(data,env,api){
 if(data.actor.role!=='admin')return '';
 const c=await readTeamsConfig(api),ready=teamsCredentialsReady(env)&&!!env.OPENAI_API_KEY;
 const states={pending:'Checking Microsoft access',ready:'Automatic checks running','needs-permission':'Microsoft permission needed','needs-attention':'Connection needs attention',paused:'Paused'};
 return '<section class="panel" id="teams-meetings"><h2>Teams meetings → tasks</h2><p><strong>'+esc(c?states[c.status]||'Ready to check':'Automatic task creation requested')+'</strong></p><p>Meetings organised by <b>'+teamsOrganiser.email+'</b> only. New completed transcripts are checked every five minutes. Agreed actions become assigned workspace tasks automatically.</p><p>Unclear owners are assigned to James for follow-up. Missing deadlines stay blank. No historical meetings are imported before activation.</p>'+(c?.detail?'<p role="status">'+esc(c.detail)+'</p>':'')+(c?.checkedAt?'<p class="meta">Last check: '+esc(new Date(c.checkedAt).toLocaleString('en-GB',{timeZone:'Europe/London'}))+' UK time</p>':'')+(!ready?'<p>The existing Microsoft application and OpenAI connections must both be configured.</p>':'')+(c?.extractionTestAt?'<p role="status">Task extraction test passed. No tasks were created.</p>':'')+'<div class="studio-actions">'+form('teams-meetings-check','',{section:'connections'},'Check Microsoft access')+form('teams-meetings-test','',{section:'connections'},'Test task extraction')+(c?form('teams-meetings-toggle',hidden('version',c.version)+hidden('enabled',c.enabled?'no':'yes'),{section:'connections'},c.enabled?'Pause automatic tasks':'Resume automatic tasks'):'')+'</div><p class="meta">The extraction test uses a synthetic meeting and creates no tasks.</p><details><summary>Microsoft administrator setup</summary><p>Use application <code>'+esc(env.EXCHANGE_CLIENT_ID||'the existing Microsoft application')+'</code>. Grant the Microsoft Graph application permission <code>OnlineMeetingTranscript.Read.All</code> with administrator consent, then grant an application access policy to James only (<code>'+teamsOrganiser.id+'</code>). Do not assign it globally.</p><p>In Teams meeting settings enable Graph transcript access. Meetings must be transcribed. Scheduled non-channel meetings are supported; channel meetings and ad hoc calls are not imported by this connection.</p>'+button('Microsoft setup guidance','https://learn.microsoft.com/en-us/graph/cloud-communication-online-meeting-application-access-policy')+'</details></section>';
}
export async function teamsMeetingAction(f,data,api,env,fetcher=fetch){
 if(data.actor.role!=='admin')throw new HttpError(403,'Administrator access is required.');
 if(f.action==='teams-meetings-toggle'){await setTeamsEnabled(api,{enabled:f.enabled==='yes',version:f.version});return;}
 if(f.action==='teams-meetings-check'){await runTeamsMeetings({api,env,fetcher,checkOnly:true});return;}
 if(f.action==='teams-meetings-test'){
  const directory=await meetingDirectory(api),text='James Calam: I will check the Instagram account connection tomorrow. That is the agreed action. There are no other follow-ups.';
  const actions=await extractMeetingActions({text,...directory,meetingDate:new Date().toLocaleDateString('en-CA',{timeZone:'Europe/London'}),env,fetcher});
  if(actions.length!==1||actions[0].assigneeId!==directory.james.id)throw new HttpError(503,'The extraction test did not return the expected assignment. No tasks were created.');
  const [row]=await api('/rest/v1/nufi_library_display?id=eq.'+encodeURIComponent(teamsConfigId)+'&select=payload',{service:true});
  if(row)await api('/rest/v1/nufi_library_display?id=eq.'+encodeURIComponent(teamsConfigId)+'&payload->>version=eq.'+encodeURIComponent(row.payload.version),{service:true,method:'PATCH',payload:{payload:{...row.payload,extractionTestAt:new Date().toISOString()}}});
 }
}
