import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHmac} from 'node:crypto';
import {PassThrough} from 'node:stream';
import {ReadableStream} from 'node:stream/web';
import {changeSocial,socialReady,socialPage,socialRecord} from '../server/social-schedule.mjs';
import {socialAttach,socialPrefix,socialUpload,sendSocialFile} from '../server/social-files.mjs';
import {authorizeStudioRequest} from '../server/library-permissions.mjs';
import {handleLibraryWork} from '../server/library-work.mjs';
import {ndaDocument,welcomeFixture} from './nda-fixture.mjs';
function fixture(){
 const admin={id:randomUUID(),role:'admin',name:'Alex'},owner={id:randomUUID(),role:'staff',name:'Sam',access:{library:true,edit:true,work:true}},reviewer={id:randomUUID(),role:'staff',name:'Robin',access:{library:true,work:true,review_marketing:true}},outsider={id:randomUUID(),role:'staff',access:{library:true,edit:true,work:true}},rows=new Map();
 const people=[admin,owner,reviewer].map(a=>({...a,email:'fixture@example.test'}));
 const api=async(path,o={})=>{
  const welcome=welcomeFixture(path);if(welcome)return welcome;
  if(path.includes('nufi_studio_save')){const f=o.payload,old=rows.get(f.item);if((old?.revision||0)!==f.expected)return [];const row={id:f.item,revision:f.expected+1,payload:structuredClone(f.document),updated_at:new Date().toISOString()};rows.set(f.item,row);return [structuredClone(row)];}
  if(path.includes('nufi_studio_items'))return [...rows.values()];
  if(path.includes('nufi_library_staff')){const q=new URL(path,'https://fixture.test').searchParams,id=q.get('id')?.slice(3);return people.filter(p=>!id||p.id===id);}
  if(path.includes('nufi_members'))return [{user_id:admin.id,role:'admin',status:'active'}];
  if(path.includes('nufi_library_nda_agreements'))return [ndaDocument];if(path.includes('nufi_library_nda_acceptances'))return [{id:'fixture-acceptance'}];
  if(path.startsWith('/auth/v1/admin/users/'))return {id:admin.id,email:'admin@example.test',user_metadata:{full_name:'Alex'}};
  return [];
 };
 const data=(actor=admin)=>{const items=[...rows.values()].map(r=>({...r.payload,id:r.id,revision:r.revision}));return {actor,items,byId:new Map(items.map(r=>[r.id,r])),assigned:new Set(items.filter(r=>actor.role==='admin'||r.createdBy===actor.id||r.fields.socialPost?.ownerId===actor.id).map(r=>r.id)),people,projects:[],tasks:[],index:{records:[]}};};
 const fields={action:'social-save',requestId:randomUUID(),title:'Fixture post',caption:'A useful caption',format:'Post',channel0:'1',channel1:'1',date:'2026-12-10',time:'09:00',timeZone:'Europe/London',ownerId:owner.id};
 return {admin,owner,reviewer,outsider,people,rows,api,data,fields};
}
test('create and schedule across channels, protect ownership, validate DST and stale saves',async()=>{
 const f=fixture(),r=await changeSocial(f.fields,f.data(),f.api);assert.equal(r.status,'Draft');assert.equal(r.fields.socialPost.publishAt,'2026-12-10T09:00:00.000Z');assert.deepEqual(r.fields.socialPost.channels,['Instagram','Facebook']);assert.ok(!socialReady(r));assert.equal(socialRecord(f.data(f.owner),r.id).id,r.id);assert.throws(()=>socialRecord(f.data(f.outsider),r.id),/outside/);
 await assert.rejects(()=>changeSocial({...f.fields,id:r.id,revision:0},f.data(),f.api),/changed/);
 await assert.rejects(()=>changeSocial({...f.fields,requestId:randomUUID(),date:'2027-03-28',time:'01:30'},f.data(),f.api),/daylight/);
 const owned=await changeSocial({...f.fields,requestId:randomUUID(),ownerId:f.admin.id},f.data(f.owner),f.api);assert.equal(owned.fields.socialPost.ownerId,f.owner.id);
});
test('private uploads bind to post and uploader; approval sees saved revision and editing resets it',async()=>{
 const f=fixture(),r=await changeSocial(f.fields,f.data(),f.api),path=socialPrefix(r.id,f.owner.id)+randomUUID()+'.png',env={BLOB_READ_WRITE_TOKEN:'fixture'};
 const inspected=async()=>({pathname:path,contentType:'image/png',size:8,url:'https://fixture.private.blob.vercel-storage.com/asset'});
 let current=await socialAttach({pathname:path,name:'creative.png',revision:r.revision},new URLSearchParams({id:r.id}),f.data(f.owner),f.api,env,inspected);assert.equal(current.fields.socialPost.files.length,1);assert.ok(socialReady(current));
 const submitted=await changeSocial({action:'social-submit',id:r.id,revision:current.revision},f.data(f.owner),f.api);assert.equal(submitted.status,'In review');assert.equal(socialRecord(f.data(f.reviewer),r.id).id,r.id);
 await assert.rejects(()=>changeSocial({action:'social-decision',id:r.id,revision:submitted.revision,decision:'approve'},f.data(f.outsider),f.api),/outside|reviewer/);
 const approved=await changeSocial({action:'social-decision',id:r.id,revision:submitted.revision,decision:'approve'},f.data(f.reviewer),f.api);assert.equal(approved.status,'Approved');assert.equal(approved.approval.by,f.reviewer.id);assert.equal(socialRecord(f.data(f.reviewer),r.id).status,'Approved');assert.match(socialPage(new URLSearchParams({month:'2026-12',view:'list'}),f.data(f.reviewer),{}),/Fixture post/);
 const changed=await changeSocial({...f.fields,id:r.id,revision:approved.revision,caption:'Updated caption'},f.data(f.owner),f.api);assert.equal(changed.status,'Draft');assert.ok(!changed.approval);assert.equal(changed.reviewFeedback.length,1);
 await assert.rejects(()=>socialAttach({pathname:path.replace(f.owner.id,f.outsider.id),name:'bad.png',revision:changed.revision},new URLSearchParams({id:r.id}),f.data(f.owner),f.api,env,inspected),/supported/);
});
test('request changes requires feedback and an asset replacement invalidates approval',async()=>{
 const f=fixture();let r=await changeSocial({...f.fields,format:'Text'},f.data(),f.api);r=await changeSocial({action:'social-submit',id:r.id,revision:r.revision},f.data(),f.api);
 await assert.rejects(()=>changeSocial({action:'social-decision',id:r.id,revision:r.revision,decision:'changes'},f.data(f.reviewer),f.api),/Describe/);
 r=await changeSocial({action:'social-decision',id:r.id,revision:r.revision,decision:'changes',feedback:'Please shorten the caption.'},f.data(f.reviewer),f.api);assert.equal(r.status,'Changes requested');assert.match(socialPage(new URLSearchParams({id:r.id}),f.data(),{}),/Please shorten/);
});
test('upload token is scoped and private attachment can seek only through authorised routes',async()=>{
 const f=fixture(),r=await changeSocial(f.fields,f.data(),f.api),path=socialPrefix(r.id,f.owner.id)+randomUUID()+'.mp4',env={BLOB_READ_WRITE_TOKEN:'fixture'};let token;
 await socialUpload({body:{type:'blob.generate-client-token'}},new URLSearchParams({id:r.id}),f.data(f.owner),env,{generate:async config=>token=await config.onBeforeGenerateToken(path)});assert.deepEqual(token.allowedContentTypes,['video/mp4']);assert.equal(token.allowOverwrite,false);
 const current=await socialAttach({pathname:path,name:'clip.mp4',revision:r.revision},new URLSearchParams({id:r.id}),f.data(f.owner),f.api,env,async()=>({pathname:path,contentType:'video/mp4',size:8,url:'https://fixture.private.blob.vercel-storage.com/clip'}));
 const file=current.fields.socialPost.files[0],params=new URLSearchParams({id:r.id,file:file.id}),res=new PassThrough(),headers={};res.setHeader=(k,v)=>headers[k]=v;let bytes=0;res.on('data',b=>bytes+=b.length);
 await sendSocialFile({headers:{range:'bytes=2-4'}},res,params,f.data(f.owner),env,async(p,o)=>{assert.equal(o.headers.Range,'bytes=2-4');return {headers:new Headers({'content-range':'bytes 2-4/8'}),stream:new ReadableStream({start(c){c.enqueue(new Uint8Array([1,2,3]));c.close();}})};});assert.equal(res.statusCode,206);assert.equal(bytes,3);assert.equal(headers['Content-Range'],'bytes 2-4/8');
 await assert.rejects(()=>sendSocialFile({headers:{}},res,params,f.data(f.outsider),env,async()=>{throw Error('must not read');}),/outside/);
});

test('signed contributor session issues a real multipart video token through the workspace route',async()=>{
 const f=fixture(),r=await changeSocial({...f.fields,ownerId:f.admin.id},f.data(),f.api),key='x'.repeat(64);
 const person=f.people.find(p=>p.id===f.owner.id);person.code_hash='fixture-password-hash';person.access={library:true,work:true,edit:true,all_library:true,upload_social_assets:true};
 const sign=v=>createHmac('sha256',key).update('library-work:v1:'+v).digest('base64url'),claims=Buffer.from(JSON.stringify({role:'staff',id:person.id,generation:sign(person.code_hash),expires:Date.now()/1000+3600})).toString('base64url');
 const pathname=socialPrefix(r.id,person.id)+randomUUID()+'.mp4',body={action:'social-file-token',pathname,bytes:8*1024*1024,multipart:true};
 const request=async(input=body,origin='https://fixture.test',cookie='__Host-nufi-library-work='+claims+'.'+sign(claims))=>{const res={headers:{},setHeader(k,v){this.headers[k]=v;},end(b){this.body=b;}};await handleLibraryWork({method:'POST',body:input,headers:{origin,host:'fixture.test',cookie,accept:'application/json'}},res,{params:new URLSearchParams({work:'1',studio:'social',id:r.id}),env:{NUFI_LIBRARY_CATALOGUE_KEY:key,BLOB_READ_WRITE_TOKEN:'vercel_blob_rw_fixture_secret'},apiFactory:()=>f.api,load:async()=>assert.fail('Upload token must not rebuild the catalogue')});return res;};
 const result=await request();assert.equal(result.statusCode,200);assert.match(result.headers['Content-Type'],/application\/json/);
 const token=JSON.parse(result.body).clientToken;assert.match(token,/^vercel_blob_client_fixture_/);
 const payload=JSON.parse(Buffer.from(Buffer.from(token.split('_')[4],'base64').toString().split('.')[1],'base64').toString());
 assert.equal(payload.pathname,pathname);assert.equal(payload.maximumSizeInBytes,body.bytes);assert.equal(payload.allowOverwrite,false);assert.deepEqual(payload.allowedContentTypes,['video/mp4']);
 assert.equal((await request({...body,bytes:251*1024*1024})).statusCode,400);
 assert.equal((await request({...body,pathname:pathname.replace(person.id,f.outsider.id)})).statusCode,400);
 assert.equal((await request(body,'https://other.test')).statusCode,403);
 assert.equal((await request(body,'https://fixture.test','')).statusCode,401);
 person.access.upload_social_assets=false;assert.equal((await request()).statusCode,403);
 assert.equal(f.rows.get(r.id).revision,r.revision);assert.equal(f.rows.get(r.id).payload.fields.socialPost.files.length,0);
});
test('month/list views escape user text and permission routes allow reviewers without edit access',async()=>{
 const f=fixture(),r=await changeSocial({...f.fields,title:'<img onerror=bad>',format:'Text'},f.data(),f.api);let html=socialPage(new URLSearchParams({month:'2026-12'}),f.data(),{});assert.match(html,/social-calendar/);assert.match(html,/&lt;img onerror=bad&gt;/);assert.match(html,/Awaiting approval/);assert.match(socialPage(new URLSearchParams({month:'2026-12',view:'list'}),f.data(),{}),/social-list/);
 assert.doesNotThrow(()=>authorizeStudioRequest(f.reviewer,'social','POST',{action:'social-decision'}));assert.throws(()=>authorizeStudioRequest(f.reviewer,'social','POST',{action:'social-save'}),/access/);
});
test('authenticated Team request can create, reopen and submit; CSRF and guest access fail',async()=>{
 const f=fixture(),key='x'.repeat(64),env={NUFI_LIBRARY_CATALOGUE_KEY:key,SUPABASE_SERVICE_ROLE_KEY:'fixture',SUPABASE_URL:'https://fixture.test',SUPABASE_ANON_KEY:'fixture'},sign=v=>createHmac('sha256',key).update('library-work:v1:'+v).digest('base64url');const claims=Buffer.from(JSON.stringify({role:'admin',id:f.admin.id,expires:Date.now()/1000+3600})).toString('base64url'),cookie='__Host-nufi-library-work='+claims+'.'+sign(claims);
 const request=async(params,body,origin='https://fixture.test',auth=cookie)=>{const res={headers:{},setHeader(k,v){this.headers[k]=v;},end(b){this.body=b;}};await handleLibraryWork({method:body?'POST':'GET',body,headers:{cookie:auth,host:'fixture.test',origin,accept:'text/html'}},res,{params:new URLSearchParams({work:'1',studio:'social',...params}),env,apiFactory:()=>f.api,load:async()=>({records:[],files:{}})});return res;};
 assert.equal((await request({},null,'https://fixture.test','')).statusCode,401);const created=await request({new:'1'},{...f.fields,format:'Text'});assert.equal(created.statusCode,303);const id=new URL(created.headers.Location,'https://fixture.test').searchParams.get('id');assert.ok(id);let page=await request({id});assert.equal(page.statusCode,200);assert.match(page.headers['Content-Security-Policy'],/https:\/\/vercel.com\/api\/blob/);assert.match(page.body,/A useful caption/);let r=f.data().byId.get(id);assert.equal((await request({id},{action:'social-submit',id,revision:r.revision})).statusCode,303);page=await request({month:'2026-12'});assert.match(page.body,/Awaiting approval/);assert.equal((await request({id},{action:'social-save',id,revision:r.revision},'https://other.test')).statusCode,403);
});

test('named reviewers need existing permission and other reviewers cannot decide the post',async()=>{
 const f=fixture();let r=await changeSocial({...f.fields,format:'Text',reviewerId:f.reviewer.id},f.data(),f.api);assert.equal(r.fields.socialPost.reviewerId,f.reviewer.id);r=await changeSocial({action:'social-submit',id:r.id,revision:r.revision},f.data(),f.api);
 const otherReviewer={...f.outsider,access:{library:true,work:true,review_marketing:true}};await assert.rejects(()=>changeSocial({action:'social-decision',id:r.id,revision:r.revision,decision:'approve'},f.data(otherReviewer),f.api),/outside|reviewer/);
 r=await changeSocial({action:'social-decision',id:r.id,revision:r.revision,decision:'approve'},f.data(f.reviewer),f.api);const path=socialPrefix(r.id,f.owner.id)+randomUUID()+'.png';const edited=await socialAttach({pathname:path,name:'replacement.png',revision:r.revision},new URLSearchParams({id:r.id}),f.data(f.owner),f.api,{BLOB_READ_WRITE_TOKEN:'fixture'},async()=>({pathname:path,contentType:'image/png',size:5,url:'https://fixture.private.blob.vercel-storage.com/file'}));assert.equal(edited.status,'Draft');assert.ok(!edited.approval);
 await assert.rejects(()=>changeSocial({...f.fields,requestId:randomUUID(),reviewerId:f.owner.id},f.data(),f.api),/review permission/);
});

test('campaign fields and hashtags round-trip without rewriting the caption or losing import provenance',async()=>{
 const f=fixture(),fields={...f.fields,hashtags:'#nutrition #weeklyplan',hook:'A useful hook',creativeBrief:'Film a kitchen demo.',notes:'Internal review note',callToAction:'Save this post',pillar:'Education',funnel:'Awareness',primaryKeyword:'balanced plate',secondaryKeywords:'meal plan; eating well',formatDetail:'Carousel on Instagram; video on TikTok',aeo:'1'};let r=await changeSocial(fields,f.data(),f.api);assert.equal(r.fields.body,fields.caption);assert.equal(r.fields.socialPost.hashtags,fields.hashtags);assert.equal(r.fields.socialPost.creativeBrief,fields.creativeBrief);assert.equal(r.fields.socialPost.aeo,true);
 let html=socialPage(new URLSearchParams({id:r.id}),f.data(),{});for(const text of ['#nutrition #weeklyplan','A useful hook','Film a kitchen demo.','Internal review note','Save this post'])assert.ok(html.includes(text));
 html=socialPage(new URLSearchParams({id:r.id,edit:'1'}),f.data(),{});for(const name of ['hashtags','creativeBrief','notes','callToAction','hook','pillar','funnel','primaryKeyword','secondaryKeywords','formatDetail'])assert.ok(html.includes('name="'+name+'"'));
 const saved=f.rows.get(r.id);saved.payload.fields.importSource={sheet:'Fixture',row:2};r=await changeSocial({...fields,id:r.id,revision:r.revision,caption:'Updated draft caption'},f.data(),f.api);assert.deepEqual(r.fields.importSource,{sheet:'Fixture',row:2});assert.equal(r.fields.socialPost.hashtags,fields.hashtags);assert.equal(r.status,'Draft');
});

test('asset library only shows readable posts and links uploads to the existing post',async()=>{
 const f=fixture(),r=await changeSocial({...f.fields,title:'<Private creative>'},f.data(),f.api);
 let html=socialPage(new URLSearchParams({view:'assets'}),f.data(),{});
 assert.match(html,/Social media assets/);assert.match(html,/&lt;Private creative&gt;/);assert.match(html,/No assets uploaded yet/);assert.match(html,/#social-assets/);
 html=socialPage(new URLSearchParams({view:'assets'}),f.data(f.outsider),{});assert.doesNotMatch(html,/Private creative/);
 const stored=f.rows.get(r.id);stored.payload.fields.socialPost.files=[{id:randomUUID(),type:'image/png',name:'preview.png',bytes:1024}];
 html=socialPage(new URLSearchParams({view:'assets'}),f.data(),{});assert.match(html,/preview.png/);assert.match(html,/1 assets/);assert.match(html,/Draft/);
 assert.doesNotMatch(socialPage(new URLSearchParams({view:'assets',status:'Approved'}),f.data(),{}),/preview.png/);
});

test('social views survive the hosting library view parameter and newsletters reuse existing records',async()=>{
 const f=fixture();await changeSocial(f.fields,f.data(),f.api);
 const html=socialPage(new URLSearchParams({view:'library',socialView:'assets'}),f.data(),{});
 assert.match(html,/<h1>Social media assets<\/h1>/);assert.match(html,/name="socialView" value="assets"/);assert.match(html,/socialContent=newsletters/);
 const list=socialPage(new URLSearchParams({view:'library',socialView:'list',month:'2026-12'}),f.data(),{});assert.doesNotMatch(list,/class="social-calendar-scroll"/);
 const data=f.data();data.items.push({id:'fixture-newsletter',kind:'newsletter',title:'Existing newsletter',status:'Draft',createdBy:f.admin.id,fields:{}});
 assert.match(socialPage(new URLSearchParams({view:'library',socialView:'assets',socialContent:'newsletters'}),data,{}),/Existing newsletter/);
});

test('shared schedule includes newsletter plans, unscheduled drafts and filters without changing saved content',async()=>{
 const f=fixture();await changeSocial(f.fields,f.data(),f.api);const data=f.data();
 const newsletter={id:'newsletter-calendar',kind:'newsletter',title:'Weekly newsletter',status:'Approved',revision:3,approval:{revision:3},createdBy:f.admin.id,fields:{},ghlDraftPlan:{state:'scheduled',scheduledAt:'2026-12-10T10:00:00Z',revision:3}};
 data.items.push(newsletter,{...newsletter,id:'unscheduled-newsletter',title:'Unscheduled newsletter',ghlDraftPlan:null});
 const before=JSON.stringify(data.items);let html=socialPage(new URLSearchParams({month:'2026-12',view:'library'}),data,{});
 assert.match(html,/social-newsletter-card/);assert.match(html,/GHL draft/);assert.match(html,/Weekly newsletter/);assert.match(html,/Unscheduled newsletter/);assert.match(html,/10:00/);assert.equal(JSON.stringify(data.items),before);
 html=socialPage(new URLSearchParams({month:'2026-12',channel:'Newsletter'}),data,{});assert.match(html,/Weekly newsletter/);assert.doesNotMatch(html,/Fixture post/);
 html=socialPage(new URLSearchParams({month:'2026-11'}),data,{});assert.doesNotMatch(html,/Weekly newsletter/);
 newsletter.ghlDraftPlan.revision=2;html=socialPage(new URLSearchParams({month:'2026-12'}),data,{});assert.doesNotMatch(html,/Newsletter · GHL draft/);
 const outsider={...data,actor:f.outsider,assigned:new Set()};assert.doesNotMatch(socialPage(new URLSearchParams({month:'2026-12'}),outsider,{}),/Weekly newsletter/);
});

test('newsletter calendar editing preserves the newsletter approval and GHL plan and protects concurrent saves',async()=>{
 const f=fixture(),id='newsletter-edit-fixture',record={id,kind:'newsletter',title:'Newsletter',status:'Approved',revision:4,approval:{revision:4},createdBy:f.admin.id,fields:{},ghlDraftPlan:{state:'scheduled',revision:4,scheduledAt:'2026-12-10T10:00:00Z'}};
 f.rows.set(id,{id,revision:4,payload:structuredClone(record)});const before=JSON.stringify(f.rows.get(id));const form={action:'newsletter-calendar-save',newsletterId:id,sourceRevision:4,revision:0,date:'2026-12-11',time:'09:30'};
 const saved=await changeSocial(form,f.data(),f.api);assert.equal(saved.fields.publishAt,'2026-12-11T09:30:00.000Z');assert.equal(JSON.stringify(f.rows.get(id)),before);
 assert.match(socialPage(new URLSearchParams({month:'2026-12'}),f.data(),{}),/09:30/);
 await assert.rejects(()=>changeSocial(form,f.data(),f.api),/schedule changed/);
 await assert.rejects(()=>changeSocial({...form,revision:saved.revision},f.data(f.outsider),f.api),/Editing access/);
 await assert.rejects(()=>changeSocial({...form,revision:saved.revision,date:'2027-03-28',time:'01:30'},f.data(),f.api),/daylight-saving/);
 await assert.rejects(()=>changeSocial({...form,revision:saved.revision,sourceRevision:3},f.data(),f.api),/newsletter changed/);
});
