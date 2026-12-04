import {platform,reply,fail,requireSecret,HttpError} from '../server/platform.mjs';
import {runTeamsMeetings} from '../server/teams-meeting-sync.mjs';
import {runAutoRecording} from '../server/teams-auto-recording.mjs';
export function createTeamsMeetingSync({env=process.env,fetcher=fetch,api,now=()=>new Date()}={}){
 return async(req,res)=>{try{
  if(!['GET','POST'].includes(req.method)||req.headers.origin)throw new HttpError(403,'Use the private Teams meeting scheduler.');
  requireSecret(req,env.CRON_SECRET);
  const store=api||platform(env,fetcher),at=now();
  const recording=await runAutoRecording({api:store,env,fetcher,now:at});
  return reply(res,200,{...await runTeamsMeetings({api:store,env,fetcher,now:at}),recording});
 }catch(error){return fail(res,error);}};
}
export default createTeamsMeetingSync();
