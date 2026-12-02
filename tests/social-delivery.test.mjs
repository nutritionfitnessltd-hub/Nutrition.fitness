import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {socialPostPayload,queueSocialDelivery,transferSocial,deliveryMediaUrl,verifyDeliveryMedia,deliveryId} from '../server/social-delivery.mjs';
import {canUploadSocial,canEditSocial,socialRecord,changeSocial,socialPage} from '../server/social-schedule.mjs';
import {socialAttach,socialPrefix} from '../server/social-files.mjs';
import {ghlLocation} from '../server/ghl-newsletter-client.mjs';
import {handleStudio} from '../server/studio.mjs';
import {createSocialMediaHandler} from '../api/social-media.js';
const owner=randomUUID(),joyce=randomUUID(),id='fixture-social-post',env={NUFI_GHL_SEAL_KEY:'a'.repeat(64),BLOB_READ_WRITE_TOKEN:'fixture'};
const source=()=>({id,revision:3,kind:'campaign',status:'Approved',title:'Post',approval:{revision:3,by:owner},fields:{body:'Caption',socialPost:{enabled:true,ownerId:owner,channels:['Instagram'],format:'Post',publishAt:new Date(Date.now()+86400000).toISOString(),files:[{id:randomUUID(),type:'image/png',name:'creative.png',bytes:12,by:joyce}]}}});
const accounts=[{id:'instagram-account',platform:'instagram',locationId:ghlLocation}];
function fixture(){const record=source(),rows=new Map([[id,{id,payload:record,revision:record.revision}]]);let creates=0;const api=async(path,o={})=>{
 if(o.payload?.item){const p=o.payload,old=rows.get(p.item);if((old?.revision||0)!==p.expected)return [];const row={id:p.item,payload:structuredClone(p.document),revision:p.expected+1};rows.set(p.item,row);return [structuredClone(row)];}
 const match=new URL(path,'https://fixture.test').searchParams.get('id');return match?.startsWith('eq.')?[rows.get(decodeURIComponent(match.slice(3)))].filter(Boolean):[];
 };const client={accounts:async()=>accounts,upload:async()=> 'https://storage.googleapis.com/fixture/creative.png',create:async body=>{creates++;return {_id:'remote-post',status:body.status};}};return {record,rows,api,client,creates:()=>creates};}
test('explicit upload contributor can attach to readable James-owned post and submit, without caption editing',async()=>{
 const f=fixture(),r=f.record;r.status='Draft';delete r.approval;
 const actor={id:joyce,role:'staff',access:{library:true,work:true,edit:true,all_library:true,upload_social_assets:true}},data={actor,items:[r],byId:new Map([[id,r]]),assigned:new Set(),people:[{id:owner,name:'James'}]};
 assert.equal(canUploadSocial(data,r),true);assert.equal(canEditSocial(data,r),false);assert.throws(()=>socialRecord(data,id,true),e=>e.status===403);
 const pathname=socialPrefix(id,joyce)+randomUUID()+'.png';const saved=await socialAttach({revision:3,pathname,name:'Joyce.png'},new URLSearchParams({id}),data,f.api,env,async()=>({pathname,contentType:'image/png',size:12,url:'https://fixture.private.blob.vercel-storage.com/creative'}));
 assert.equal(saved.fields.socialPost.ownerId,owner);assert.equal(saved.fields.socialPost.files.at(-1).by,joyce);
 data.byId.set(id,saved);const submitted=await changeSocial({action:'social-submit',id,revision:saved.revision},data,f.api);assert.equal(submitted.status,'In review');
 assert.match(socialPage(new URLSearchParams({id}),data,env),/data-social-upload/);assert.doesNotMatch(socialPage(new URLSearchParams({id}),data,env),/>Edit post</);
 actor.access.upload_social_assets=false;assert.equal(canUploadSocial(data,r),false);
});
test('manual export includes caption, hashtags and media; auto uses the approved future time',()=>{
 const r=source();r.fields.socialPost.hashtags='#nutrition';const media=[{url:'https://storage.googleapis.com/test.png',type:'image/png'}];
 const manual=socialPostPayload(r,'manual',accounts,media);assert.equal(manual.status,'draft');assert.equal(manual.scheduleDate,undefined);assert.equal(manual.summary,'Caption\n\n#nutrition');assert.deepEqual(manual.media,media);
 assert.equal(socialPostPayload(r,'auto',accounts,media).scheduleDate,r.fields.socialPost.publishAt);
 r.status='Draft';assert.throws(()=>socialPostPayload(r,'auto',accounts,media),e=>e.status===409);
});
test('expired schedules, ambiguous channels and unsuitable media never schedule silently',()=>{
 const r=source(),media=[{type:'image/png',url:'https://storage.googleapis.com/test.png'}];
 assert.throws(()=>socialPostPayload(r,'auto',[...accounts,...accounts],media),/one connected/);
 r.fields.socialPost.publishAt='2020-01-01';assert.throws(()=>socialPostPayload(r,'auto',accounts,media),/future/);
 assert.throws(()=>socialPostPayload(r,'manual',accounts,[]),/export/);
 r.fields.socialPost.files.push({type:'image/webp'});assert.throws(()=>socialPostPayload(r,'manual',accounts,media),/WebP/);
});
test('media transfer links expire and bind the exact approved record, revision and file',()=>{
 const r=source(),params=new URL(deliveryMediaUrl(r,r.fields.socialPost.files[0],env)).searchParams;
 verifyDeliveryMedia(params,env);params.set('revision','4');assert.throws(()=>verifyDeliveryMedia(params,env),e=>e.status===403);
 const expired=new URL(deliveryMediaUrl(r,r.fields.socialPost.files[0],env,Date.now()-3600000)).searchParams;assert.throws(()=>verifyDeliveryMedia(expired,env),e=>e.status===403);
});
for(const mode of ['manual','auto'])test(mode+' transfer persists its GHL receipt and retries cannot create duplicate posts',async()=>{
 const f=fixture();await queueSocialDelivery(f.record,mode,f.api);assert.equal((await transferSocial({...f,env})).status,mode==='manual'?'draft':'scheduled');
 await transferSocial({...f,env});await queueSocialDelivery(f.record,mode,f.api);assert.equal(f.creates(),1);assert.equal(f.rows.get(deliveryId(id)).payload.fields.postId,'remote-post');
});
test('an uncertain create is held rather than duplicated on retry',async()=>{
 const f=fixture();f.client.create=async()=>{throw Error('Network interrupted');};await queueSocialDelivery(f.record,'manual',f.api);
 assert.equal((await transferSocial({...f,env})).status,'needs-check');let calls=0;f.client.create=async()=>{calls++;};await transferSocial({...f,env});assert.equal(calls,0);
});
test('source changes and concurrent claims prevent external scheduling',async()=>{
 const f=fixture();await queueSocialDelivery(f.record,'auto',f.api);f.rows.get(id).revision=4;
 assert.equal((await transferSocial({...f,env})).status,'failed');assert.equal(f.creates(),0);
 const g=fixture();await queueSocialDelivery(g.record,'auto',g.api);const results=await Promise.allSettled([transferSocial({...g,env}),transferSocial({...g,env})]);assert.equal(g.creates(),1);assert.ok(results.some(r=>r.status==='rejected'||r.value.status==='busy'));
});
test('Joyce upload transport checks one post without rebuilding the workspace',async()=>{
 const r=source();r.status='Draft';const actor={id:joyce,role:'staff',access:{library:true,work:true,edit:true,all_library:true,upload_social_assets:true}},calls=[];
 const res={headers:{},setHeader(k,v){this.headers[k]=v;},end(b){this.body=b;}};
 await handleStudio({method:'POST',headers:{accept:'application/json'},body:{action:'social-file-upload',pathname:socialPrefix(id,joyce)+randomUUID()+'.png',data:'invalid!',bytes:1}},res,{params:new URLSearchParams({studio:'social',id}),actor,api:async path=>{calls.push(path);return [{id,payload:r,revision:3}];},env,load:async()=>assert.fail('Must not rebuild the workspace')});
 assert.equal(res.statusCode,400);assert.equal(calls.length,1);assert.match(JSON.parse(res.body).error,/large-file/);
});

test('video token transport retains non-enumerable request headers and method on Vercel',async()=>{
 const r=source();r.status='Draft';r.fields.socialPost.files=[];
 const actor={id:joyce,role:'staff',access:{library:true,work:true,edit:true,all_library:true,upload_social_assets:true}};
 const req={body:{action:'social-file-token',pathname:socialPrefix(id,joyce)+randomUUID()+'.mp4',bytes:8*1024*1024,multipart:true}};
 Object.defineProperties(req,{headers:{get:()=>({accept:'application/json'})},method:{get:()=> 'POST'},url:{get:()=>'/content-library/?work=1&studio=social&id='+id}});
 const res={headers:{},setHeader(k,v){this.headers[k]=v;},end(b){this.body=b;}};
 await handleStudio(req,res,{params:new URLSearchParams({studio:'social',id}),actor,api:async()=>[{id,payload:r,revision:3}],env:{BLOB_READ_WRITE_TOKEN:'vercel_blob_rw_fixture_secret'},load:async()=>assert.fail('Must not rebuild the workspace')});
 assert.equal(res.statusCode,200);assert.match(JSON.parse(res.body).clientToken,/^vercel_blob_client_fixture_/);assert.match(res.headers['Content-Type'],/application\/json/);
});
test('signed media endpoint denies revoked approvals and supports a bounded HEAD request',async()=>{
 const r=source(),address=deliveryMediaUrl(r,r.fields.socialPost.files[0],env),runtime={...env,SUPABASE_URL:'https://fixture.test',SUPABASE_SERVICE_ROLE_KEY:'fixture',SUPABASE_ANON_KEY:'fixture',SITE_URL:'https://fixture.test'};
 const handler=createSocialMediaHandler({env:runtime,fetcher:async()=>new Response(JSON.stringify([{id,payload:r,revision:r.revision}]),{headers:{'Content-Type':'application/json'}})});
 const response=()=>({headers:{},setHeader(k,v){this.headers[k]=v;},status(code){this.statusCode=code;return this;},json(body){this.body=body;},end(b){this.body=b;}});
 let res=response();await handler({method:'HEAD',url:address,headers:{}},res);assert.equal(res.statusCode,200);assert.equal(res.headers['Content-Length'],'12');assert.equal(res.body,undefined);
 r.status='Draft';res=response();await handler({method:'GET',url:address,headers:{}},res);assert.equal(res.statusCode,403);
});
