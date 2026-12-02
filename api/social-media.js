import {platform,HttpError,fail} from '../server/platform.mjs';
import {verifyDeliveryMedia} from '../server/social-delivery.mjs';
import {sendSocialFile} from '../server/social-files.mjs';
export function createSocialMediaHandler({env=process.env,fetcher=fetch,read}={}){
 return async(req,res)=>{try{
  if(!['GET','HEAD'].includes(req.method))throw new HttpError(405,'Use GET or HEAD.');
  const params=new URL(req.url,'https://team.nutrition.fitness').searchParams;verifyDeliveryMedia(params,env);
  const api=platform(env,fetcher),[row]=await api('/rest/v1/nufi_studio_items?select=id,payload,revision&id=eq.'+encodeURIComponent(params.get('id')),{service:true});
  if(!row||row.revision!==Number(params.get('revision'))||row.payload.status!=='Approved'||row.payload.approval?.revision!==row.revision)throw new HttpError(403,'This asset is no longer approved for transfer.');
  const r={...row.payload,id:row.id,revision:row.revision};
  if(req.method==='HEAD'){const file=r.fields.socialPost.files.find(f=>f.id===params.get('file'));if(!file)throw new HttpError(404,'Asset unavailable.');res.statusCode=200;res.setHeader('Cache-Control','private, no-store');res.setHeader('Content-Type',file.type);res.setHeader('Content-Length',String(file.bytes));return res.end();}
  return await sendSocialFile(req,res,params,{actor:{role:'admin'},byId:new Map([[r.id,r]]),assigned:new Set()},env,read);
 }catch(e){return fail(res,e);}};
}
export default createSocialMediaHandler();
