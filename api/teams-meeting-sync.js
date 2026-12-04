import {platform,reply,fail,requireSecret,HttpError} from '../server/platform.mjs';
import {runTeamsMeetings} from '../server/teams-meeting-sync.mjs';
export function createTeamsMeetingSync({env=process.env,fetcher=fetch,api,now=()=>new Date()}={}){
 return async(req,res)=>{try{
  if(!['GET','POST'].includes(req.method)||req.headers.origin)throw new HttpError(403,'Use the private Teams meeting scheduler.');
  requireSecret(req,env.CRON_SECRET);
  return reply(res,200,await runTeamsMeetings({api:api||platform(env,fetcher),env,fetcher,now:now()}));
 }catch(error){return fail(res,error);}};
}
export default createTeamsMeetingSync();
