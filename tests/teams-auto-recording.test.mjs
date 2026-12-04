import test from 'node:test';
import assert from 'node:assert/strict';
import {runAutoRecording,recordingConfigId} from '../server/teams-auto-recording.mjs';
import {teamsGraph,teamsOrganiser} from '../server/teams-meeting-graph.mjs';
const now=new Date('2026-12-04T12:00:00Z');
const event=()=>({isOrganizer:true,organizer:{emailAddress:{address:teamsOrganiser.email}},isOnlineMeeting:true,onlineMeetingProvider:'teamsForBusiness',start:{dateTime:'2026-12-05T12:00:00'},onlineMeeting:{joinUrl:'https://teams.microsoft.com/l/meetup-join/fixture'}});
function fixture(){
 let config={enabled:true,version:'fixture'};const meetings=new Map();let writes=0;
 const api=async(p,o={})=>{assert.ok(p.includes(recordingConfigId));if(o.method==='PATCH'){config=o.payload.payload;return [];}return [{payload:config}];};
 const client={upcoming:async()=>[event()],meetingByJoinUrl:async()=>({id:'meeting',participants:{organizer:{identity:{user:{id:teamsOrganiser.id}}}},...meetings.get('meeting')}),enableRecording:async id=>{writes++;meetings.set(id,{recordAutomatically:true,allowRecording:true,allowTranscription:true});},meeting:async()=>client.meetingByJoinUrl()};
 return {api,client,get config(){return config;},get writes(){return writes;}};
}
test('enables all recording flags, verifies the result, and repeats without writing again',async()=>{
 const f=fixture();let r=await runAutoRecording({...f,now});assert.equal(r.updated,1);assert.equal(f.writes,1);assert.equal(f.config.status,'ready');r=await runAutoRecording({...f,now});assert.equal(r.updated,0);assert.equal(f.writes,1);
});
test('never changes another organiser, cancelled, past, non-Teams, or duplicate events',async()=>{
 const f=fixture();f.client.upcoming=async()=>[{...event(),isOrganizer:false},{...event(),organizer:{emailAddress:{address:'other@example.test'}}},{...event(),isCancelled:true},{...event(),start:{dateTime:'2026-12-01T12:00:00Z'}},{...event(),onlineMeetingProvider:'unknown'},event(),event()];await runAutoRecording({...f,now});assert.equal(f.writes,1);
});
test('fails closed when the resolved meeting organiser differs',async()=>{
 const f=fixture();f.client.meetingByJoinUrl=async()=>({id:'other',participants:{organizer:{identity:{user:{id:'other'}}}}});const r=await runAutoRecording({...f,now});assert.equal(r.status,'needs-attention');assert.equal(f.writes,0);
});
test('a failed read-back is reported and retried instead of claiming success',async()=>{
 const f=fixture();f.client.meeting=async()=>({});const r=await runAutoRecording({...f,now});assert.equal(r.status,'needs-attention');assert.match(f.config.detail,/did not confirm/);
});
test('paused configuration performs no calendar reads or writes',async()=>{
 const f=fixture();f.config.enabled=false;f.client.upcoming=async()=>assert.fail();assert.equal((await runAutoRecording({...f,now})).status,'paused');assert.equal(f.writes,0);
});
test('Graph calendar pagination cannot disclose its token to another host or user',async()=>{
 for(const next of ['https://hostile.example/calendar','https://graph.microsoft.com/v1.0/users/other/calendarView']){
 let requests=0;const client=await teamsGraph({EXCHANGE_CLIENT_ID:'fixture',EXCHANGE_CLIENT_SECRET:'fixture',EXCHANGE_TENANT_ID:'fixture'},async url=>{requests++;return url.includes('oauth2')?Response.json({access_token:'fixture'}):Response.json({value:[], '@odata.nextLink':next});});await assert.rejects(()=>client.upcoming(now.toISOString(),now.toISOString()),/pagination/);assert.equal(requests,2);
 }
});
test('Graph patches only the recording flags and encodes meeting IDs',async()=>{
 let request;const client=await teamsGraph({EXCHANGE_CLIENT_ID:'fixture',EXCHANGE_CLIENT_SECRET:'fixture',EXCHANGE_TENANT_ID:'fixture'},async(url,o)=>{if(url.includes('oauth2'))return Response.json({access_token:'fixture'});request={url,...o};return new Response(null,{status:204});});await client.enableRecording('id/with/slash');assert.equal(request.method,'PATCH');assert.ok(request.url.endsWith('/id%2Fwith%2Fslash'));assert.deepEqual(JSON.parse(request.body),{recordAutomatically:true,allowRecording:true,allowTranscription:true});
});
