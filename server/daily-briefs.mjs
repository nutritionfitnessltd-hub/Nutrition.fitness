import {createHash} from 'node:crypto';
import {HttpError} from './platform.mjs';
import {allRows,saveRecord} from './studio-store.mjs';
import {deliverNotification,exchangeConfigured} from './studio-notifications.mjs';
import {teamProfiles} from './team-profiles.mjs';
import {organisation} from './team-organisation.mjs';
import {contentWorker} from './studio-worker-content.mjs';
import {esc,url,heading,button,form,hidden,textarea} from './studio-ui.mjs';

export const briefSettingsId='studio:daily-brief-settings';
const completed=s=>['Done','Complete','Completed','Approved'].includes(s);
const inactive=s=>['Archived','Deleted','Cancelled'].includes(s);
export function londonClock(now=new Date()){
 const parts=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/London',year:'numeric',month:'2-digit',day:'2-digit',weekday:'short',hour:'2-digit',hourCycle:'h23'}).formatToParts(now).map(p=>[p.type,p.value]));
 return {day:parts.year+'-'+parts.month+'-'+parts.day,hour:Number(parts.hour),weekday:parts.weekday};
}
export function briefDue(now){const t=londonClock(now);return !['Sat','Sun'].includes(t.weekday)&&t.hour===8;}
export const briefId=(date,id)=>'studio:notification:'+createHash('sha256').update('daily-brief:'+date+':'+id).digest('hex');
const origin=env=>{const u=new URL(env.NUFI_NOTIFICATION_BASE_URL||'https://team.nutrition.fitness');if(u.protocol!=='https:'||u.username||u.password)throw new HttpError(503,'Check the workspace email address.');return u.origin;};
const absolute=(env,section,values={})=>origin(env)+url(section,values).replaceAll('&amp;','&');
const record=row=>({...row.payload,id:row.id,revision:row.revision,updatedAt:row.updated_at});

export async function briefDirectory(api,env){
 const [people,rows]=await Promise.all([
  allRows(api,'/rest/v1/nufi_library_staff?select=id,name,email,code_hash,access&order=id'),
  allRows(api,'/rest/v1/nufi_studio_items?select=id,payload,revision&or=(id.like.studio:team-profile:*,id.eq.studio:team-organisation,id.eq.'+briefSettingsId+')&order=id')
 ]);
 const ownerId=(env.NUFI_ADMIN_USER_IDS||'').split(',').map(s=>s.trim()).find(id=>people.some(p=>p.id===id));
 if(!ownerId)throw new HttpError(503,'The workspace owner is not in the team directory.');
 const actor={role:'admin',id:ownerId},data={byId:new Map(rows.map(row=>[row.id,record(row)]))};
 const members=teamProfiles(actor,people,data),model=organisation(actor,people,data);
 const edges=new Map(members.map(m=>[m.key,new Set()]));
 // Saved roles are authoritative when present; otherwise use profile reporting lines.
 if(data.byId.has('studio:team-organisation')){
  for(const role of model.roles){
   const bosses=model.roles.find(r=>r.id===role.parent)?.occupants||[];
   for(const boss of bosses)for(const child of role.occupants||[])if(boss.member!==child.member)edges.get(boss.member)?.add(child.member);
   for(const holder of role.occupants||[])for(const worker of role.support||[])edges.get(holder.member)?.add('worker:'+worker);
  }
 }else for(const member of members)if(member.parent)edges.get(member.parent)?.add(member.key);
 const scope=id=>{const found=new Set(['person:'+id]),queue=[...found];while(queue.length){for(const child of edges.get(queue.pop())||[])if(!found.has(child)){found.add(child);queue.push(child);}}return found;};
 const active=people.filter(p=>p.code_hash||env.NUFI_ADMIN_USER_IDS?.split(',').map(s=>s.trim()).includes(p.id));
 return {people,members,active,scope,settings:data.byId.get(briefSettingsId)};
}

export function briefTasks(assignments,projects,items=[]){
 const tasks=assignments.filter(t=>!inactive(t.status)).map(t=>({key:'task:'+t.id,owner:'person:'+t.staff_id,title:t.title,status:t.status,due:t.due_date||'',updated:t.updated_at||'',values:{task:t.id},section:'task'}));
 for(const p of projects.filter(p=>!inactive(p.status)))for(const e of p.entries||[]){
  if(e.deleted||e.deletedAt||inactive(e.status))continue;
  const worker=String(e.worker||'').toLowerCase();
  const owner=worker?'worker:'+worker:'person:'+(e.assignee||p.creator_id);
  tasks.push({key:'project:'+p.id+':'+e.id,owner,title:e.title,status:e.status||'To do',due:e.due||e.due_date||'',updated:e.updatedAt||e.completedAt||'',values:{project:p.id,entry:e.id},section:'task'});
 }
 // AI support work is included in its manager's summary; AI workers receive no emails.
 const byId=new Map(items.map(r=>[r.id,r]));
 for(const r of items){const worker=contentWorker(r,byId);if(!worker||!['article','recipe','course','lesson','ebook','communication','asset','mealplan'].includes(r.kind)||inactive(r.status))continue;
  tasks.push({key:'content:'+r.id,owner:'worker:'+worker,title:r.title,status:r.status,due:r.fields?.dueDate||'',updated:r.updatedAt||'',section:'item',values:{id:r.id}});
 }
 return tasks;
}
function sortTasks(tasks){return [...tasks].sort((a,b)=>(a.due||'9999').localeCompare(b.due||'9999')||a.title.localeCompare(b.title));}
function taskList(tasks,env,today){return tasks.length?'<ul>'+tasks.map(t=>'<li><a href="'+esc(absolute(env,t.section,t.values))+'"><strong>'+esc(t.title)+'</strong></a> — '+esc(t.status)+(t.due?' · '+(t.due<today&&!completed(t.status)?'Overdue: ':t.due===today?'Due today: ':'Due: ')+esc(t.due):' · No deadline set')+'</li>').join('')+'</ul>':'<p>Nothing listed here today.</p>';}
export function buildBrief({person,directory,tasks,items=[],date,previous,news='',env}){
 const scope=directory.scope(person.id),own=tasks.filter(t=>t.owner==='person:'+person.id),old=new Map((previous?.fields?.taskSnapshot||[]).map(t=>[t.key,t.status]));
 const recent=own.filter(t=>completed(t.status)&&(old.has(t.key)?!completed(old.get(t.key)):t.updated&&t.updated.slice(0,10)>=date));
 const open=sortTasks(own.filter(t=>!completed(t.status))),urgent=open.filter(t=>t.due&&t.due<=date),waiting=open.filter(t=>/review|blocked|waiting|changes requested/i.test(t.status));
 const reports=[...scope].filter(key=>key!=='person:'+person.id);
 const shared=items.filter(r=>(r.publication?.status==='published'||r.status==='Approved'&&(r.shared===true||r.fields?.shared===true))&&r.updatedAt?.slice(0,10)>=new Date(Date.parse(date+'T12:00:00Z')-7*86400000).toISOString().slice(0,10)).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)).slice(0,3);
 const first=person.name.split(' ')[0],headingText=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/London',weekday:'long',day:'numeric',month:'long'}).format(new Date(date+'T12:00:00Z'));
 let body='<p style="font-size:24px;font-weight:bold">nutrition.fitness ☀️</p><h1 style="font-size:24px">Your morning brief · '+esc(headingText)+'</h1><p>Morning '+esc(first)+',</p><p>A little progress, a clear plan and a team pulling together. Here’s your day ahead.</p>';
 body+='<h2>Your priorities</h2>'+taskList(open.slice(0,3),env,date)+(open.length>3?'<p>'+open.length+' open tasks in total. Your workspace has the full list.</p>':'');
 if(urgent.length)body+='<h2>Deadlines needing attention</h2>'+taskList(urgent,env,date);
 body+='<h2>Progress since your last brief</h2>'+(previous?taskList(recent,env,date):'<p>This is your first brief. We’ll track completed work from this point, without guessing when older tasks were finished.</p>');
 if(waiting.length)body+='<h2>Waiting for a decision or help</h2>'+taskList(waiting,env,date);
 if(reports.length){body+='<h2>Your team’s work</h2>';for(const key of reports){const member=directory.members.find(m=>m.key===key),work=tasks.filter(t=>t.owner===key),active=sortTasks(work.filter(t=>!completed(t.status))),done=work.filter(t=>completed(t.status)&&old.has(t.key)&&!completed(old.get(t.key)));
   body+='<h3>'+esc(member?.name||key)+'</h3><p>'+active.length+' open · '+active.filter(t=>t.due&&t.due<date).length+' overdue · '+done.length+' completed since your last brief</p>'+taskList(active.slice(0,4),env,date)+(done.length?'<p>Completed:</p>'+taskList(done,env,date):'');
  }}
 body+='<h2>Around nutrition.fitness</h2>'+(news?'<p style="white-space:pre-line">'+esc(news)+'</p>':'')+(shared.length?'<ul>'+shared.map(r=>'<li>'+esc(r.title)+' — '+esc(r.status)+'</li>').join('')+'</ul>':news?'':'<p>No new shared company updates recorded. Your tasks remain the source of truth.</p>');
 body+='<p>Blocked? Add a note to the task so the right person can help. Clear updates beat heroic guesswork.</p><p>Small steps. Real progress. Let’s make today count.</p><p><a href="'+esc(absolute(env,'home'))+'">Open your workspace</a> · <a href="'+esc(absolute(env,'briefs'))+'">View sent morning briefs</a></p>';
 const html='<!doctype html><html lang="en-GB"><body style="margin:0;background:#faf9f6;color:#092a3e;font-family:Arial,sans-serif"><main style="max-width:680px;margin:auto;padding:28px;line-height:1.6">'+body+'</main></body></html>';
 return {type:'daily-brief',key:'daily-brief:'+date+':'+person.id,recipient:person.email,recipientId:person.id,title:'Your nutrition.fitness morning brief ☀️ | '+headingText,date,visibilityKeys:[...scope],briefHtml:html,taskSnapshot:tasks.filter(t=>scope.has(t.owner)).map(t=>({key:t.key,status:t.status})),message:'Your personal priorities, progress and team news.',link:absolute(env,'briefs',{id:briefId(date,person.id)})};
}

async function loadBriefWork(api,date){
 const [assignments,projects,rows,prior]=await Promise.all([
  allRows(api,'/rest/v1/nufi_library_tasks?select=*&order=id'),
  allRows(api,'/rest/v1/nufi_library_projects?select=*&order=id'),
  allRows(api,'/rest/v1/nufi_studio_items?select=id,payload,revision,updated_at&order=id&id=not.like.studio:notification:*&and=(id.not.like.studio:task-thread:*,id.not.like.studio:account-preview:*,id.not.like.studio:private-finance:*)'),
  allRows(api,'/rest/v1/nufi_studio_items?select=id,payload,revision&payload->fields->>type=eq.daily-brief&payload->fields->>state=eq.accepted&payload->fields->>date=lt.'+date+'&order=id')
 ]);
 const items=rows.map(record);return {items,tasks:briefTasks(assignments,projects,items),prior:prior.map(record)};
}
export async function runDailyBriefs({api,env,now=new Date(),fetcher=fetch,dryRun=false}){
 if(env.VERCEL_ENV!=='production')return {skipped:'Production only'};
 if(env.NUFI_DAILY_BRIEFS_ENABLED!=='true')return {skipped:'Disabled'};
 if(!dryRun&&!briefDue(now))return {skipped:'Outside weekday 08:00 Europe/London window'};
 if(!exchangeConfigured(env))throw new HttpError(503,'Microsoft 365 sending is not connected.');
 const directory=await briefDirectory(api,env);
 if(directory.settings?.fields?.paused)return {skipped:'Paused'};
 const date=londonClock(now).day,{items,tasks,prior}=await loadBriefWork(api,date),results=[];
 for(const person of directory.active){
  const previous=prior.filter(r=>r.fields.recipientId===person.id).sort((a,b)=>b.fields.date.localeCompare(a.fields.date))[0];
  const event=buildBrief({person,directory,tasks,items,date,previous,news:directory.settings?.fields?.news||'',env});
  if(dryRun){results.push({person:person.name,recipient:person.email,reports:event.visibilityKeys.length-1,subject:event.title});continue;}
  // Refresh recipients and reporting before each send. A changed report scope must
  // be rebuilt on the next run rather than sending a stale manager briefing.
  const fresh=await briefDirectory(api,env),current=fresh.active.find(p=>p.id===person.id);
  if(!current||current.email!==person.email||fresh.settings?.fields?.paused||JSON.stringify([...fresh.scope(person.id)].sort())!==JSON.stringify([...directory.scope(person.id)].sort())){results.push({person:person.name,state:'skipped',detail:'Directory or reporting changed'});continue;}
  try{results.push({person:person.name,...await deliverNotification({api,actor:{role:'system',id:'daily-brief'},env,event,fetcher,returnResult:true})});}
  catch{results.push({person:person.name,state:'failed',detail:'Could not record or confirm the email. Check the archive before retrying.'});}
 }
 return {date,schedule:'Monday–Friday 08:00 Europe/London',dryRun,results};
}

export function canViewBrief(actor,row,directory){
 const f=row.fields;if(f?.type!=='daily-brief')return false;
 if(actor.role==='admin')return true;
 if(!directory.active.some(p=>p.id===actor.id))return false;
 const scope=directory.scope(actor.id);
 return scope.has('person:'+f.recipientId)&&Array.isArray(f.visibilityKeys)&&f.visibilityKeys.every(k=>scope.has(k));
}
export async function briefsPage(params,actor,api,env,fields,method='GET'){
 if(!['admin','staff'].includes(actor.role))throw new HttpError(403,'Sign in to view morning briefs.');
 let directory=await briefDirectory(api,env);
 if(method==='POST'){
  if(actor.role!=='admin'||fields.action!=='brief-settings-save')throw new HttpError(403,'Only an administrator can change brief settings.');
  const news=String(fields.news||'').trim();if(news.length>4000)throw new HttpError(400,'Keep company news under 4,000 characters.');
  await saveRecord(api,actor,{id:briefSettingsId,kind:'settings',title:'Morning briefs',status:'Draft',fields:{...directory.settings?.fields,paused:fields.paused==='yes',news}},Number(fields.revision));
  directory=await briefDirectory(api,env);
 }
 if(params.get('view')==='preview'){
  const person=directory.active.find(p=>p.id===(params.get('person')||actor.id));
  if(!person||actor.role!=='admin'&&!directory.scope(actor.id).has('person:'+person.id))throw new HttpError(404,'Brief unavailable.');
  const date=londonClock().day,{items,tasks,prior}=await loadBriefWork(api,date),previous=prior.filter(r=>r.fields.recipientId===person.id).sort((a,b)=>b.fields.date.localeCompare(a.fields.date))[0];
  const brief=buildBrief({person,directory,tasks,items,date,previous,news:directory.settings?.fields?.news||'',env});
  const doc="<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'\">"+brief.briefHtml;
  return heading('Preview · '+person.name,'Current task data. This preview does not send an email.',button('Back to morning briefs',url('briefs')))+'<iframe title="Morning email preview" sandbox="" referrerpolicy="no-referrer" style="width:100%;height:85vh;border:1px solid #ddd" srcdoc="'+esc(doc)+'"></iframe>';
 }
 const id=params.get('id');if(id&&!/^studio:notification:[a-f0-9]{64}$/.test(id))throw new HttpError(404,'Brief unavailable.');
 const rows=await allRows(api,'/rest/v1/nufi_studio_items?select=id,payload,revision,updated_at&payload->fields->>type=eq.daily-brief'+(id?'&id=eq.'+encodeURIComponent(id):'')+'&order=updated_at.desc,id');
 const visible=rows.map(record).filter(r=>canViewBrief(actor,r,directory)),state={accepted:'Accepted by Microsoft 365',queued:'Queued',sending:'Sending / check Sent Items',failed:'Not sent',unknown:'Uncertain — check Sent Items',cancelled:'Cancelled'};
 if(id){const row=visible.find(r=>r.id===id);if(!row)throw new HttpError(404,'Brief unavailable.');const f=row.fields;
  const document="<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; style-src 'unsafe-inline'; img-src 'none'; base-uri 'none'; form-action 'none'\">"+f.briefHtml;
  return heading(row.title,f.recipient+' · '+(state[f.state]||f.state),button('Back to morning briefs',url('briefs')))+'<p>The saved email content is shown below. Acceptance means Microsoft queued it; it is not a delivery receipt.</p><iframe title="Saved morning email" sandbox="" referrerpolicy="no-referrer" style="width:100%;height:85vh;border:1px solid #ddd;background:white" srcdoc="'+esc(document)+'"></iframe>';
 }
 const enabled=env.NUFI_DAILY_BRIEFS_ENABLED==='true'&&!directory.settings?.fields?.paused;
 return heading('Morning briefs','Monday–Friday at 8am UK time. Your emails and those for your current reporting team.',button('Preview my next brief',url('briefs',{view:'preview'})))+'<p><strong>'+(!enabled?'Paused':exchangeConfigured(env)?'Scheduled':'Email connection required')+'</strong> · Europe/London, including summer time.</p>'+(actor.role==='admin'?form('brief-settings-save',hidden('revision',directory.settings?.revision||0)+'<label><input type="checkbox" name="paused" value="yes"'+(directory.settings?.fields?.paused?' checked':'')+'> Pause morning emails</label>'+textarea('news','Company news for everyone',directory.settings?.fields?.news||'')+'<p>Use this for verified launch news, decisions and team wins. Avoid private staff matters.</p>',{section:'briefs'},'Save brief settings'):'')+(visible.length?'<ul class="studio-list">'+visible.slice(0,100).map(r=>'<li><div>'+button(r.title,url('briefs',{id:r.id}))+'<p>'+esc(r.fields.recipient)+' · '+esc(state[r.fields.state]||r.fields.state)+' · '+esc(r.fields.date)+'</p></div></li>').join('')+'</ul>':'<p>No morning emails have been generated yet. They will appear here when the first weekday run starts.</p>');
}
