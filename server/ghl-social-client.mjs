import {HttpError} from './platform.mjs';
import {ghlLocation,trustedGhlImage} from './ghl-newsletter-client.mjs';
const root='/social-media-posting/'+ghlLocation;
export const ghlSocialUrl='https://app.gohighlevel.com/v2/location/'+ghlLocation+'/social-planner';
export function ghlSocialClient(token,fetcher=fetch,version='v3'){
 if(typeof token!=='string'||token.length<20||/[\s\x00-\x1f]/.test(token))throw new HttpError(503,'Connect the GHL Social Planner integration.');
 async function request(path,method='GET',body){
  let response;try{response=await fetcher('https://services.leadconnectorhq.com'+path,{method,redirect:'error',headers:{Authorization:'Bearer '+token,Version:version,Accept:'application/json',...(body instanceof FormData?{}:{'Content-Type':'application/json'})},body:body===undefined?undefined:body instanceof FormData?body:JSON.stringify(body),signal:AbortSignal.timeout(40000)});}catch{throw new HttpError(503,'GHL did not confirm the transfer. Check Social Planner before retrying.');}
  const result=await response.json().catch(()=>null);
  if(!response.ok||result?.success===false){const raw=result?.message||result?.error_description||result?.error||'';const diagnostic=(Array.isArray(raw)?raw.join('; '):typeof raw==='string'?raw:'').replaceAll(token,'[redacted]').replace(/pit-[a-z]+-[a-f0-9-]+/gi,'[redacted]').replace(/<[^>]*>/g,'').replace(/[\x00-\x1f]/g,' ').slice(0,240);const error=new HttpError(response.status===401||response.status===403?403:503,'GHL returned HTTP '+response.status+(diagnostic?': '+diagnostic:'. Check the Social Planner connection, account permissions and media.'));error.upstreamStatus=response.status;throw error;}
  if(!result||typeof result!=='object')throw new HttpError(503,'GHL returned an incomplete transfer response.');return result;
 }
 return {
  accounts:async()=>{const result=await request(root+'/accounts');if(!Array.isArray(result.results?.accounts))throw new HttpError(503,'GHL did not return its connected accounts.');return result.results.accounts;},
  create:async body=>{if(!['draft','scheduled'].includes(body.status))throw new HttpError(400,'Only draft or future scheduled posts are supported.');return (await request(root+'/posts','POST',body)).results?.post;},
  upload:async(url,name)=>{const body=new FormData();body.set('hosted','true');body.set('fileUrl',url);body.set('name',name);const result=await request('/medias/upload-file','POST',body);if(!trustedGhlImage(result.url))throw new HttpError(503,'GHL did not confirm a trusted media URL.');return result.url;}
 };
}
