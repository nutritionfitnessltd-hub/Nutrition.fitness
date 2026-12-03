import test from 'node:test';
import assert from 'node:assert/strict';
import {reviewQueue,reviewRowsHtml} from '../server/offering-review.mjs';
import {workspaceDashboard} from '../server/studio-dashboard.mjs';
import {reviewPage} from '../server/studio-pages.mjs';

const social=(id,extra={})=>({id,kind:'campaign',title:'Joyce’s social post',status:'In review',createdBy:'joyce',fields:{socialPost:{enabled:true,submittedBy:'joyce',submittedAt:'2026-12-03T14:11:33Z',reviewerId:''}},...extra});
function fixture(){
 const video={id:'video',kind:'asset',title:'Routine video',status:'Draft',fields:{production:{files:[{url:'https://nutritionfitness.sharepoint.com/sites/Test/video.mp4',bytes:10,sha256:'a'.repeat(64)}]}}};
 const items=[...Array.from({length:8},(_,i)=>({...video,id:'video'+i})),social('post')];
 return {actor:{id:'owner',role:'admin'},items,byId:new Map(items.map(r=>[r.id,r])),people:[{id:'joyce',name:'Joyce'}],tasks:[],projects:[],assigned:new Set()};
}
test('submitted social assets appear before routine videos on Home and in the approval queue',()=>{
 const data=fixture(),rows=reviewQueue(data);assert.equal(rows[0].recordId,'post');assert.equal(rows[0].type,'social');assert.equal(rows[0].staffRequest,true);assert.match(rows[0].href,/studio=social&amp;id=post/);
 const home=workspaceDashboard(data);assert.ok(home.indexOf('Joyce’s social post')<home.indexOf('Routine video'));assert.match(home,/Priority · staff request|Review social assets/);
 const queue=reviewPage(new URLSearchParams(),data);assert.match(queue,/Approval queue/);assert.match(queue,/Review social assets/);
});
test('all media formats are eligible, but drafts, approved posts and other reviewers are excluded',()=>{
 const data=fixture();data.items=[social('image'),social('video'),social('text'),social('draft',{status:'Draft'}),social('approved',{status:'Approved'}),social('other',{fields:{socialPost:{enabled:true,reviewerId:'someone-else'}}})];data.byId=new Map(data.items.map(r=>[r.id,r]));
 data.actor={id:'reviewer',role:'staff',access:{work:true,library:true,review_marketing:true}};
 assert.deepEqual(reviewQueue(data).map(r=>r.recordId),['image','video','text']);data.actor.access.review_marketing=false;assert.equal(reviewQueue(data).length,0);
});
test('staff tasks ready for review are prioritised and disappear when completed',()=>{
 const data=fixture();data.tasks=[{id:'task',title:'Staff task',staff_id:'joyce',created_by:'owner',status:'Ready for review'}];data.projects=[{id:'project',name:'Launch',creator_id:'owner',entries:[{id:'entry',title:'Project task',assignee:'joyce',status:'Ready for review'}]}];
 let rows=reviewQueue(data);assert.ok(rows.findIndex(r=>r.title==='Staff task')<rows.findIndex(r=>r.type==='video'));assert.ok(rows.find(r=>r.title==='Project task').staffRequest);
 data.tasks[0].status='Done';data.projects[0].entries[0].status='Done';rows=reviewQueue(data);assert.ok(!rows.some(r=>r.type==='task'));
});
test('book and newsletter submissions remain actionable without duplicating video-backed requests',()=>{
 const data=fixture(),book={id:'book',title:'Book',kind:'ebook',status:'In review',bookReview:{submittedBy:'joyce'}},newsletter={id:'newsletter',title:'Newsletter',kind:'newsletter',status:'In review',createdBy:'joyce',fields:{}};
 data.items.push(book,newsletter);data.byId=new Map(data.items.map(r=>[r.id,r]));const rows=reviewQueue(data);assert.ok(rows.some(r=>r.recordId==='book'));assert.ok(rows.some(r=>r.recordId==='newsletter'));assert.equal(rows.filter(r=>r.recordId==='post').length,1);
});
test('priority labels and names are escaped and routine imported drafts stay out',()=>{
 const data=fixture();data.people[0].name='<script>bad()</script>';data.items.push({id:'draft',kind:'product',title:'Unsubmitted import',status:'In review',fields:{}});
 const rows=reviewQueue(data),html=reviewRowsHtml(rows,data);assert.doesNotMatch(html,/<script>|Unsubmitted import/);assert.match(html,/&lt;script&gt;/);
});
