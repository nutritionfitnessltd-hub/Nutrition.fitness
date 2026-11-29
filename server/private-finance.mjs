import {latestUsdGbp} from './finance-fx.mjs';
import {randomUUID} from 'node:crypto';
import {HttpError} from './platform.mjs';
import {canUseFinance} from './finance-access.mjs';
import {validateScenario} from '../public/finance-math.mjs';
export {canUseFinance} from './finance-access.mjs';
const table='/rest/v1/nufi_private_finance_scenarios';
export function financeAuthorized(actor,params=new URLSearchParams()){
 if(!canUseFinance(actor)||params.has('accountPreview'))throw new HttpError(403,'Finance is private to James and Kasia.');
}
const uuid=value=>/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value||'');
function sameOrigin(req){const origin=req.headers?.origin,host=req.headers?.host;if(!origin||!host)throw new HttpError(403,'Open Finance in the app before saving.');try{if(new URL(origin).host!==host)throw Error();}catch{throw new HttpError(403,'Open Finance in the app before saving.');}}
export async function financeRequest(req,res,{actor,api,params,fetcher=fetch}){
 financeAuthorized(actor,params);res.setHeader('Cache-Control','private, no-store, max-age=0');res.setHeader('X-Robots-Tag','noindex, nofollow');res.setHeader('Referrer-Policy','no-referrer');
 if(req.method==='GET'&&!['json','fx'].includes(params.get('format')))return false;
 res.setHeader('Content-Type','application/json; charset=utf-8');
 try{
  if(req.method==='GET'&&params.get('format')==='fx'){const rate=await latestUsdGbp(fetcher);res.statusCode=200;res.end(JSON.stringify(rate));return true;}
  if(req.method==='GET'){const rows=await api(table+'?select=id,name,payload,revision,updated_at&order=updated_at.desc&limit=100',{service:true});res.statusCode=200;res.end(JSON.stringify({scenarios:rows}));return true;}
  if(req.method!=='POST')throw new HttpError(405,'Use GET or POST.');sameOrigin(req);
  const f=typeof req.body==='string'?JSON.parse(req.body):req.body;
  if(!f||Buffer.byteLength(JSON.stringify(f))>100000)throw new HttpError(400,'Choose a smaller scenario.');
  if(!['finance-save','finance-delete'].includes(f.action))throw new HttpError(400,'Choose a finance action.');
  if(f.id&&!uuid(f.id)||!Number.isSafeInteger(f.revision)||f.revision<0)throw new HttpError(400,'Reopen the saved scenario.');
  if(f.action==='finance-delete'){
   if(!uuid(f.id)||f.revision<1)throw new HttpError(400,'Choose a saved scenario.');const rows=await api(table+'?id=eq.'+f.id+'&revision=eq.'+f.revision,{service:true,method:'DELETE',headers:{Prefer:'return=representation'},payload:undefined});if(!rows.length)throw new HttpError(409,'This scenario changed. Reload it before deleting.');res.statusCode=200;res.end(JSON.stringify({deleted:true}));return true;
  }
  if(typeof f.name!=='string'||!f.name.trim()||f.name.trim().length>100)throw new HttpError(400,'Give the scenario a name.');
  try{validateScenario(f.scenario);}catch(e){throw new HttpError(400,e.message);}
  const id=f.id||randomUUID(),payload={name:f.name.trim(),payload:f.scenario,updated_by:actor.id,updated_at:new Date().toISOString(),revision:f.revision+1};let rows;
  if(f.revision===0){if(f.id)throw new HttpError(400,'Use Save as new for a new scenario.');rows=await api(table,{service:true,method:'POST',headers:{Prefer:'return=representation'},payload:{id,...payload}});}
  else{if(!uuid(f.id))throw new HttpError(400,'Choose a saved scenario.');rows=await api(table+'?id=eq.'+id+'&revision=eq.'+f.revision,{service:true,method:'PATCH',headers:{Prefer:'return=representation'},payload});}
  if(!rows.length)throw new HttpError(409,'Kasia or James saved a newer version. Reload it or save your changes as a new scenario.');res.statusCode=200;res.end(JSON.stringify({scenario:rows[0]}));return true;
 }catch(e){res.statusCode=e instanceof HttpError?e.status:503;res.end(JSON.stringify({error:e instanceof HttpError?e.message:'Finance could not save or load. Please retry.'}));return true;}
}
export function financePage(){return '<link rel="stylesheet" href="/private-finance.css"><div id="finance-app" class="finance-app"><div class="finance-heading"><div><span class="finance-eyebrow">PRIVATE · JAMES &amp; KASIA</span><h1>How many customers?</h1><p>Work back from the business and life you want.</p></div><span class="finance-lock" aria-label="Private finance">🔒 Private finance</span></div><p role="status">Loading your planner…</p></div><script type="module" src="/private-finance.js"></script>';}

