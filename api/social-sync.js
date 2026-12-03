import {platform,reply,fail,requireSecret,HttpError} from '../server/platform.mjs';
import {runSocialTransfers} from '../server/social-delivery.mjs';
import {runSocialStudioJobs} from '../server/social-creative-jobs.mjs';
export function createSocialSyncHandler({env=process.env,fetcher=fetch}={}){
 return async(req,res)=>{try{
  if(!['GET','POST'].includes(req.method)||req.headers.origin)throw new HttpError(403,'Use the private social transfer connection.');
  requireSecret(req,env.CRON_SECRET);const api=platform(env,fetcher);
  const results=await Promise.allSettled([runSocialTransfers({api,env,fetcher}),runSocialStudioJobs({api,env,fetcher})]);
  return reply(res,200,Object.fromEntries(results.map((r,i)=>[['transfers','generation'][i],r.status==='fulfilled'?r.value:{status:'needs-attention'}])));
 }catch(e){return fail(res,e);}};
}
export default createSocialSyncHandler();
