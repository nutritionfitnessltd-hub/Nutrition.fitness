import test from 'node:test';
import assert from 'node:assert/strict';
import {bookFile,bookPage,submitBookReview} from '../server/studio-books.mjs';
import {library,itemPage,reviewPage} from '../server/studio-pages.mjs';
import {reviewWindowDocument,reviewDecision} from '../server/studio-review.mjs';
import {offeringChoices,offeringManifest} from '../server/offering-review.mjs';
const path='nutrition-library/books/v1/'+'a'.repeat(64);
const r={id:'book:fixture',kind:'ebook',title:'Fixture book',status:'Draft',fields:{bookType:'Recipe book',pageCount:12,chapters:[],recipeIds:[]},bookAssets:{front:{pathname:path+'.webp',name:'front.webp',type:'image/webp'},back:{pathname:path+'.webp',name:'back.webp',type:'image/webp'},digital:{pathname:path+'.pdf',name:'reading.pdf',type:'application/pdf'}}};
const data=role=>({actor:{role},items:[r],byId:new Map([[r.id,r]]),assigned:new Set(),projects:[],people:[]});
test('draft books show front/back covers, existing PDF and missing print edition separately',()=>{
 const d=data('admin'),html=itemPage(new URLSearchParams({id:r.id}),d);
 for(const text of ['Front cover','Back cover','Reading PDF','Print PDF','Not available yet','Draft'])assert.ok(html.includes(text));
 assert.ok(!html.includes('asset=print'));assert.match(html,/asset=digital/);
 assert.match(html,/<iframe class="studio-book-reader"/);assert.match(html,/Open full screen/);
 assert.ok(html.indexOf('<iframe')<html.indexOf('Book details &amp; files'));
 assert.match(html,/Send for review/);
 assert.doesNotMatch(html,/<details[^>]* open|<summary>Contents|Linked recipes|Website offering review/);
 const cards=library(new URLSearchParams({bucket:'drafts',kind:'ebook'}),d);
 assert.match(cards,/studio=book-file&amp;id=book%3Afixture&amp;asset=front/);assert.doesNotMatch(cards,/amp;amp/);
 assert.match(cards,/class="studio-content-card studio-book-card"[^>]*href="[^"]*studio=item&amp;id=book%3Afixture"/);
 assert.doesNotMatch(cards,/studio=collection/);
 assert.match(html,/studio=collection&amp;id=book%3Afixture">Supporting content/);
 const published=library(new URLSearchParams({bucket:'published',kind:'ebook'}),d);assert.doesNotMatch(published,/Fixture book/);
});
test('a book reviewer can return feedback and approve a resubmitted edition independently',async()=>{
 const reviewerId='11111111-2222-4333-8444-555555555555';
 const ownerId='eeeeeeee-2222-4333-8444-555555555555';
 const access={library:true,work:true,review_books:true};
 const editor=data('admin');editor.actor.id=ownerId;
 const initial={...r,revision:1,createdBy:ownerId};
 const api=async(endpoint,options)=>endpoint.includes('nufi_library_staff')
   ?[{id:reviewerId,name:'Book reviewer',access}]:[{revision:options.payload.expected+1}];
 const submitted=await submitBookReview(initial,{revision:1,reviewerId},editor,api);
 assert.equal(submitted.bookReview.reviewerId,reviewerId);
 assert.equal(submitted.status,'In review');
 const reviewer=data('staff');reviewer.actor={role:'staff',id:reviewerId,name:'Book reviewer',access};
 reviewer.items=[submitted];reviewer.byId.set(r.id,submitted);
 const params=new URLSearchParams({id:r.id});
 assert.match(reviewPage(new URLSearchParams({kind:'ebook'}),reviewer),/Fixture book/);
 const html=reviewWindowDocument(params,reviewer);
 assert.match(html,/Request changes/);assert.match(html,/Approval feedback/);
 assert.doesNotMatch(html,/Website offering review/);
 const other={...reviewer,actor:{...reviewer.actor,id:ownerId}};
 assert.doesNotMatch(reviewPage(new URLSearchParams({kind:'ebook'}),other),/Fixture book/);
 await assert.rejects(reviewDecision(params,{action:'review-decision',decision:'approve'},other,api),{status:403});
 const decision={action:'review-decision',decision:'changes',revision:2,
   reviewId:'bbbbbbbb-2222-4333-8444-555555555555',feedback:'Page 4 needs a larger title.'};
 const returned=await reviewDecision(params,decision,reviewer,api);
 assert.equal(returned.record.status,'Changes requested');
 assert.match(bookPage(returned.record,editor),/Page 4 needs a larger title/);
 assert.match(bookPage(returned.record,editor),/Resubmit for review/);
 const resubmitted=await submitBookReview(returned.record,{revision:3,reviewerId},editor,api);
 reviewer.byId.set(r.id,resubmitted);
 const approved=await reviewDecision(params,{...decision,decision:'approve',revision:4,
   reviewId:'cccccccc-2222-4333-8444-555555555555',feedback:'Ready.'},reviewer,api);
 assert.equal(approved.record.status,'Approved');
 assert.equal(approved.record.reviewFeedback.at(-1).changes,'Ready.');
 assert.equal(approved.record.approval.revision,5);
 assert.doesNotMatch(reviewPage(new URLSearchParams(),reviewer),/Fixture book/);
});
test('books are excluded even when linked from a wider website offering',()=>{
 const editor=data('admin');
 const product={id:'product:fixture',title:'Product',kind:'product',status:'Draft',fields:{},parent:r.id};
 editor.items.push(product);editor.byId.set(product.id,product);
 editor.projects=[{id:'project-1',name:'Launch',studio:{rootId:product.id,allowedIds:[r.id]},entries:[]}];
 assert.ok(!offeringChoices(editor).some(choice=>choice.key===r.id));
 assert.deepEqual(offeringManifest(editor,'project:project-1').records.map(record=>record.id),[product.id]);
});
test('private book PDFs require admin or assignment, and only stored hash paths are allowed',()=>{
 const p=asset=>new URLSearchParams({id:r.id,asset});
 const d=data('staff');assert.equal(bookFile(p('front'),d).type,'image/webp');
 assert.throws(()=>bookFile(p('digital'),d),e=>e.status===403);
 assert.doesNotMatch(bookPage(r,d),/asset=digital/);
 d.assigned.add(r.id);assert.equal(bookFile(p('digital'),d).type,'application/pdf');
 assert.throws(()=>bookFile(p('print'),d),e=>e.status===404);
 assert.throws(()=>bookFile(p('../digital'),d),e=>e.status===404);
 const bad={...r,bookAssets:{digital:{...r.bookAssets.digital,pathname:'https://example.com/private.pdf'}}};d.byId.set(r.id,bad);
 assert.throws(()=>bookFile(p('digital'),d),e=>e.status===404);
});
