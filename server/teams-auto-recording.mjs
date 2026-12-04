import {teamsGraph,teamsOrganiser} from './teams-meeting-graph.mjs';
import {randomUUID} from 'node:crypto';
import {HttpError} from './platform.mjs';
export const recordingConfigId='private:teams-auto-recording';
const table='/rest/v1/nufi_library_display',service={service:true};
export async function recordingConfig(api){return (await api(table+'?id=eq.'+recordingConfigId+'&select=payload',service))[0]?.payload;}
export async function enableRecording(api,enabled){
 const previous=await recordingConfig(api);
 await api(table+'?on_conflict=id',{...service,method:'POST',headers:{Prefer:'resolution=merge-duplicates,return=minimal'},payload:{id:recordingConfigId,payload:{...previous,enabled,version:randomUUID(),status:enabled?'pending':'paused',detail:enabled?'Automatic recording and transcription requested for James’s upcoming meetings.':'Automatic recording setup is paused.'}}});
}
export async function runAutoRecording({api,env,fetcher=fetch,now=new Date(),client}){
 const config=await recordingConfig(api);if(!config?.enabled)return {status:'paused'};
 const status=async patch=>api(table+'?id=eq.'+recordingConfigId+'&payload->>version=eq.'+encodeURIComponent(config.version),{...service,method:'PATCH',payload:{payload:{...config,...patch,checkedAt:now.toISOString()}}});
 try{
  client ||= await teamsGraph(env,fetcher);
  const events=await client.upcoming(now.toISOString(),new Date(+now+90*86400000).toISOString());
  const seen=new Set(),deadline=Date.now()+45000;let checked=0,updated=0;
  for(const event of events){
   if(event.isCancelled||event.isOrganizer!==true||event.organizer?.emailAddress?.address?.toLowerCase()!==teamsOrganiser.email||!event.isOnlineMeeting||event.onlineMeetingProvider!=='teamsForBusiness')continue;
   const start=event.start?.dateTime,at=typeof start==='string'?Date.parse(start+(/Z$|[+-]\d\d:\d\d$/.test(start)?'':'Z')):NaN;
   if(!Number.isFinite(at)||at<=+now)continue;
   const url=event.onlineMeeting?.joinUrl;if(typeof url!=='string'||seen.has(url))continue;seen.add(url);
   if(Date.now()>deadline)throw new HttpError(503,'The upcoming meeting scan reached its time limit. It will retry on the next check.');
   if(checked>=50)throw new HttpError(503,'More than 50 upcoming meeting links need checking. Narrow the automation window before continuing.');
   checked++;
   const meeting=await client.meetingByJoinUrl(url);
   if(meeting.participants?.organizer?.identity?.user?.id!==teamsOrganiser.id)throw new HttpError(403,'The meeting organiser did not match James. No settings were changed for this meeting.');
   if(meeting.isBroadcast||meeting.chatInfo?.threadId?.includes('@thread.tacv2'))continue;
   if(meeting.recordAutomatically===true&&meeting.allowRecording===true&&meeting.allowTranscription===true)continue;
   if(!(await recordingConfig(api))?.enabled)break;
   await client.enableRecording(meeting.id);
   const verified=await client.meeting(meeting.id);
   if(verified.participants?.organizer?.identity?.user?.id!==teamsOrganiser.id||verified.recordAutomatically!==true||verified.allowRecording!==true||verified.allowTranscription!==true)throw new HttpError(503,'Microsoft did not confirm automatic recording and transcription. The next check will retry.');
   updated++;
  }
  const detail='Checked '+checked+' upcoming James-organised meeting'+(checked===1?'':'s')+'. Enabled and verified automatic recording and transcription on '+updated+'.';
  await status({status:'ready',detail,checked,updated});return {status:'ready',checked,updated};
 }catch(error){const detail=error.status===403?'Microsoft has not authorised automatic recording setup. Verify James-scoped calendar read access and OnlineMeetings.ReadWrite.All with the James-only Teams access policy.':error instanceof HttpError?error.message:'Automatic recording setup could not finish. It will retry on the next check.';await status({status:'needs-attention',detail});return {status:'needs-attention',detail};}
}
