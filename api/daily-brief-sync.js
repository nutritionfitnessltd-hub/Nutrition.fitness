import {platform,reply,fail,requireSecret,HttpError} from '../server/platform.mjs';
import {runDailyBriefs} from '../server/daily-briefs.mjs';
export function createDailyBriefSyncHandler({env=process.env,fetcher=fetch,api,now=()=>new Date()}={}){
 return async(req,res)=>{try{
  if(!['GET','POST'].includes(req.method)||req.headers.origin)throw new HttpError(403,'Use the private morning brief scheduler.');
  requireSecret(req,env.CRON_SECRET);
  const dryRun=new URL(req.url||'/', 'https://localhost').searchParams.get('dryRun')==='1';
  const result=await runDailyBriefs({api:api||platform(env,fetcher),env,fetcher,now:now(),dryRun});
  return reply(res,200,result);
 }catch(error){return fail(res,error);}};
}
export default createDailyBriefSyncHandler();
