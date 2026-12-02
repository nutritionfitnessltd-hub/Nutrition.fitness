import {platform,reply,fail,requireSecret,HttpError} from '../server/platform.mjs';
import {runSocialTransfers} from '../server/social-delivery.mjs';
export function createSocialSyncHandler({env=process.env,fetcher=fetch}={}){
 return async(req,res)=>{try{
  if(!['GET','POST'].includes(req.method)||req.headers.origin)throw new HttpError(403,'Use the private social transfer connection.');
  requireSecret(req,env.CRON_SECRET);return reply(res,200,await runSocialTransfers({api:platform(env,fetcher),env}));
 }catch(e){return fail(res,e);}};
}
export default createSocialSyncHandler();
