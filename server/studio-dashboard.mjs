import {reviewQueue,reviewRowsHtml} from './offering-review.mjs';
import {roleTasksPanel} from './people-tasks.mjs';
import {participates,ownsTask} from './studio-project-tasks.mjs';
import { teamWorkDashboard, teamWorkRows } from './studio-team-work.mjs';
import { canReviewContent, canAccess } from './library-permissions.mjs';
import { esc, url, heading, button, list, badge } from './studio-ui.mjs';

const complete=status=>['Done','Complete','Archived'].includes(status);
const row=r=>'<div><a '+(r.review?'data-review-preview target="_blank" rel="noopener" ':'')+'href="'+r.href+'">'+esc(r.title)+'</a><small>'+esc(r.context||'')+'</small></div>'+badge(r.status)+(r.taskId?'<a href="'+url('home',{editTask:r.taskId})+'">Edit this task</a>':'');

export function dashboardWork(data){
  const ownProjects=data.projects.filter(p=>participates(p,data.actor.id)&&!complete(p.status));
  const assigned=data.tasks.filter(t=>t.staff_id===data.actor.id&&!complete(t.status)).map(t=>({title:t.title,status:t.status,context:t.record_title,taskId:data.actor.role==='admin'?t.id:null,href:url('task',{task:t.id})}));
  const projectTasks=ownProjects.flatMap(p=>(p.entries||[]).filter(e=>ownsTask(p,e,data.actor.id)&&!complete(e.status)).map(e=>({title:e.title,status:e.status,context:p.name+(p.studio?.type==='blank'?'':e.week?' · Week '+e.week:' · Preparation'),href:url('task',{project:p.id,entry:e.id})})));
  const reviews=reviewQueue(data);
  return {mine:[...assigned,...projectTasks],reviews,ownProjects};
}

function workspaceWelcome(data){
  const work=canAccess(data.actor,'work'),rows=work?teamWorkRows(data):[];
  const counts=[['progress','In motion'],['attention','Needs attention'],['completed','Completed']];
  return '<section class="dashboard-welcome team-space-welcome team-space-banner" data-worker-updates="welcome"><div class="team-banner-heading"><h1>Your team space</h1></div><img class="team-banner-image" src="/assets/team/workspace-phone-banner.png" width="2172" height="724" alt="Good things happen together. Fresh ideas. Shared wins. A little team spirit." fetchpriority="high"><div class="team-banner-mobile" aria-hidden="true"><div><span class="studio-eyebrow">Your team workspace</span><h2>Good things happen together.</h2><p>Fresh ideas. Shared wins.</p></div><img src="/assets/phone-in-hand.webp" alt="" width="466" height="487"></div><div class="team-banner-toolbar"><div class="studio-actions">'+(data.actor.role==='admin'?'<button type="button" class="primary" data-new-people-task>+ New task</button>':'')+(work?button('Team work',url('team-work'))+button('Projects',url('projects')):canAccess(data.actor,'library')?button('Explore your library',url('library')):'')+(data.actor.role==='admin'?button('Share an idea',url('shiny-things')):'')+'</div>'+(work?'<nav class="team-pulse team-pulse-counts" aria-label="Team work by status">'+counts.map(([state,label])=>'<a class="pulse-'+state+'" href="'+url('team-work',{state})+'"><strong>'+rows.filter(r=>r.state===state).length+'</strong><span>'+label+'</span></a>').join('')+'</nav>':'')+'</div></section>';
}

function teamDashboard(data){
  const {mine,reviews}=dashboardWork(data),allowed=key=>canAccess(data.actor,key);
  const sections=[['library','Content library','Read your working content.','library'],['originals','Originals','Browse reference material.','archive'],['studio','Studio','Create drafts for your assigned projects.','create'],['work','Work','Your projects, tasks and calendar.','projects']].filter(([key])=>allowed(key));
  return workspaceWelcome(data)+
    '<div class="studio-cards team-dashboard-areas">'+sections.map(([key,title,note,section])=>'<a class="studio-card team-area-'+key+'" href="'+url(section)+'"><h2>'+title+'</h2><p>'+note+'</p></a>').join('')+'</div>'+
    (!sections.length?'<section class="panel"><p>Your account is ready. Ask your administrator to enable the areas you need.</p></section>':'')+
    (allowed('work')?'<section class="panel"><h2>My work</h2>'+list(mine.slice(0,10),row,'No open tasks assigned to you.')+'</section>':'')+
    (allowed('work')&&allowed('library')?'<section class="panel"><h2>Awaiting review</h2>'+reviewRowsHtml(reviews.slice(0,5),data)+'</section>':'')+teamWorkDashboard(data);
}
export function workspaceDashboard(data){
  if(data.actor.role!=='admin')return teamDashboard(data);
  const {mine,reviews,ownProjects}=dashboardWork(data),admin=data.actor.role==='admin';
  return workspaceWelcome(data)+
    '<nav data-worker-updates="overview" class="dashboard-overview" aria-label="Work overview"><a href="#my-work"><strong>'+mine.length+'</strong><span>My open tasks</span></a><a href="#my-review"><strong>'+reviews.length+'</strong><span>'+(admin?'For my review':'Awaiting review')+'</span></a>'+'<a href="'+url('team-work')+'"><span>Team work & history</span></a>'+'</nav>'+
    '<div class="dashboard-work"><section class="panel" id="my-work"><div class="dashboard-section-heading"><h2>My work</h2>'+button('All work',url('projects'))+'</div>'+
    list(mine.slice(0,5),row,'No open tasks assigned to you.')+
    (mine.length>5?'<p class="meta">Showing 5 of '+mine.length+' open tasks.</p>':'')+
    (ownProjects.length?'<details><summary>My projects ('+ownProjects.length+')</summary>'+list(ownProjects,p=>'<div><a href="'+url('project',{project:p.id})+'">'+esc(p.name)+'</a></div>'+badge(p.status))+'</details>':'')+
    '<a class="dashboard-secondary" href="/content-library/?work=1&amp;assignments=1&amp;staff='+encodeURIComponent(data.actor.id)+'">My assignments →</a></section>'+
    '<section data-worker-updates="reviews" class="panel" id="my-review"><div class="dashboard-section-heading"><h2>'+(admin?'For my review':'Awaiting review')+'</h2>'+button('Open reviews',url('review'))+'</div>'+reviewRowsHtml(reviews.slice(0,5),data)+(reviews.length>5?'<p class="meta">Showing 5 of '+reviews.length+' items.</p>':'')+'</section></div>'+
    teamWorkDashboard(data)+roleTasksPanel(data)+
    '<nav class="dashboard-shortcuts" aria-label="Workspace shortcuts">'+button('Content library',url('library'))+button('Browse originals',url('archive'))+button('Work calendar',url('calendar'))+'</nav>';
}
