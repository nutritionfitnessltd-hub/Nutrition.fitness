import test from 'node:test';
import assert from 'node:assert/strict';
import {socialUploadFailure} from '../server/social-upload-errors.mjs';
test('upload diagnostics identify the failed step without leaking credentials to logs or the browser',()=>{
 const saved=console.error,logs=[];console.error=(...args)=>logs.push(args.join(' '));
 try{const res={headers:{},setHeader(k,v){this.headers[k]=v;},end(body){this.body=JSON.parse(body);}};
 socialUploadFailure(res,Error('Invalid vercel_blob_rw_fixture_secret and private-service-secret'),{action:'social-file-token'},{BLOB_READ_WRITE_TOKEN:'vercel_blob_rw_fixture_secret',SUPABASE_SERVICE_ROLE_KEY:'private-service-secret'});
 assert.equal(res.statusCode,503);assert.match(res.body.stage,/Authorising/);assert.match(logs[0],new RegExp(res.body.reference));assert.doesNotMatch(logs[0],/fixture_secret|private-service-secret/);assert.doesNotMatch(JSON.stringify(res.body),/Invalid|fixture_secret|private-service-secret/);
 }finally{console.error=saved;}
});
