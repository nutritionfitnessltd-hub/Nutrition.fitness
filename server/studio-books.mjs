import { canReadContent, canEditContent, canReviewContent, reviewsKind } from './library-permissions.mjs';
import {get} from '@vercel/blob';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {HttpError} from './platform.mjs';
import {readable,saveRecord} from './studio-store.mjs';
import {esc,url,button,badge,form,hidden,select} from './studio-ui.mjs';

export async function submitBookReview(r,f,data,api){
 if(r?.kind!=='ebook'||!canEditContent(data,r.id)||r.status==='Archived')throw new HttpError(403,'You cannot submit this book.');
 if(Number(f.revision)!==r.revision)throw new HttpError(409,'This book changed. Reopen the latest edition.');
 if(!r.bookAssets?.digital)throw new HttpError(400,'Add the reading PDF before submitting.');
 const reviewerId=data.actor.role==='admin'?String(f.reviewerId||''):r.bookReview?.reviewerId;
 if(!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(reviewerId||''))throw new HttpError(400,'Choose a book reviewer.');
 const [reviewer]=await api('/rest/v1/nufi_library_staff?id=eq.'+reviewerId+'&select=id,name,access',{service:true});
 if(!reviewer||!reviewsKind({role:'staff',access:reviewer.access},'ebook'))throw new HttpError(400,'Choose someone with Books & guides review access.');
 const record={...r,status:'In review',bookReview:{reviewerId,reviewerName:reviewer.name,submittedBy:data.actor.id,submittedAt:new Date().toISOString()}};
 delete record.revision;delete record.updatedAt;delete record.approval;
 const saved=await saveRecord(api,data.actor,record,r.revision);
 return {...record,revision:saved.revision};
}

export function bookReviewList(data){
 const rows=data.items.filter(r=>r.kind==='ebook'&&r.status==='In review'&&canReviewContent(data,r));
 return rows.length?'<ul class="studio-list">'+rows.map(r=>'<li><div><strong>'+esc(r.title)+'</strong><small>'+esc(r.bookReview?.reviewerName||'Reviewer to assign')+'</small></div>'+button('Open book review',url('review-preview',{id:r.id}))+'</li>').join('')+'</ul>':'<p>No books are waiting for your review.</p>';
}

function bookReviewPanel(r,data,reviewDocument){
 const review=r.bookReview,edit=canEditContent(data,r.id),admin=data.actor.role==='admin';
 const feedback=(r.reviewFeedback||[]).filter(entry=>['approve','changes'].includes(entry.decision));
 const selected=review?.reviewerId||'';
 const assign=!reviewDocument&&edit&&r.bookAssets?.digital&&r.status!=='Archived'&&(admin||selected)?
  form('book-review-submit',hidden('revision',r.revision)+(admin?select('reviewerId','Book reviewer',{'':'Choose a reviewer',...Object.fromEntries((data.people||[]).map(p=>[p.id,p.name]))},selected):''),{section:'review-preview',id:r.id},r.status==='Changes requested'?'Resubmit for review':r.status==='In review'?'Update reviewer':'Send for review'):'';
 return '<section class="panel"><h2>Book review</h2><p>'+badge(r.status)+(review?.reviewerName?' · '+esc(review.reviewerName):'')+'</p>'+
 (!reviewDocument&&r.status==='In review'&&canReviewContent(data,r)?button('Review this book',url('review-preview',{id:r.id})):'')+assign+
 (feedback.length?'<details'+(r.status==='Changes requested'?' open':'')+'><summary>Review feedback ('+feedback.length+')</summary>'+feedback.slice().reverse().map(entry=>'<article><h3>'+esc(entry.decision==='approve'?'Approved':'Changes requested')+'</h3><p>'+esc(entry.author)+' · Reviewed version '+esc(entry.reviewedRevision)+'</p>'+(entry.changes?'<p class="prose">'+esc(entry.changes)+'</p>':'')+'</article>').join('')+'</details>':'')+'</section>';
}

export const bookAssetUrl=(id,asset)=>url('book-file',{id,asset});
export function bookFile(params,data){
 const r=data.byId.get(params.get('id')),key=params.get('asset');
 if(r?.kind!=='ebook'||!['front','back','digital','print'].includes(key))throw new HttpError(404,'Book file unavailable.');
 if(key==='digital'||key==='print')readable(data,r.id);
 const file=r.bookAssets?.[key];
 const type=key==='front'||key==='back'?'image/webp':'application/pdf';
 if(!file||file.type!==type||!/^nutrition-library\/books\/v1\/[a-f0-9]{64}\.(?:pdf|webp)$/.test(file.pathname)||!file.pathname.endsWith(type==='image/webp'?'.webp':'.pdf'))throw new HttpError(404,'This book file has not been added yet.');
 return file;
}
export async function sendBookFile(req,res,params,data,fetchFile=name=>get(name,{access:'private'})){
 if(req.method!=='GET')throw new HttpError(405,'Use GET to open a book file.');
 const file=bookFile(params,data),result=await fetchFile(file.pathname);
 if(!result?.stream)throw new HttpError(404,'Book file unavailable.');
 res.setHeader('Cache-Control','private, no-store, max-age=0');
 res.setHeader('Content-Type',file.type);
 if(file.type==='application/pdf')res.setHeader('Content-Security-Policy',"default-src 'none'; frame-ancestors 'self'; base-uri 'none'");
 res.setHeader('X-Content-Type-Options','nosniff');
 res.setHeader('Content-Disposition',`inline; filename*=UTF-8''${encodeURIComponent(file.name)}`);
 res.statusCode=200;await pipeline(Readable.fromWeb(result.stream),res);
}
export function bookPage(r,data,{reviewDocument=false}={}){
 const allowed=canReadContent(data,r),f=r.fields||{};
 const asset=(key,title)=>'<section class="panel"><h2>'+title+'</h2>'+(r.bookAssets?.[key]?'<a href="'+bookAssetUrl(r.id,key)+'" target="_blank" rel="noopener"><img class="studio-book-cover" src="'+bookAssetUrl(r.id,key)+'" alt="'+esc(r.title+' — '+title)+'" loading="lazy"></a>':'<p>Not added yet.</p>')+'</section>';
 const edition=(key,title,note)=>'<section class="panel"><h2>'+title+'</h2><p>'+esc(note)+'</p>'+(r.bookAssets?.[key]?(allowed?'<a class="btn" href="'+bookAssetUrl(r.id,key)+'" target="_blank" rel="noopener">Open '+title+'</a>':'<p>Available to administrators and the team assigned to this book.</p>'):'<p class="studio-status">Not available yet</p>')+'</section>';
 const reading=r.bookAssets?.digital&&allowed;
 const pdf=bookAssetUrl(r.id,'digital')+'#view=Fit&amp;pagemode=none';
 return '<a class="back" href="'+url('library',{bucket:r.publication?.status==='published'?'published':'drafts',kind:'ebook'})+'">← Books</a>'+
 '<header class="studio-book-banner">'+(r.bookAssets?.front?'<img class="studio-book-banner-cover" src="'+bookAssetUrl(r.id,'front')+'" alt="'+esc(r.title+' cover')+'">':'')+
 '<div class="studio-book-banner-title"><p class="studio-book-eyebrow">'+esc(f.bookType||'Book')+'</p><h1>'+esc(r.title)+'</h1><p>'+badge(r.status)+(f.pageCount?' · '+esc(f.pageCount)+' pages':'')+'</p></div>'+
 (reading?'<a class="btn primary" href="'+pdf+'" target="_blank" rel="noopener">Open full screen</a>':'')+'</header>'+
 (allowed?bookReviewPanel(r,data,reviewDocument):'')+
 (reading?'<iframe class="studio-book-reader" src="'+pdf+'" title="'+esc('Read '+r.title)+'"></iframe>':'<p>'+(r.bookAssets?.digital?'Available to administrators and the team assigned to this book.':'The reading PDF has not been added yet.')+'</p>')+
 '<div class="studio-actions">'+button('Supporting content',url('collection',{id:r.id}))+'</div>'+
 '<details class="panel studio-book-details"><summary>Book details &amp; files</summary>'+
 (f.editionNote?'<p class="prose">'+esc(f.editionNote)+'</p>':'')+
 '<div class="studio-columns">'+asset('front','Front cover')+asset('back','Back cover')+'</div>'+
 '<div class="studio-columns">'+edition('digital','Reading PDF',f.digitalStatus||'Existing digital edition.')+edition('print','Print PDF',f.printStatus||'Print production has not been completed.')+'</div>'+
 (canEditContent(data,r.id)?button('Edit book details',url('item',{id:r.id,tab:'edit'})):'')+'</details>';
}
