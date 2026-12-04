import {HttpError} from './platform.mjs';
export const teamsOrganiser={email:'james@nutrition.fitness',id:'0f0590a2-6f91-44e8-8bb3-8912a46ffe4b'};
const root='https://graph.microsoft.com/v1.0/users/'+teamsOrganiser.id+'/onlineMeetings/';
export const teamsCredentialsReady=env=>!!(env.EXCHANGE_TENANT_ID&&env.EXCHANGE_CLIENT_ID&&env.EXCHANGE_CLIENT_SECRET);
function graphFailure(status,body){
 const code=body?.error?.innerError?.code||body?.error?.code;
 const messages={GraphAccessToTranscriptsDisabled:'Microsoft Teams has disabled Graph transcript access. Enable Transcript API access in Teams meeting settings.',SpeakerAttributionNotAllowed:'Microsoft has disabled speaker attribution.',Forbidden:'Microsoft has not authorised transcript access for James. Grant OnlineMeetingTranscript.Read.All and an application access policy for James only.',Authorization_RequestDenied:'Microsoft has not authorised the transcript-read permission.'};
 return new HttpError(status===401||status===403?403:503,messages[code]||(status===401||status===403?'Microsoft has not authorised transcript access for James. Check the application permission, admin consent and James-only access policy.':'Microsoft could not return the meeting transcripts. The next scheduled check will retry.'));
}
export async function teamsGraph(env,fetcher=fetch){
 if(!teamsCredentialsReady(env))throw new HttpError(503,'The Microsoft application connection is not configured.');
 const r=await fetcher('https://login.microsoftonline.com/'+encodeURIComponent(env.EXCHANGE_TENANT_ID)+'/oauth2/v2.0/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:env.EXCHANGE_CLIENT_ID,client_secret:env.EXCHANGE_CLIENT_SECRET,grant_type:'client_credentials',scope:'https://graph.microsoft.com/.default'}).toString(),signal:AbortSignal.timeout(15000)});
 const auth=await r.json().catch(()=>null);if(!r.ok||typeof auth?.access_token!=='string')throw new HttpError(503,'Microsoft application sign-in failed. Check the existing application credentials.');
 const headers={Authorization:'Bearer '+auth.access_token};
 async function request(url,accept='application/json',payload){
  const response=await fetcher(url,{method:payload?'PATCH':'GET',headers:{...headers,Accept:accept,...(payload?{'Content-Type':'application/json'}:{}),Prefer:'outlook.timezone="UTC"'},...(payload?{body:JSON.stringify(payload)}:{}),redirect:'error',signal:AbortSignal.timeout(25000)});
  if(!response.ok){const body=await response.json().catch(()=>null);if(body?.error?.innerError?.code==='SpeakerAttributionNotAllowed'&&accept==='text/vtt')return request(url,'application/vnd.microsoft.graph.transcript+text');throw graphFailure(response.status,body);}
  if(response.status===204)return null;
  if(accept==='application/json')return response.json();
  if(Number(response.headers.get('content-length'))>220000)throw new HttpError(413,'This meeting transcript is too large for automatic task extraction.');
  const reader=response.body.getReader(),chunks=[];let bytes=0;
  try{for(;;){const next=await reader.read();if(next.done)break;bytes+=next.value.length;if(bytes>220000)throw new HttpError(413,'This meeting transcript is too large for automatic task extraction.');chunks.push(Buffer.from(next.value));}}finally{await reader.cancel().catch(()=>{});}
  return Buffer.concat(chunks).toString('utf8');
 }
 return {
  async upcoming(since,until){
   const calendarRoot='https://graph.microsoft.com/v1.0/users/'+teamsOrganiser.id+'/calendarView';
   let url=calendarRoot+'?'+new URLSearchParams({startDateTime:since,endDateTime:until,'$select':'id,isOrganizer,organizer,isCancelled,isOnlineMeeting,onlineMeetingProvider,onlineMeeting,start','$top':'100','$orderby':'start/dateTime'}),rows=[];
   for(let page=0;url;page++){
    const parsed=new URL(url);if(page>=10||parsed.origin!=='https://graph.microsoft.com'||parsed.pathname!==new URL(calendarRoot).pathname)throw new HttpError(503,'Calendar pagination could not be safely completed.');
    const r=await request(url);if(!Array.isArray(r.value))throw new HttpError(503,'Microsoft returned an incomplete calendar.');rows.push(...r.value);url=r['@odata.nextLink']||null;
   }return rows;
  },
  async meetingByJoinUrl(url){
   const result=await request(root+'?'+new URLSearchParams({'$filter':"JoinWebUrl eq '"+url.replaceAll("'","''")+"'"}));
   if(result.value?.length!==1||!result.value[0].id)throw new HttpError(503,'Microsoft could not resolve this upcoming Teams meeting.');return result.value[0];
  },
  meeting:id=>request(root+encodeURIComponent(id)),
  enableRecording:id=>request(root+encodeURIComponent(id),'application/json',{recordAutomatically:true,allowRecording:true,allowTranscription:true}),
  async list(since,until){
   let url=root+"getAllTranscripts(meetingOrganizerUserId='"+teamsOrganiser.id+"',startDateTime="+since+",endDateTime="+until+")",rows=[];
   for(let page=0;url;page++){
    const target=new URL(url),allowed=[root,root.replace('/users/'+teamsOrganiser.id+'/',"/users('"+teamsOrganiser.id+"')/"),root.replace('/users/'+teamsOrganiser.id+'/','/users('+teamsOrganiser.id+')/')];
    if(page>=10||target.origin!=='https://graph.microsoft.com'||!allowed.some(prefix=>url.startsWith(prefix+'getAllTranscripts')))throw new HttpError(503,'Microsoft transcript pagination could not be safely completed.');
    const result=await request(url);if(!Array.isArray(result.value))throw new HttpError(503,'Microsoft returned an incomplete transcript list.');
    for(const t of result.value){if(t.meetingOrganizer?.user?.id!==teamsOrganiser.id)continue;if(typeof t.id!=='string'||!t.id||typeof t.meetingId!=='string'||!t.meetingId)continue;rows.push(t);}
    url=result['@odata.nextLink']||null;
   }return rows;
  },
  metadata:t=>request(root+encodeURIComponent(t.meetingId)+'/transcripts/'+encodeURIComponent(t.id)),
  content:t=>request(root+encodeURIComponent(t.meetingId)+'/transcripts/'+encodeURIComponent(t.id)+'/content','text/vtt')
 };
}
