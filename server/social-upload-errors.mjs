import {randomUUID} from 'node:crypto';
import {HttpError} from './platform.mjs';
export const isSocialUpload=f=>f?.type==='blob.generate-client-token'||['social-file-token','social-file-upload','social-file-save'].includes(f?.action);
export function socialUploadFailure(res,error,fields,env={}){
 const reference=randomUUID(),status=error instanceof HttpError?error.status:503;
 const stage=fields.action==='social-file-save'?'Saving the uploaded asset':fields.action==='social-file-upload'?'Uploading the asset':'Authorising the video upload';
 let detail=String(error?.message||'Unknown upload error');
 for(const [key,value] of Object.entries(env))if(typeof value==='string'&&value.length>6&&/TOKEN|SECRET|KEY|PASSWORD/.test(key))detail=detail.replaceAll(value,'[redacted]');
 detail=detail.replace(/(?:vercel_blob_(?:rw|client)_|Bearer\s+|pit-[a-z]+-)[\w.\/-]+/gi,'[redacted]').replace(/[\r\n]/g,' ').slice(0,500);
 console.error('social-upload-failed',JSON.stringify({reference,stage,status,name:error?.name||'Error',detail}));
 res.statusCode=status;res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('Cache-Control','private, no-store');
 return res.end(JSON.stringify({error:stage+' failed. '+(error instanceof HttpError?error.message:'The upload service could not complete this step.')+' Reference: '+reference,reference,stage}));
}
