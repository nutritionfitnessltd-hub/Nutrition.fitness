import {createHash} from 'node:crypto';
import {get,head,put} from '@vercel/blob';
import {handleUpload} from '@vercel/blob/client';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {HttpError,uuid} from './platform.mjs';
import {saveRecord} from './studio-store.mjs';
import {socialRecord,socialUploadRecord} from './social-schedule.mjs';
import {videoRange} from './production-video.mjs';
import {esc,url} from './studio-ui.mjs';
export const socialTypes={jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp',mp4:'video/mp4',webm:'video/webm',pdf:'application/pdf',zip:'application/zip'};
const limit=250*1024*1024;
export const socialPrefix=(id,actorId)=>'nutrition-library/social-assets/v1/'+createHash('sha256').update(id).digest('hex')+'/'+uuid(actorId)+'/';
function pathInfo(r,actor,path){const prefix=socialPrefix(r.id,actor.id),tail=typeof path==='string'&&path.startsWith(prefix)?path.slice(prefix.length):'',m=/^([a-f0-9-]{36})\.([a-z0-9]+)$/.exec(tail);if(!m||!socialTypes[m[2]])throw new HttpError(400,'Choose a supported social asset.');return {id:uuid(m[1]),type:socialTypes[m[2]]};}
export function socialFiles(r){const files=r.fields.socialPost.files||[];return '<div class="social-asset-grid">'+files.map(f=>{const src=url('social',{id:r.id,file:f.id});return '<figure>'+(f.type.startsWith('image/')?'<img src="'+src+'" alt="'+esc(f.name)+'" loading="lazy">':f.type.startsWith('video/')?'<video controls preload="metadata" src="'+src+'"></video>':'')+'<figcaption><a href="'+src+'" target="_blank" rel="noopener">'+esc(f.name)+'</a> · '+(f.bytes/1024/1024).toFixed(1)+' MB</figcaption></figure>';}).join('')+'</div>';}
export async function socialUpload(req,params,data,env,store={put,generate:handleUpload}){
 const r=socialUploadRecord(data,params.get('id')),f=req.body;if(!env.BLOB_READ_WRITE_TOKEN)throw new HttpError(503,'Private uploads are not connected.');if(r.fields.socialPost.files.length>=10)throw new HttpError(400,'Use up to 10 assets per post.');
 if(f.action==='social-file-upload'){
  const info=pathInfo(r,data.actor,f.pathname);if(typeof f.data!=='string'||f.data.length>2800000||!/^[A-Za-z0-9+/]*={0,2}$/.test(f.data))throw new HttpError(400,'Use the large-file uploader for files over 2 MB.');const bytes=Buffer.from(f.data,'base64');if(!bytes.length||bytes.length>2*1024*1024||bytes.length!==Number(f.bytes))throw new HttpError(400,'The file size could not be verified.');return store.put(f.pathname,bytes,{access:'private',token:env.BLOB_READ_WRITE_TOKEN,contentType:info.type,addRandomSuffix:false,allowOverwrite:false});
 }
 if(f.action==='social-file-token'&&(!Number.isSafeInteger(f.bytes)||f.bytes<=0||f.bytes>limit||typeof f.multipart!=='boolean'))throw new HttpError(400,'Choose a supported asset up to 250 MB.');
 const body=f.action==='social-file-token'?{type:'blob.generate-client-token',payload:{pathname:f.pathname,multipart:f.multipart,clientPayload:null}}:f;
 return store.generate({request:req,body,token:env.BLOB_READ_WRITE_TOKEN,onBeforeGenerateToken:async path=>({allowedContentTypes:[pathInfo(r,data.actor,path).type],maximumSizeInBytes:f.action==='social-file-token'?f.bytes:limit,validUntil:Date.now()+60*60*1000,addRandomSuffix:false,allowOverwrite:false})});
}
export async function socialAttach(f,params,data,api,env,inspect=head){
 const r=socialUploadRecord(data,params.get('id')),info=pathInfo(r,data.actor,f.pathname),prior=r.fields.socialPost.files.find(x=>x.id===info.id);if(prior){if(prior.pathname!==f.pathname)throw new HttpError(409,'Asset conflict. Reload this post.');return r;}
 if(Number(f.revision)!==r.revision)throw new HttpError(409,'This post changed. Reload it before attaching the uploaded asset.');if(r.fields.socialPost.files.length>=10)throw new HttpError(400,'Use up to 10 assets per post.');
 const name=String(f.name||'').trim().replace(/[\\/\u0000-\u001f\u007f]/g,'-').slice(0,200);if(!name)throw new HttpError(400,'Give the asset a filename.');
 const blob=await inspect(f.pathname,{token:env.BLOB_READ_WRITE_TOKEN});if(blob.pathname!==f.pathname||blob.contentType!==info.type||blob.size<=0||blob.size>limit||!new URL(blob.url).hostname.endsWith('.private.blob.vercel-storage.com'))throw new HttpError(400,'This private upload could not be verified.');
 const next=structuredClone(r);delete next.revision;delete next.updatedAt;next.status='Draft';delete next.approval;next.fields.socialPost.files.push({...info,name,pathname:f.pathname,bytes:blob.size,by:data.actor.id,at:new Date().toISOString()});next.fields.socialPost.editedBy=data.actor.id;
 const saved=await saveRecord(api,data.actor,next,r.revision);return {...next,revision:saved.revision};
}
export async function sendSocialFile(req,res,params,data,env,read=get){
 const r=socialRecord(data,params.get('id')),f=r.fields.socialPost.files.find(x=>x.id===params.get('file'));if(!f)throw new HttpError(404,'This asset is unavailable.');pathInfo(r,{id:f.by},f.pathname);
 const inline=/^(image\/(jpeg|png|webp)|video\/(mp4|webm))$/.test(f.type),range=inline?videoRange(req.headers.range,f.bytes):null;res.setHeader('Cache-Control','private, no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Content-Security-Policy',"default-src 'none'; sandbox");res.setHeader('Accept-Ranges','bytes');
 if(range===false){res.statusCode=416;res.setHeader('Content-Range','bytes */'+f.bytes);res.end();return;}
 const result=await read(f.pathname,{access:'private',token:env.BLOB_READ_WRITE_TOKEN,...(range?{headers:{Range:'bytes='+range.start+'-'+range.end}}:{})});if(!result?.stream)throw new HttpError(503,'This asset could not load. Retry shortly.');if(range&&result.headers?.get('content-range')!=='bytes '+range.start+'-'+range.end+'/'+f.bytes){await result.stream.cancel();throw new HttpError(503,'This playback range could not be confirmed.');}
 res.statusCode=range?206:200;res.setHeader('Content-Type',inline?f.type:'application/octet-stream');res.setHeader('Content-Length',String(range?.length||f.bytes));res.setHeader('Content-Disposition',(inline?'inline':'attachment')+"; filename*=UTF-8''"+encodeURIComponent(f.name).replace(/['()*]/g,c=>'%'+c.charCodeAt(0).toString(16)));if(range)res.setHeader('Content-Range','bytes '+range.start+'-'+range.end+'/'+f.bytes);await pipeline(Readable.fromWeb(result.stream),res);
}
