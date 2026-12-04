import {briefsPage} from './daily-briefs.mjs';
import {socialCreativeRequest} from './social-creative-ui.mjs';
import {connectSocial} from './social-delivery.mjs';
import {teamsMeetingAction} from './teams-meeting-ui.mjs';
import {isSocialUpload,socialUploadFailure} from './social-upload-errors.mjs';
import {videoFeedbackRequest} from './video-feedback.mjs';
import {socialPage,socialRequest} from './social-schedule.mjs';
import {exerciseVideosPage,exerciseVideosCsv} from './exercise-videos.mjs';
import {financeRequest,financePage,financeAuthorized} from './private-finance.mjs';
import {offeringReviewPage,offeringReviewAction,approvedOffering,offeringPanel} from './offering-review.mjs';
import {projectTemplatesPage,saveProjectTemplate} from './studio-project-templates.mjs';
import {handleTeamMessages} from './team-messages.mjs';
import {recipeStagingPage,bulkRecipeReview,saveRecipePhotoReview,sendRecipeStagingImage} from './recipe-staging.mjs';
import {collectionPage,linkCollection,applyCollectionPlacement} from './studio-collections.mjs';
import {productionVideoSource} from './production-video.mjs';
import {requestBackgroundRestart} from './background-jobs.mjs';
import {peopleTaskModal,peopleTaskAction,linkedPeopleTasks} from './people-tasks.mjs';
import {taskUploadToken,attachTaskFile,sendTaskFile,uploadSmallTaskFile,taskTransportData,sendUploadedAsset} from './task-files.mjs';
import {taskPage,changeTaskPage} from './task-messages.mjs';
import {notifyProjectTasks,notifyAssignment} from './task-notifications.mjs';
import {suppliersPage,supplierPage,saveSupplier} from './studio-suppliers.mjs';
import {productCostsPage,productFiguresPage,changeProductCosts} from './studio-product-costs.mjs';
import {loadPlanner} from './studio-planner-context.mjs';
import {courseEditorRecord} from './studio-courses.mjs';
import {editorForm,referenceData} from './studio-editor.mjs';
import {canEditContent,canReadContent} from './library-permissions.mjs';
import {loadNewsletterDraftLinks} from './newsletter-draft-links.mjs';
import {saveNewsletterConnection} from './newsletter-sync.mjs';
import {productsPage,productPage,creativesPage,productAssetPage,changeProducts,productErrorForm,isProductAsset} from './studio-products.mjs';
import {productUploadToken,attachProductFile,sendProductFile} from './studio-product-files.mjs';
import {sendNewsletter,isNewsletterContent} from './studio-newsletters.mjs';
import {changeSoftwareRelease,softwareReleaseErrorForm} from './software-releases.mjs';
import {projectCreatePage} from './studio-project-create.mjs';
import {generateIdeaSummary} from './studio-idea-ai.mjs';
import {hqRequest} from './studio-hq.mjs';
import { shinyThingsPage, changeShinyThing, ideaProjectPage } from './studio-shiny-things.mjs';
import {loadProjectProductionDates} from './studio-project-progress.mjs';
import {isProductionTracker} from './studio-production-tracker.mjs';
import {workerIdeaSummaries} from './studio-ideas.mjs';
import {workerChatPage,changeHq} from './studio-hq.mjs';
import { assetsPage, brandMediaPage, workspaceArchive, softwareReleases, saveSoftwareRelease } from './team-workspace.mjs';

import { teamWorkPage } from './studio-team-work.mjs';
import { reviewHistoryPage } from './studio-review-history.mjs';
import {publicationPanel,publishStudio,publicationDestination} from './studio-publishing.mjs';
import {reviewPreview,reviewDecision,reviewWindowDocument} from './studio-review.mjs';
import {sendWorkerImage} from './worker-images.mjs';
import {readerDocument} from './article-reader.mjs';
import {articleImage} from './studio-articles.mjs';
import { authorizeStudioRequest, canAccess } from './library-permissions.mjs';
import { saveInlineWorkout } from './studio-workout-inline.mjs';
import { brandPage, sendBrandFile, sendBrandPack } from './studio-brand.mjs';
import { connectionsPage, changeNotifications, workflowNotifications, notifyWorkflow, notifyBookReview } from './studio-notifications.mjs';
import { workoutSession } from './studio-workouts.mjs';
import { workoutDaysEditor } from './studio-workout-days.mjs';
import { builderPage, workerPreview, saveWorkerRequest, workerRequestsPage } from './studio-workers.mjs';
import { randomUUID } from 'node:crypto';
import { sendBookFile, submitBookReview } from './studio-books.mjs';
import { saveArticleImage, sendArticleImage } from './studio-article-images.mjs';
import { HttpError } from './platform.mjs';
import { displayEntry } from './library-display.mjs';
import { studioData, readable, editable, projectFor, saveRecord, mergeStudioRecord } from './studio-store.mjs';
import { templates, blankFields, issues, descendants, cleanText } from './studio-model.mjs';
import { home, library, createPage, projectList, projectPage, itemPage, newItem, reviewPage, calendar, journey, releasePage } from './studio-pages.mjs';
import { archivePage, importPage, extractDrafts, importPreview } from './studio-import.mjs';
import { changeStudio, projectDraft, createItem } from './studio-actions.mjs';
import { mealPlanOptions, generateMealPlan } from './studio-mealplans.mjs';
import { mealPlanForm } from './studio-mealplan-ui.mjs';
import { generateMealPhoto, sendMealPhoto } from './studio-mealplan-images.mjs';
import { generateDraft, generateProjectOutline } from './studio-ai.mjs';
import { esc, url, heading, button, hidden, input, textarea, select, form, list, studioFrame } from './studio-ui.mjs';

function write(res,status,body,section,actor,meta){
  res.statusCode=status;res.setHeader('Content-Type','text/html; charset=utf-8');res.end(studioFrame(body,section,actor,meta||{}));
}
function planPreview(f,data){
  const {project}=projectDraft(f,data);
  return heading('Your plan',project.name+' · '+project.weeks+' weeks')+
    '<p>'+esc(project.brief)+'</p>'+form('project-create',Object.entries(f).filter(([k])=>k!=='action').map(([k,v])=>hidden(k,v)).join('')+
      '<div class="panel"><p>Creator: '+esc(data.people.find(p=>p.id===project.creator_id)?.name||'Assigned creator')+' · '+project.entries.length+' tasks</p><details><summary>See the steps</summary>'+list(project.entries,e=>'<div><strong>'+esc(e.title)+'</strong><small>'+(e.week?'Week '+e.week:'Preparation')+' · '+esc(e.notes)+'</small></div>')+'</details></div>',
      {section:'create'},'Start this work');
}
async function history(params,data,api){
  const r=editable(data,params.get('id'));
  const versions=await api('/rest/v1/nufi_studio_versions?item_id=eq.'+encodeURIComponent(r.id)+'&select=revision,payload,created_at&order=revision.desc&limit=50',{service:true});
  for(const version of versions)version.payload=mergeStudioRecord(data.index.records.find(x=>x.id===r.id),version.payload);
  return heading('Version history',r.title,button('Back to content',url('item',{id:r.id})))+
    list(versions,v=>'<div><strong>Version '+v.revision+'</strong><small>'+esc(v.created_at.slice(0,16).replace('T',' '))+' · '+esc(v.payload.status)+'</small><details><summary>Read this version</summary><pre class="source-text">'+esc(JSON.stringify(v.payload.fields,null,2))+'</pre></details></div>','The original imported version is available. Saving changes will begin the version history.');
}
function exportPackage(params,data,res){
  const p=projectFor(data,params.get('project')),approved=params.get('mode')==='approved';
  if(approved&&data.actor.role!=='admin')throw new HttpError(403,'Administrator access is required to release content.');
  const ids=descendants([p.studio.rootId,...p.entries.map(e=>e.record)].filter(Boolean),data.items);
  const records=data.items.filter(r=>ids.has(r.id));
  if(!records.length)throw new HttpError(400,'Attach content before exporting this project.');
  if(approved&&(p.entries.some(e=>e.status!=='Done')||records.some(r=>r.status!=='Approved'||issues(r,data.items).length)))throw new HttpError(400,'Finish the production tasks and approve the linked content before exporting a release.');
  const payload={format:'nutrition.fitness.content-package',version:1,mode:approved?'approved':'review',createdAt:new Date().toISOString(),
    project:{id:p.id,name:p.name,weeks:p.weeks,journey:p.entries.map(e=>({week:e.week,title:e.title,contentId:e.record,status:e.status}))},
    content:records.map(r=>({id:r.id,kind:r.kind,title:r.title,version:r.revision||1,status:r.status,parent:r.parent,fields:Object.fromEntries(Object.entries(r.fields).filter(([key])=>key!=='sourceText'))}))};
  res.setHeader('Content-Type','application/json; charset=utf-8');
  res.setHeader('Content-Disposition','attachment; filename="nutrition-fitness-'+(approved?'release':'review')+'.json"');
  res.statusCode=200;res.end(JSON.stringify(payload,null,2));
}
export async function handleStudio(req,res,{params,actor,api,load,env,fetcher=fetch,imageStore,taskFileStore,readImageFile}){
  const section=params.get('studio')||'home';
  const live=params.get('live')==='1';params.delete('live');
  let data,meta;
  const f=typeof req.body==='string'?Object.fromEntries(new URLSearchParams(req.body)):req.body||{};
  try{
    if(section==='briefs'){
      if(!['GET','POST'].includes(req.method))throw new HttpError(405,'Use the morning briefs screen.');
      res.setHeader('Cache-Control','private, no-store');
      if(Buffer.byteLength(JSON.stringify(f))>10000)throw new HttpError(413,'Keep the news brief.');
      return write(res,200,await briefsPage(params,actor,api,env,f,req.method),section,actor,{});
    }
    if(section==='finance'){
      financeAuthorized(actor,params);
      if(await financeRequest(req,res,{actor,api,params,fetcher}))return;
      return write(res,200,financePage(),'finance',actor,{});
    }
    authorizeStudioRequest(actor,section,req.method,f,params);
    if(actor.role!=='admin'&&(section==='product-figures'||section==='product'&&params.get('tab')==='costs'))throw new HttpError(403,'An administrator can manage supplier costs.');
    if(Buffer.byteLength(JSON.stringify(f))>((section==='task'&&f.action==='task-file-upload'||section==='messages'&&f.action==='message-file-upload'||section==='social'&&f.action==='social-file-upload')?2900000:1200000))throw new HttpError(413,'Import a smaller section of this document.');
    if(section==='messages')return await handleTeamMessages(req,res,{params,actor,api,env,fetcher,fileStore:taskFileStore});
    if(req.method==='POST'&&f.action==='idea-generate-summary'){
      if(section!=='shiny-things')throw new HttpError(403,'Open Shiny Things to generate an idea explanation.');
      const summary=await generateIdeaSummary({actor,title:f.title,summary:f.summary,env,fetcher});
      res.statusCode=200;res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('Cache-Control','private, no-store');return res.end(JSON.stringify({summary}));
    }
    if(section==='brand-file')return await sendBrandFile(req,res,params,actor);
    if(section==='brand-pack')return await sendBrandPack(req,res);
    if(section==='product-image'&&req.method!=='GET')throw new HttpError(405,'Use GET to open a product image.');
    // Image grids must not rebuild the full workspace for every picture.
    // Broad read/review grants can be checked against one saved record;
    // assigned-only readers continue through the existing assignment loader.
    if(req.method==='GET'&&['product-image','article-image','book-file','mealplan-image'].includes(section)){
      const id=params.get('id')||'';
      if(!id||id.length>240)throw new HttpError(404,'Product image unavailable.');
      const rows=await api('/rest/v1/nufi_studio_items?id=eq.'+encodeURIComponent(id)+'&select=id,payload,revision&limit=1',{service:true});
      const row=rows[0],r=row&&{...row.payload,id:row.id,revision:row.revision};
      const scoped={actor,assigned:new Set(),byId:new Map(r?[[r.id,r]]:[])};
      if(actor.role==='admin'||r&&canReadContent(scoped,r)){
        if(section==='book-file')return await sendBookFile(req,res,params,scoped,readImageFile);
        if(section==='mealplan-image')return await sendMealPhoto(req,res,params,scoped,readImageFile);
        if(section==='article-image'){
          if(r?.workerImage&&!r.articleImage)return await sendWorkerImage(res,r,env,fetcher);
          return await sendArticleImage(req,res,params,scoped,readImageFile);
        }
      }
      if(isProductAsset(r)&&r.workerImage&&canReadContent(scoped,r))return await sendWorkerImage(res,r,env,fetcher);
      if(section==='product-image'&&(!isProductAsset(r)||!r.workerImage))throw new HttpError(404,'Product image unavailable.');
    }
    if(section==='media'){
      if(req.method!=='GET')throw new HttpError(405,'Use GET to open a preview.');
      const id=params.get('preview')||'';
      const file=/^(?:[a-f0-9]{32}|brand-font)$/.test(id)&&await displayEntry(env,id);
      if(!file?.data||!['image/webp','image/png','image/jpeg','font/woff2'].includes(file.type))throw new HttpError(404,'Preview unavailable.');
      res.setHeader('Content-Type',file.type);res.statusCode=200;return res.end(Buffer.from(file.data,'base64'));
    }
    if(section==='task'&&req.method==='POST'&&(f.type==='blob.generate-client-token'||f.action==='task-file-upload')){
      try{const scoped=await taskTransportData(params,actor,api);const result=f.action==='task-file-upload'?await uploadSmallTaskFile(params,f,scoped,api,env,taskFileStore?.put):await taskUploadToken({...req,body:f},params,scoped,api,env);res.statusCode=200;res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('Cache-Control','private, no-store');return res.end(JSON.stringify(result));}
      catch(e){res.statusCode=e instanceof HttpError?e.status:503;res.setHeader('Content-Type','application/json; charset=utf-8');return res.end(JSON.stringify({error:e instanceof HttpError?e.message:'The upload service did not respond. Please retry.'}));}
    }
    if(section==='recipe-staging-image'&&req.method==='GET'){
      const id=params.get('id')||'';if(!id||id.length>240)throw new HttpError(404,'This staged picture is unavailable.');
      const rows=await api('/rest/v1/nufi_studio_items?id=eq.'+encodeURIComponent(id)+'&select=id,payload,revision&limit=1',{service:true});
      const row=rows[0],r=row&&{...row.payload,id:row.id,revision:row.revision};
      const scoped={actor,assigned:new Set(),byId:new Map(r?[[r.id,r]]:[])};
      // Broad read grants can authorize this single record. Assigned-only access
      // retains the existing assignment/dependency checks below.
      if(actor.role==='admin'||r&&canReadContent(scoped,r))return await sendRecipeStagingImage(req,res,params,scoped);
    }
    if(section==='social'&&req.method==='POST'&&(f.type==='blob.generate-client-token'||['social-file-token','social-file-upload','social-file-save'].includes(f.action))){
      const [row]=await api('/rest/v1/nufi_studio_items?select=id,payload,revision&id=eq.'+encodeURIComponent(params.get('id')||''),{service:true});
      const r=row&&{...row.payload,id:row.id,revision:row.revision};
      if(actor.role==='admin'||r&&(canAccess(actor,'all_library')||r.fields?.socialPost?.ownerId===actor.id||r.createdBy===actor.id)){
        return await socialRequest({...req,body:f,headers:req.headers,method:req.method,url:req.url},res,{params,data:{actor,byId:new Map(r?[[r.id,r]]:[]),assigned:new Set()},api,env});
      }
    }
    const dataStarted=performance.now();
    [data,meta]=await Promise.all([studioData(api,actor,load),displayEntry(env,'shelves').catch(()=>({}))]);
    res.setHeader('Server-Timing','workspace;dur='+(performance.now()-dataStarted).toFixed(1));
    if(section==='social-studio'){const body=await socialCreativeRequest(req,res,{params,data,api,env});if(typeof body==='string')return write(res,200,body,section,actor,meta);return;}
    if(section==='video-feedback'){const body=await videoFeedbackRequest(req,res,{params,data,api,env,fetcher});if(typeof body==='string')return write(res,200,body,section,actor,meta);return;}
    if(section==='social'){res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; worker-src 'self' blob:; connect-src 'self' https://vercel.com/api/blob https://vercel.com/api/blob/ https://*.private.blob.vercel-storage.com; style-src 'self'; img-src 'self' data: blob:; media-src 'self'; font-src 'self' blob:; frame-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'");const body=await socialRequest(req,res,{params,data,api,env});if(typeof body==='string')return write(res,200,body,'social',actor,meta);return;}
    if(req.method==='POST'&&['people-task-create','people-task-edit','role-task-save','role-task-toggle'].includes(f.action)){
      const next=await peopleTaskAction(f,data,api);res.statusCode=303;res.setHeader('Location',url(next.section,next).replaceAll('&amp;','&'));return res.end();
    }
    if(req.method==='GET'&&section==='project')await loadPlanner(data,api);
    if(req.method==='GET'&&section==='item'){
      const r=data.byId.get(params.get('id'));
      if(r?.kind==='product'||isProductAsset(r)){
        readable(data,r.id);res.statusCode=303;res.setHeader('Location',url(r.kind==='product'?'product':'product-asset',{id:r.id,...(params.get('tab')==='edit'?{tab:'edit'}:{})}).replaceAll('&amp;','&'));return res.end();
      }
    }
    if(section==='exercise-videos'||section==='workout-videos'){
      if(req.method!=='GET')throw new HttpError(405,'Use GET to open exercise videos.');
      if(params.get('download')==='csv'){res.statusCode=200;res.setHeader('Content-Type','text/csv; charset=utf-8');res.setHeader('Content-Disposition','attachment; filename="nutrition-fitness-'+section+'.csv"');res.setHeader('Cache-Control','private, no-store');return res.end(exerciseVideosCsv(data,section,params));}
      return write(res,200,exerciseVideosPage(params,data,section),section,actor,meta);
    }
    if(section==='offering-review'){
      if(req.method==='POST'){const key=await offeringReviewAction(f,data,api);res.statusCode=303;res.setHeader('Location',url('offering-review',{offering:key}).replaceAll('&amp;','&'));return res.end();}
      if(params.get('download')==='1'){if(actor.role!=='admin')throw new HttpError(403,'Only the administrator can export a website offering.');const approved=approvedOffering(data,params.get('offering'));if(!approved)throw new HttpError(409,'Approve the current whole offering before exporting it.');res.statusCode=200;res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('Content-Disposition','attachment; filename="nutrition-fitness-approved-offering.json"');return res.end(JSON.stringify({format:'nutrition.fitness.offering-release',version:1,offering:{key:approved.manifest.key,title:approved.manifest.title,approval:approved.document.fields},content:approved.manifest.records.map(r=>({id:r.id,kind:r.kind,title:r.title,revision:r.revision||0,fields:r.fields,approvedForWebsite:true}))},null,2));}
      return write(res,200,offeringReviewPage(params,data),section,actor,meta);
    }
    if(section==='video-source')return await productionVideoSource(req,res,params,data,env);
    if(section==='recipe-staging-image')return await sendRecipeStagingImage(req,res,params,data);
    if(section==='product-file')return await sendProductFile(req,res,params,data,env);
    if(section==='product-image'){
      const r=readable(data,params.get('id'));
      if(!isProductAsset(r)||!r.workerImage)throw new HttpError(404,'Product image unavailable.');
      return await sendWorkerImage(res,r,env,fetcher);
    }
    if(req.method==='POST'&&(section==='product-upload'||f.action==='product-file-save')){
      const result=section==='product-upload'?await productUploadToken(req,params,data,env):await attachProductFile(params,f,data,api,env);
      res.statusCode=200;res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('Cache-Control','private, no-store');return res.end(JSON.stringify(result||{saved:true}));
    }
    // Old connector links used the embedded reader and missed the review controls.
    if(req.method==='GET'&&section==='item'&&canAccess(actor,'work')&&(!params.has('tab')||params.get('tab')==='preview')&&(data.byId.get(params.get('id'))?.kind==='article'||isNewsletterContent(data.byId.get(params.get('id')))||['lesson','course','marketing','programme','challenge','book'].includes(data.byId.get(params.get('id'))?.kind))){
      const r=readable(data,params.get('id'));
      res.statusCode=303;res.setHeader('Cache-Control','private, no-store');
      res.setHeader('Location',url('review-preview',{id:r.id}).replaceAll('&amp;','&'));return res.end();
    }
    meta={...(meta||{})};
    data.trackingMeta=meta;
    const deferred=['home','team-work'].includes(section)&&actor.role==='admin'&&Boolean(env.NUFI_HQ_SITE_TOKEN)&&req.method==='GET'&&!live;
    meta.workerDeferred=deferred;
    if(['home','team-work'].includes(section)&&actor.role==='admin'&&env.NUFI_HQ_SITE_TOKEN&&!deferred)await Promise.all([
      workerIdeaSummaries(env,fetcher).then(value=>{data.hqIdeas=value;}),
      hqRequest(env,{action:'worker-production-state',worker:'imogen'},fetcher).then(value=>{data.hqProduction=value.production;}).catch(()=>{data.hqProductionUnavailable=true;})
    ]);
    if(['home','team-work','library','review-preview'].includes(section))await loadNewsletterDraftLinks(data,api).catch(()=>{});
    data.aiReady=Boolean(env.OPENAI_API_KEY)&&canAccess(actor,'ai');
    if(section==='item'&&params.get('reviewEditor')==='1'&&req.method==='GET'){
      const r=readable(data,params.get('id'));
      if(!canEditContent(data,r.id))throw new HttpError(403,'Editing is not enabled for this content.');
      res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; worker-src 'self' blob:; connect-src 'self'; style-src 'self'; img-src 'self' data: blob:; font-src 'self' blob:; frame-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'self'");
      res.setHeader('X-Frame-Options','SAMEORIGIN');
      res.statusCode=200;res.setHeader('Content-Type','text/html; charset=utf-8');res.setHeader('Cache-Control','private, no-store');
      return res.end('<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Edit '+esc(r.title)+'</title><link rel="stylesheet" href="/studio.css"><link rel="stylesheet" href="/review-window.css"><script type="module" src="/studio.js"></script></head><body class="review-editor-page" data-review-editor>'+editorForm(r.kind==='course'?courseEditorRecord(r,data):r,data)+referenceData(data)+'</body></html>');
    }

    if(section==='task-asset-file')return await sendUploadedAsset(req,res,params,data,api,env);
    if(section==='task'){
      data.taskUploadsReady=Boolean(env.BLOB_READ_WRITE_TOKEN);
      if(req.method==='GET'&&params.has('file'))return await sendTaskFile(req,res,params,data,api,env);
      if(req.method==='POST'&&(f.type==='blob.generate-client-token'||f.action==='task-file-save')){
        try{const result=f.action==='task-file-save'?await attachTaskFile(params,f,data,api,env,taskFileStore?.head,taskFileStore?.get,fetcher):await taskUploadToken({...req,body:f},params,data,api,env);res.statusCode=200;res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('Cache-Control','private, no-store');return res.end(JSON.stringify(result||{saved:true}));}
        catch(e){res.statusCode=e instanceof HttpError?e.status:503;res.setHeader('Content-Type','application/json; charset=utf-8');return res.end(JSON.stringify({error:e instanceof HttpError?e.message:'The task attachment could not be saved.'}));}
      }
      let error='',status=200,retained={};
      if(req.method==='POST'){
        try{const pending=await changeTaskPage(params,f,data,api,env,fetcher);const values=Object.fromEntries([...params].filter(([key])=>['project','entry','task'].includes(key)));res.statusCode=303;res.setHeader('Location',url('task',{...values,...(pending?{notification:'pending'}:{})}).replaceAll('&amp;','&')+(f.action==='task-message'?'#task-messages':f.action==='task-note'?'#task-notes':'#task-update'));return res.end();}
        catch(e){if(!(e instanceof HttpError))throw e;status=e.status;error=e.message;retained=f;}
      }
      return write(res,status,await taskPage(params,data,api,retained,error),section,actor,meta);
    }
    if(section==='collection'){
      if(req.method==='POST'){const id=await linkCollection(f,data,api);res.statusCode=303;res.setHeader('Location',url('collection',{id}).replaceAll('&amp;','&'));return res.end();}
      return write(res,200,collectionPage(params,data),section,actor,meta);
    }
    data.livePublishingReady=env.NUFI_STUDIO_LIVE_READY==='true';
    data.publicationDestination=publicationDestination(env);
    if(section==='newsletter-preview'||section==='newsletter-html')return await sendNewsletter(req,res,readable(data,params.get('id')),section,env);
    if(section==='article-preview'||(section==='item'&&params.get('tab')==='knowledge-document')){
      if(req.method!=='GET')throw new HttpError(405,'Use GET to open an article preview.');
      const r=readable(data,params.get('id'));if(r?.kind!=='article')throw new HttpError(404,'Article unavailable.');
      res.setHeader('Content-Type','text/html; charset=utf-8');res.setHeader('Cache-Control','private, no-store');
      res.setHeader('Content-Security-Policy',"default-src 'none'; style-src 'self'; img-src 'self'; font-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'self'");
      res.statusCode=200;return res.end(readerDocument(r,articleImage(r)));
    }
    if(section==='book-file')return await sendBookFile(req,res,params,data);
    if(section==='review-preview'){
      let status=200,retained={};
      if(req.method==='POST'){
        try{
          if(!['book-review-submit','review-decision','review-retry','review-schedule','review-publish','review-keep-draft','review-assign'].includes(f.action))throw new HttpError(400,'Choose a review action.');
          const id=params.get('id');
          const previous=data.byId.get(id);
          const result=f.action==='book-review-submit'
            ?{id,reviewed:'submit',record:await submitBookReview(previous,f,data,api)}
            :await reviewDecision(params,f,data,api,env,fetcher);
          if(f.action==='review-assign')await notifyAssignment(f.taskId,'assigned',{api,actor,env,fetcher});
          if(result.record.kind==='ebook'&&result.record.revision!==previous.revision)
            await notifyBookReview(previous,result.record,result.reviewed,data,{api,actor,env,fetcher}).catch(()=>{});
          data.byId.set(result.id,result.record);data.items=data.items.map(r=>r.id===result.id?result.record:r);params.set('reviewed',result.reviewed);
        }catch(e){status=e instanceof HttpError?e.status:503;retained={...f,message:e instanceof HttpError?e.message:'Could not save your review. Your feedback is still here.'};}
      }else if(req.method!=='GET')throw new HttpError(405,'Use GET to open a preview.');
      const body=reviewPreview(params,data,retained);
      res.setHeader('Cache-Control','private, no-store');
      if(params.get('fragment')==='1'){res.statusCode=status;res.setHeader('Content-Type','text/html; charset=utf-8');return res.end(body);}
      res.statusCode=status;res.setHeader('Content-Type','text/html; charset=utf-8');return res.end(reviewWindowDocument(params,data,retained));
    }
    if(section==='article-image'){const r=data.byId.get(params.get('id'));if(r?.workerImage&&!r.articleImage)return await sendWorkerImage(res,r,env,fetcher);return await sendArticleImage(req,res,params,data);}
    if(section==='mealplan-image')return await sendMealPhoto(req,res,params,data);
    if(req.method==='POST'){
      if(f.action==='background-restart'){await requestBackgroundRestart(params,f,data,api);res.statusCode=303;res.setHeader('Location',url('project',{project:params.get('project')}).replaceAll('&amp;','&'));return res.end();}
      if(f.action==='recipe-bulk-review'){
        const result=await bulkRecipeReview(f,data,api);res.statusCode=303;
        res.setHeader('Location',url('library',{kind:'recipe',bucket:'staging',...Object.fromEntries([...params].filter(([k])=>['q','book','photo','match','page','view'].includes(k))),bulkSaved:result.saved,bulkFailed:result.failed,bulkOperation:f.operation}).replaceAll('&amp;','&')+(params.has('match')&&params.get('match')===''?'&match=':''));return res.end();
      }
      if(f.action==='recipe-photo-review'){await saveRecipePhotoReview(params,f,data,api);res.statusCode=303;res.setHeader('Location',url('library',{kind:'recipe',bucket:'staging',...Object.fromEntries([...params].filter(([k])=>['q','book','photo','match','page'].includes(k)))}).replaceAll('&amp;','&'));return res.end();}
      if(f.action==='supplier-save'){const next=await saveSupplier(f,data,api);res.statusCode=303;res.setHeader('Location',url('supplier',{id:next}).replaceAll('&amp;','&'));return res.end();}
      if(['product-cost-basic','product-quote-save','product-quote-archive','product-cost-scenario'].includes(f.action)){const next=await changeProductCosts(f,data,api);res.statusCode=303;res.setHeader('Location',url(next.section,next).replaceAll('&amp;','&'));return res.end();}
      if(f.action?.startsWith('product-')){
        const next=await changeProducts(params,f,data,api);res.statusCode=303;res.setHeader('Location',url(next.section,next).replaceAll('&amp;','&'));return res.end();
      }
      if(['teams-meetings-check','teams-meetings-test','teams-meetings-toggle','teams-meetings-recording-check','teams-meetings-recording-toggle'].includes(f.action)){await teamsMeetingAction(f,data,api,env,fetcher);res.statusCode=303;res.setHeader('Location',url('connections').replaceAll('&amp;','&')+'#teams-meetings');return res.end();}
      if(f.action==='ghl-social-connect'){await connectSocial(f,data,api,env);res.statusCode=303;res.setHeader('Location',url('connections').replaceAll('&amp;','&'));return res.end();}
      if(f.action?.startsWith('ghl-sync-')){await saveNewsletterConnection(f,data,api,env,fetcher);res.statusCode=303;res.setHeader('Location',url('connections').replaceAll('&amp;','&'));return res.end();}
      if(f.action==='project-template-save'){const next=await saveProjectTemplate(f,data,api);res.statusCode=303;res.setHeader('Location',url(next.section,next).replaceAll('&amp;','&'));return res.end();}
      if(f.action==='project-setup')return write(res,200,projectCreatePage(params,data,f),'project-create',actor,meta);
      if(f.action?.startsWith('idea-')){const next=await changeShinyThing(params,f,data,api,env,fetcher);if(next.project&&await notifyProjectTasks(params,{action:'project-create'},data,next,{api,actor,env,fetcher}))next.notification='pending';res.statusCode=303;res.setHeader('Location',url(next.section,next).replaceAll('&amp;','&'));return res.end();}
      if(['hq-message','hq-idea','hq-approve-plan'].includes(f.action)){const result=await changeHq(params,f,data,api,env,fetcher);res.statusCode=303;res.setHeader('Location',url(result.section,result).replaceAll('&amp;','&'));return res.end();}

      if(f.action==='software-manager-review'){await hqRequest(env,{action:'message',worker:'ellis',message:f.message,clientMessageId:f.requestId},fetcher);res.statusCode=303;res.setHeader('Location',url('worker-chat',{worker:'ellis'}).replaceAll('&amp;','&'));return res.end();}
      if(['software-release-save','software-backlog-save','software-release-decision'].includes(f.action)){const result=await changeSoftwareRelease(f,data,api);res.statusCode=303;res.setHeader('Location',url(result.section,result).replaceAll('&amp;','&'));return res.end();}
      if(f.action?.startsWith('notifications-')){
        const result=await changeNotifications(f,data,api,env,fetcher);
        res.statusCode=303;res.setHeader('Location',url('connections',result).replaceAll('&amp;','&'));return res.end();
      }
      if(f.action==='workout-inline-save'){
        const dayName=cleanText(f.dayName||'Workout',40);
        const record=await saveInlineWorkout(params,f,data,api);
        res.statusCode=200;res.setHeader('Content-Type','application/json; charset=utf-8');
        return res.end(JSON.stringify({record,preview:workoutSession(record,data,{dayName,inline:true})}));
      }
      if(f.action==='worker-step'||params.get('flowBack')==='1'&&['worker-preview','worker-save'].includes(f.action))return write(res,200,builderPage(params,data,meta,f),'builder',actor,meta);
      if(f.action==='worker-preview')return write(res,200,workerPreview(f,data,meta),'builder',actor,meta);
      if(f.action==='worker-save'){
        const id=await saveWorkerRequest(f,data,meta,api);
        res.statusCode=303;res.setHeader('Location',url('worker-requests',{id}).replaceAll('&amp;','&'));return res.end();
      }
      if(f.action==='mealplan-generate'){
        const current=params.get('id')?editable(data,params.get('id')):null;
        if(current&&(current.kind!=='mealplan'||current.revision!==Number(f.revision)))throw new HttpError(409,'Reopen the latest meal plan before generating it again.');
        if(!current&&actor.role!=='admin'){
          if(!f.project)throw new HttpError(403,'Choose an assigned project for this meal plan.');
          projectFor(data,f.project);
        }
        const id=current?.id||'studio:'+String(f.id||'').replace(/^studio:/,'');
        if(!current&&!/^studio:[0-9a-f-]{36}$/i.test(id))throw new HttpError(400,'Reopen the meal planner and try again.');
        if(!current&&data.byId.has(id)){
          res.statusCode=303;res.setHeader('Location',url('item',{id}).replaceAll('&amp;','&'));return res.end();
        }
        const result=await generateMealPlan({env,data,options:mealPlanOptions(f),fetcher});
        const draft={...current,id,kind:'mealplan',title:result.title,fields:result.fields,status:'Draft',parent:current?.parent||null,comments:[...(current?.comments||[]),{id:randomUUID(),body:result.notes||'Meal plan drafted from the recipe library for review.',author:'Drafting assistant',at:new Date().toISOString()}]};
        delete draft.approval;delete draft.revision;delete draft.updatedAt;
        applyCollectionPlacement(draft,f,data);
        if(current)await saveRecord(api,actor,draft,current.revision);
        else await createItem(draft,f.project,f.entry,data,api);
        res.statusCode=303;res.setHeader('Location',url('item',{id}).replaceAll('&amp;','&'));return res.end();
      }
      if(f.action==='mealplan-image-generate'){
        const r=editable(data,params.get('id'));
        if(r.kind!=='mealplan'||r.revision!==Number(f.revision))throw new HttpError(409,'Reopen the latest meal plan before generating an image.');
        const draft=structuredClone(r),recipe=draft.fields.generatedRecipes?.find(x=>x.id===f.recipe);
        if(!recipe||draft.fields.imagePreference!=='generated')throw new HttpError(400,'Enable generated images and choose a new recipe draft.');
        if(!recipe.fields.imageAsset){
          recipe.fields.imageAsset=await generateMealPhoto({env,recipe,fetcher,store:imageStore});
          recipe.fields.imageNote='AI-generated serving suggestion. Review against the recipe before publishing.';
          draft.status='Draft';delete draft.approval;delete draft.revision;delete draft.updatedAt;
          await saveRecord(api,actor,draft,r.revision);
        }
        res.statusCode=303;res.setHeader('Location',(url('item',{id:r.id})+'#'+recipe.id).replaceAll('&amp;','&'));return res.end();
      }
      if(f.action==='plan-preview'){
        projectDraft(f,data);
        if(f.assist==='yes'){
          const generated=await generateProjectOutline({env,brief:{name:f.name,template:f.template,weeks:Number(f.weeks),audience:f.audience,outcome:f.outcome,brief:f.brief},standards:data.byId.get('studio:standards')?.fields.guidance});
          f.outline=JSON.stringify(generated.fields.entries);
        }
        return write(res,200,planPreview(f,data),'create',actor,meta);
      }
      if(f.action==='import-preview'){
        const drafts=extractDrafts(f.sourceText,f.kind,f.sourceName,f.source);
        return write(res,200,importPreview(drafts,f,data),'import',actor,meta);
      }
      if(f.action==='standards-save'){
        if(actor.role!=='admin')throw new HttpError(403,'Administrator access is required.');
        await saveRecord(api,actor,{id:'studio:standards',kind:'settings',title:'Brand guide',status:'Draft',fields:{...data.byId.get('studio:standards')?.fields,guidance:cleanText(f.guidance,12000)}},Number(f.revision));
        res.statusCode=303;res.setHeader('Location',url('standards').replaceAll('&amp;','&'));return res.end();
      }
      if(f.action==='ai-draft'){
        const r=editable(data,params.get('id'));
        if(r.kind==='supplier')throw new HttpError(400,'Use the Suppliers editor to update this item.');
        if(r.kind==='product'||isProductAsset(r))throw new HttpError(400,'Use the Products editor to update this item.');
        if(r.kind==='mealplan')throw new HttpError(400,'Use the meal plan settings to generate a complete menu with library recipes.');
        if(r.revision!==Number(f.revision))throw new HttpError(409,'Reopen the latest version before drafting.');
        const result=await generateDraft({env,record:r,prompt:cleanText(f.prompt,8000),standards:data.byId.get('studio:standards')?.fields.guidance,
          exercises:data.items.filter(x=>x.kind==='exercise'&&x.status==='Approved').map(x=>({id:x.id,title:x.title,equipment:x.fields.equipment}))});
        const draft={...r,...result,status:'Draft',comments:[...(r.comments||[]),{id:randomUUID(),body:result.notes||'AI draft created for review.',author:'Drafting assistant',at:new Date().toISOString()}]};
        delete draft.notes;delete draft.approval;
        await saveRecord(api,actor,draft,r.revision);
        res.statusCode=303;res.setHeader('Location',url('item',{id:r.id}).replaceAll('&amp;','&'));return res.end();
      }
      let notifications=[],notificationError=false;
      try{notifications=f.action==='task-save'?[]:workflowNotifications(params,f,data,env);}catch{notificationError=true;}
      const articlePreview=f.action==='content-save'&&f.intent==='preview'&&f.previewWindow==='yes';
      if(articlePreview)editable(data,params.get('id'));
      const next=await (['publish-test','publish-live'].includes(f.action)?publishStudio(params,f,data,api):f.action==='content-save'&&f.imageUpload?saveArticleImage(params,f,data,api,env):changeStudio(params,f,data,api,{returnRecord:articlePreview}));
      if(articlePreview){res.statusCode=200;res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('Cache-Control','private, no-store');return res.end(JSON.stringify({record:next.record,previewUrl:url('review-preview',{id:next.id}).replaceAll('&amp;','&')}));}
      const taskEmailPending=await notifyProjectTasks(params,f,data,next,{api,actor,env,fetcher});
      if(notificationError||await notifyWorkflow(notifications,{api,actor,env,fetcher})||taskEmailPending)next.notification='pending';
      res.statusCode=303;res.setHeader('Location',url(next.section,next).replaceAll('&amp;','&'));return res.end();
    }
    let body;
    switch(section){
      case 'suppliers':body=suppliersPage(params,data);break;
      case 'supplier':body=supplierPage(params,data);break;
      case 'products':body=productsPage(params,data);break;
      case 'product-figures':body=productFiguresPage(params,data);break;
      case 'product':body=productPage(params,data);break;
      case 'product-creatives':body=creativesPage(params,data);break;
      case 'product-asset':body=productAssetPage(params,data);break;
      case 'home':body=home(data,meta)+peopleTaskModal(data,params);break;
      case 'shiny-things':body=shinyThingsPage(params,data,{},env);break;
      case 'assets':body=assetsPage(data);break;
      case 'brand-media':body=brandMediaPage(data);break;
      case 'workspace-archive':body=workspaceArchive(params,data);break;
      case 'software-releases':
        if(actor.role!=='admin')throw new HttpError(403,'Administrator access is required.');
        body=softwareReleases(params,data);break;
      case 'library':case 'exercises':body=library(params,data,meta||{});break;
      case 'create':body=createPage(params,data);break;
      case 'builder':body=builderPage(params,data,meta);break;
      case 'worker-chat':body=await workerChatPage(params,data,env,fetcher);break;
      case 'worker-requests':body=workerRequestsPage(params,data);break;
      case 'projects':body=projectList(params,data);break;
      case 'project':{
        const project=data.projects.find(p=>p.id===params.get('project'));
        await loadProjectProductionDates(api,project,data);
        body=(project?.studio?.ideaId||isProductionTracker(project))&&!project.assignmentOnly?ideaProjectPage(params,data,meta||{}):projectPage(params,data);body+=linkedPeopleTasks(project,data);break;
      }
      case 'item':body=itemPage(params,data);if(data.byId.has(params.get('id')))body+=publicationPanel(data.byId.get(params.get('id')),data);break;
      case 'new':body=newItem(params,data);break;
      case 'team-work':body=teamWorkPage(params,data);break;
      case 'review-history':body=await reviewHistoryPage(params,data,api);break;
      case 'review':body=reviewPage(params,data);break;
      case 'calendar':body=calendar(data);break;
      case 'journey':body=journey(params,data);break;
      case 'release':body=releasePage(params,data);break;
      case 'export':return exportPackage(params,data,res);
      case 'history':body=await history(params,data,api);break;
      case 'project-templates':body=projectTemplatesPage(params,data);break;
      case 'project-create':body=projectCreatePage(params,data);break;
      case 'archive':body=archivePage(params,data,meta||{});break;
      case 'import':body=importPage(params,data);break;
      case 'settings':
        if(actor.role!=='admin')throw new HttpError(403,'Administrator access is required.');
        body=heading('Settings','Manage your team, brand guidance and connections.')+'<div class="studio-cards">'+
          button('Team & permissions',url('team'))+button('Brand guide',url('standards'))+button('Connections',url('connections'))+'</div>';break;
      case 'standards':
        if(actor.role!=='admin')throw new HttpError(403,'Administrator access is required.');
        body=brandPage(data);break;
      case 'connections':body=await connectionsPage(data,env,api,params);break;
      case 'project-from':{
        if(actor.role!=='admin')throw new HttpError(403,'Administrator access is required.');
        const r=data.byId.get(params.get('id'));if(!r)throw new HttpError(404,'Content unavailable.');
        body=heading('Assign work: '+r.title,'Choose a creator and tell them what needs doing.')+
          form('plan-preview',hidden('id',randomUUID())+hidden('rootId',r.id)+hidden('template',Object.hasOwn(templates,r.kind)?r.kind:'custom')+
            hidden('name','Finish '+r.title)+textarea('brief','What needs doing?')+hidden('audience',r.fields.audience||'')+
            hidden('outcome',r.fields.outcome||'')+(r.kind==='programme'?hidden('weeks',r.fields.weeks)+'<p>Programme length: '+esc(r.fields.weeks)+' weeks</p>':input('weeks','Number of weeks',Math.min(52,Number(r.fields.weeks)||6),'number','min="1" max="52" required'))+
            select('creator','Creator',Object.fromEntries(data.people.map(p=>[p.id,p.name])))+input('launch','Target launch date','','date'),
            {section:'create'},'Show the plan');break;
      }
      default:throw new HttpError(404,'This studio page is unavailable.');
    }
    if(section==='project')body=button('Website offering review',url('offering-review',data.projects.find(p=>p.id===params.get('project'))?.studio?.productionTracking?{}:{offering:'project:'+params.get('project')}))+button('Team conversation',url('messages',{new:'1',project:params.get('project')}))+body;
    if(params.get('notification')==='pending')body='<p role="status">Your changes were saved, but an email needs attention. '+(actor.role==='admin'?button('Check email activity',url('connections')):'Please ask your administrator to check Connections.')+'</p>'+body;
    if(['suppliers','supplier','products','product','product-figures','product-creatives','product-asset'].includes(section))body='<div class="product-space">'+body+'</div>';
    return write(res,200,body,section,actor,meta);
  }catch(error){
    if(section==='social'&&req.method==='POST'&&isSocialUpload(f))return socialUploadFailure(res,error,f,env);
    if(section==='video-feedback'&&req.method==='POST'&&f.action==='video-feedback-create'){res.statusCode=error instanceof HttpError?error.status:503;res.setHeader('Cache-Control','private, no-store');res.setHeader('Content-Type','application/json; charset=utf-8');return res.end(JSON.stringify({error:error instanceof HttpError?error.message:'The change request could not be saved. Your notes have not changed.'}));}
    if(req.method==='POST'&&(section==='product-upload'||f.action==='product-file-save')){
      res.statusCode=error instanceof HttpError?error.status:503;res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('Cache-Control','private, no-store');return res.end(JSON.stringify({error:error instanceof HttpError?error.message:'Could not save this upload. Please retry.'}));
    }
    if(section==='messages')return await handleTeamMessages(req,res,{params,actor,api,env,fetcher,fileStore:taskFileStore});
    if(req.method==='POST'&&f.action==='idea-generate-summary'){
      res.statusCode=error instanceof HttpError?error.status:503;res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('Cache-Control','private, no-store');return res.end(JSON.stringify({error:error instanceof HttpError?error.message:'AI could not generate this explanation. Your notes have not changed.'}));
    }
    if(req.method==='POST'&&f.action==='content-save'&&f.previewWindow==='yes'){
      res.statusCode=error instanceof HttpError?error.status:503;res.setHeader('Content-Type','application/json; charset=utf-8');return res.end(JSON.stringify({error:error instanceof HttpError?error.message:'Could not save the article. Your edits are still here.'}));
    }
    if(req.method==='POST'&&f.action==='workout-inline-save'){
      res.statusCode=error instanceof HttpError?error.status:503;res.setHeader('Content-Type','application/json; charset=utf-8');
      return res.end(JSON.stringify({error:error instanceof HttpError?error.message:'Could not save the workout. Your edits are still here.'}));
    }
    let body='<p role="alert">'+esc(error instanceof HttpError?error.message:'The studio could not complete this request. Please try again.')+'</p>';
    if(req.method==='POST'&&f.action==='project-template-save'&&data?.actor.role==='admin'){
      body+=projectTemplatesPage(params,data,f);
    }else if(req.method==='POST'&&f.action==='recipe-bulk-review'&&data){
      data.bulkSelection=f;body+=recipeStagingPage(params,data);
    }else if(req.method==='POST'&&f.action==='content-save'&&data?.byId.has(params.get('id'))){
      try{
        const original=data.byId.get(params.get('id'));
        data.byId.set(original.id,{...original,title:f.title,fields:JSON.parse(f.fields),revision:Number(f.revision),...(original.source&&f.sourceChecked==='yes'?{source:{...original.source,needsChecking:false}}:{})});
        data.unsaved=true;data.unsavedFeedback=f.feedback||'';
        const editParams=new URLSearchParams(params);editParams.set('tab','edit');
        body+='<p>Your unsaved edits are shown below. For a version conflict, open the latest saved copy in another tab before combining changes.</p>'+itemPage(editParams,data);
      }catch{body+='<details><summary>Unsaved content</summary><pre class="source-text">'+esc(f.fields||'')+'</pre></details>';}
    }else if(req.method==='POST'&&f.action==='course-structure-review'&&data){
      body+=button('Reopen the course',url('item',{id:params.get('id')}));
    }else if(req.method==='POST'&&f.action==='supplier-save'&&data?.actor.role==='admin'){
      try{body+=supplierPage(params,data,f);}catch{body+=button('Back to suppliers',url('suppliers'));}
    }else if(req.method==='POST'&&f.action?.startsWith('product-')&&data){
      try{body+=['product-cost-basic','product-quote-save','product-quote-archive','product-cost-scenario'].includes(f.action)?(f.returnTo==='product-figures'?productFiguresPage(params,data,f):productCostsPage(params,data,readable(data,f.productId),f)):productErrorForm(params,f,data);}catch{body+=button('Back to products',url('products'));}
    }else if(req.method==='POST'&&f.action?.startsWith('idea-')&&data?.actor.role==='admin'){
      body+=shinyThingsPage(params,data,f,env);
    }else if(req.method==='POST'&&f.action==='workout-days-save'&&data){
      const schedule=data.byId.get(f.schedule),week=schedule?.fields.weeks?.find(w=>String(w.number)===String(f.week));
      if(schedule?.kind==='structure'&&week&&(data.actor.role==='admin'||data.assigned.has(schedule.id))){
        body+='<p>Your unsaved day changes are shown below. If the schedule changed, open the latest weekly plan before combining your changes.</p>'+button('Open latest weekly plan',url('item',{id:params.get('id'),tab:'plan',schedule:schedule.id,week:week.number}))+workoutDaysEditor(params,data,schedule,week,f);
      }
    }else if(req.method==='POST'&&['software-backlog-save','software-release-save','software-release-decision'].includes(f.action)&&data?.actor.role==='admin'){
      try{body+=softwareReleaseErrorForm(f,data);}catch{body+=button('Open backlog',url('software-releases'));}
    }else if(req.method==='POST'&&['hq-message','hq-idea'].includes(f.action)&&data?.actor.role==='admin'){
      body+=await workerChatPage(new URLSearchParams({worker:f.worker}),data,env,fetcher,f);
    }else if(req.method==='POST'&&['worker-step','worker-preview','worker-save'].includes(f.action)&&data?.actor.role==='admin'){
      try{body+=f.action==='worker-save'?workerPreview(f,data,meta):builderPage(params,data,meta,f);}catch{body+=button('Choose original material',url('builder'));}
    }else if(req.method==='POST'&&['project-setup','project-blank-create'].includes(f.action)&&data?.actor.role==='admin'){
      let retainedTasks='[]';try{if(Array.isArray(JSON.parse(f.tasks||'[]')))retainedTasks=f.tasks||'[]';}catch{}
      try{body+=projectCreatePage(params,data,{...f,tasks:retainedTasks,taskAction:'',step:!f.name?.trim()?'details':data.people.some(p=>p.id===f.creator)?'tasks':'owner'});}catch{body+=projectCreatePage(params,data,{...f,tasks:'[]',taskAction:'',step:'details'});}
    }else if(req.method==='POST'&&f.action==='content-create'&&data){
      data.unsaved=true;body+=newItem(params,data,f);
    }else if(req.method==='POST'&&f.action==='mealplan-generate'&&data){
      body+=mealPlanForm(data,f,params.get('id')?data.byId.get(params.get('id')):null);
    }else if(req.method==='POST'&&f.action==='mealplan-image-generate'&&data){
      body+=button('Back to the saved meal plan',url('item',{id:params.get('id')}));
    }else if(req.method==='POST'&&f.action==='plan-preview'&&data){
      body+=createPage(new URLSearchParams({template:f.template}),data,f);
    }else if(req.method==='POST'&&['import-preview','import-save'].includes(f.action)&&data){
      body+=importPage(params,data,'',f);
    }else if(req.method==='POST'&&['people-task-create','people-task-edit','role-task-save'].includes(f.action)&&data?.actor.role==='admin'){
      const retainedParams=new URLSearchParams(f.action==='role-task-save'?{roleTask:'studio:role-task:'+f.id}:f.action==='people-task-edit'?{editTask:f.id}:{newTask:'1'});
      body+=peopleTaskModal(data,retainedParams,f);
    }else if(section==='social-studio'&&data){body+=button('Back to Social Content Studio',url('social-studio'));}else if(section==='social'&&data){try{body+=socialPage(params,data,env,f);}catch{body+=button('Return to Social schedule',url('social'));}}else body+=button('Return to the studio',url());
    if(['suppliers','supplier','products','product','product-figures','product-creatives','product-asset'].includes(section))body='<div class="product-space">'+body+'</div>';
    return write(res,error instanceof HttpError?error.status:503,body,section,actor,meta);
  }
}
