import {randomUUID,createHash} from 'node:crypto';
import {put} from '@vercel/blob';
import {HttpError} from './platform.mjs';
import {creativeAccess,generationPrefix,generateCreativePlan,planPost,nativeVideoUnavailable} from './social-creative.mjs';
import {socialPrefix} from './social-files.mjs';
import {brandInstructions} from './studio-brand.mjs';
const service={service:true},active=new Set(['queued','running','waiting','materialize']);
const endpoint=id=>'/rest/v1/nufi_studio_items?select=id,payload,revision&id=eq.'+encodeURIComponent(id);
const record=row=>row&&({...row.payload,id:row.id,revision:row.revision});
const strip=r=>{const next=structuredClone(r);delete next.revision;delete next.updatedAt;return next;};
async function save(api,r,expected=r.revision||0){const document=strip(r);const rows=await api('/rest/v1/rpc/nufi_studio_save',{...service,method:'POST',payload:{item:r.id,expected,document,editor_name:'system:social-studio'}});if(!rows?.length)throw new HttpError(409,'This generation changed in another process.');return {...document,revision:rows[0].revision};}
async function load(api,id){return record((await api(endpoint(id),service))[0]);}
async function actorFor(api,env,id){
 const [member]=await api('/rest/v1/nufi_members?user_id=eq.'+encodeURIComponent(id)+'&select=role,status',service);
 if(member?.status==='suspended')throw new HttpError(403,'The requesting account no longer has access.');
 if(member?.role==='admin'&&member.status==='active')return {id,role:'admin'};
 const [staff]=await api('/rest/v1/nufi_library_staff?id=eq.'+encodeURIComponent(id)+'&select=id,code_hash,access',service);if(!staff?.code_hash)throw new HttpError(403,'The requesting team member no longer has access.');
 const actor={id,role:staff.access?.administrator===true?'admin':'staff',access:staff.access};creativeAccess(actor,true);return actor;
}
export async function generateSocialImage({job,post,env,fetcher=fetch}){
 const f=job.fields,index=f.completedCount||0,slide=post.fields.socialPost.slideText?.[index];
 const prompt=brandInstructions()+'\nCreate one social media visual. No fabricated health claims, numbers, product packaging or logos. Follow this visual brief:\n'+f.prompt+(f.count>1?'\nCoordinated carousel slide '+(index+1)+' of '+f.count+'. Keep the style consistent.':'')+(slide?'\nSlide copy: '+slide:'');
 const res=await fetcher('https://api.openai.com/v1/images/generations',{method:'POST',headers:{Authorization:'Bearer '+env.OPENAI_API_KEY,'Content-Type':'application/json'},body:JSON.stringify({model:env.OPENAI_SOCIAL_IMAGE_MODEL||'gpt-image-2.6-flare',prompt,n:1,size:f.aspect==='1:1'?'1024x1024':f.aspect==='16:9'?'1536x864':'864x1536',quality:'medium',output_format:'png'}),signal:AbortSignal.timeout(240000)});
 if(!res.ok)throw new HttpError(503,'Image generation was not confirmed. Check AI model access and credit before starting a new request.');const result=await res.json();const b64=result.data?.[0]?.b64_json;if(typeof b64!=='string'||b64.length>45*1024*1024)throw new HttpError(503,'The image service did not return a supported image.');const bytes=Buffer.from(b64,'base64');if(bytes.length<8||bytes.subarray(0,8).toString('hex')!=='89504e470d0a1a0a')throw new HttpError(503,'The image service returned an invalid PNG.');return bytes;
}
const fileId=(job,index)=>{const h=createHash('sha256').update(job.id+':'+index).digest('hex');return h.slice(0,8)+'-'+h.slice(8,12)+'-4'+h.slice(13,16)+'-a'+h.slice(17,20)+'-'+h.slice(20,32);};
export async function runCreativeJob({job,api,env,fetcher=fetch,store=put,planGenerator=generateCreativePlan,imageGenerator=generateSocialImage,now=Date.now()}){
 if(!active.has(job.fields.state))return {id:job.id,state:job.fields.state};
 if(Date.parse(job.fields.leaseUntil||'')>now)return {id:job.id,state:'busy'};
 // Never repeat an uncertain paid start. Saved plans and provider operations can resume safely.
 if(job.fields.state==='running'&&!job.fields.operation&&!job.fields.plan&&!job.fields.pendingFile){job.fields={...job.fields,state:'unknown',detail:'The service did not confirm this generation. Check AI usage before starting a new request.',leaseUntil:null};job=await save(api,job);return {id:job.id,state:'unknown'};}
 job=await save(api,{...job,fields:{...job.fields,state:'running',leaseUntil:new Date(now+6*60000).toISOString(),startedAt:job.fields.startedAt||new Date(now).toISOString()}});
 const persist=async fields=>{job=await save(api,{...job,fields:{...job.fields,...fields}});};
 let paid=false;
 try{
  const f=job.fields,actor=await actorFor(api,env,f.ownerId),source=await load(api,f.sourceId);if(!source)throw new HttpError(404,'The source draft is unavailable.');
  if(source.fields?.ownerId!==actor.id&&source.fields?.socialPost?.ownerId!==actor.id&&actor.role!=='admin')throw new HttpError(403,'The source owner changed. Start a new request from the current draft.');
  if(f.kind==='video')throw new HttpError(400,nativeVideoUnavailable);
  if(f.kind==='plan'){
   if(!job.fields.plan){
    const reference=f.reference||null;
    if(f.brief.sourceId&&!reference)throw new HttpError(409,'The source material changed. Reopen the brief.');
    // Reference content is a snapshot authorised when the user queued this job.
    // The requesting account and AI permission are rechecked before paid work.
    const standards=await load(api,'studio:standards');paid=true;const plan=await planGenerator({...source,fields:{...source.fields,brief:f.brief}},reference,standards?.fields?.guidance,env,fetcher);await persist({plan,state:'materialize'});
   }
   const ids=[];for(let i=0;i<job.fields.plan.length;i++){
    const post=planPost({...source,fields:{...source.fields,brief:f.brief}},job.fields.plan[i],i,job.id),existing=await load(api,post.id);
    if(!existing)await save(api,post,0);ids.push(post.id);
   }
   const latest=await load(api,source.id);if(latest)await save(api,{...latest,fields:{...latest.fields,postIds:[...new Set([...(latest.fields.postIds||[]),...ids])],state:'draft'}});
   await persist({postIds:ids,state:'completed',completedAt:new Date().toISOString(),leaseUntil:null});
  }else{
   const alreadyAttached=job.fields.pendingFile&&source.fields?.socialPost?.files?.some(x=>x.id===job.fields.pendingFile.id);
   if(!source.fields?.socialPost?.enabled||!alreadyAttached&&(source.revision!==job.fields.sourceRevision||source.status!=='Draft'))throw new HttpError(409,'The post changed during generation. Reopen it before requesting new media.');
   if(!job.fields.pendingFile){
    paid=true;const bytes=await imageGenerator({job,post:source,env,fetcher});
    const index=job.fields.completedCount||0,id=fileId(job,index),type='image/png',ext='png',pathname=socialPrefix(source.id,f.ownerId)+id+'.'+ext;
    await store(pathname,bytes,{access:'private',token:env.BLOB_READ_WRITE_TOKEN,contentType:type,addRandomSuffix:false,allowOverwrite:true});
    await persist({pendingFile:{id,type,pathname,bytes:bytes.length,name:'AI image '+(index+1)+'.'+ext,by:f.ownerId,at:new Date().toISOString(),aiGenerated:true,generationId:job.id},state:'materialize'});
   }
   const latest=await load(api,source.id),file=job.fields.pendingFile,files=latest?.fields?.socialPost?.files||[];
   if(!files.some(x=>x.id===file.id)){
    if(latest?.revision!==job.fields.sourceRevision||latest.status!=='Draft'||files.length>=10)throw new HttpError(409,'The draft changed. The generated asset was retained in this generation for recovery.');
    const next=strip(latest);delete next.approval;next.status='Draft';next.fields.socialPost={...next.fields.socialPost,files:[...files,file],editedBy:f.ownerId,editedAt:new Date().toISOString()};const attached=await save(api,next,latest.revision);job.fields.sourceRevision=attached.revision;
   }else job.fields.sourceRevision=latest.revision;
   const completedCount=(job.fields.completedCount||0)+1;await persist({sourceRevision:job.fields.sourceRevision,files:[...(job.fields.files||[]),file],pendingFile:null,completedCount,state:completedCount>=f.count?'completed':'queued',leaseUntil:null,completedAt:completedCount>=f.count?new Date().toISOString():null});
  }
 }catch(e){
  if(e.status===409&&e.message==='This generation changed in another process.')return {id:job.id,state:'busy'};
  const serviceStatus=Number(e.statusCode||e.status)||null,knownRejection=[400,401,402,403,404,422,429].includes(serviceStatus);
  const detail=e instanceof HttpError?e.message:serviceStatus===429?'The OpenAI service is busy or its rate limit was reached. Wait before requesting another generation.':'OpenAI could not confirm this request. Check your configured OpenAI account and available credit before starting a new generation.';
  await persist({state:paid&&!knownRejection&&!job.fields.plan&&!job.fields.pendingFile&&!job.fields.operation?'unknown':'failed',detail,serviceStatus,leaseUntil:null});
 }
 return {id:job.id,state:job.fields.state};
}
export async function runSocialStudioJobs({api,env,...deps}){
 const rows=await api('/rest/v1/nufi_studio_items?select=id,payload,revision&id=like.'+generationPrefix+'*&payload->fields->>state=in.(queued,running,waiting,materialize)&order=updated_at.asc&limit=1',service),results=[];
 for(const row of rows.filter(r=>r.payload?.fields?.socialGeneration===true).slice(0,1))results.push(await runCreativeJob({job:record(row),api,env,...deps}));return {results};
}
