import test from 'node:test';
import assert from 'node:assert/strict';
import {defaultScenario,taxDefaults,personalTax,corporationTax,calculate,personalTakeHome,validateScenario} from '../public/finance-math.mjs';
import {canUseFinance} from '../server/finance-access.mjs';
import {financeRequest} from '../server/private-finance.mjs';
const close=(a,b)=>assert.ok(Math.abs(a-b)<0.02,`${a} != ${b}`);
test('HMRC dividend example, allowance taper and additional income tax bands',()=>{
 const x=personalTax(29570,3000);close(x.incomeTax,3400);close(x.dividendTax,268.75);
 close(personalTax(100000,0).total,27432);close(personalTax(125140,0).total,42516);close(personalTax(150000,0).total,53703);
 close(personalTax(50000,10000).dividendTax,3396.25);
 const p={salary:0,otherIncome:100000,otherDividends:0,ni:true};close(personalTakeHome(p,1000,taxDefaults).net,621.25);
});
test('corporation tax has marginal relief and associated company thresholds',()=>{
 close(corporationTax(-1000,taxDefaults),0);close(corporationTax(50000,taxDefaults),9500);close(corporationTax(100000,taxDefaults),22750);close(corporationTax(250000,taxDefaults),62500);close(corporationTax(25000,{...taxDefaults,associatedCompanies:1}),4750);close(corporationTax(125000,{...taxDefaults,associatedCompanies:1}),31250);
});
test('business inverse funds the target with both revenue streams and salaries',()=>{
 const s=defaultScenario(),r=calculate(s);assert.equal(r.error,undefined);close(r.afterTax,5000);close(r.retained,1000);close(r.people[0].dividends,24000);assert.ok(r.subscribers>0&&r.orders>0);close(r.people[0].net,34043.75);close(r.revenue,r.gross-(r.subscribers*(r.subscriptionUnit.gross-r.subscriptionUnit.sales)+r.orders*(r.productUnit.gross-r.productUnit.sales)));
});
test('both personal targets are met at actual dividend shares, including unequal targets',()=>{
 const s=defaultScenario();s.mode='personal';s.people[0].target=4000;s.people[1].target=2500;s.people[0].share=60;s.people[1].share=40;const r=calculate(s);assert.equal(r.error,undefined);assert.ok(r.people[0].net/12>=3999.99);assert.ok(r.people[1].net/12>=2499.99);close(r.retained,s.retained);close(r.people[0].dividends/r.people[1].dividends,1.5);
 s.people[0].share=0;s.people[1].share=100;assert.match(calculate(s).error,/cannot be reached/);
});
test('VAT input recovery is removed from costs only once; non-registration keeps gross costs',()=>{
 const s=defaultScenario();s.subscriptionShare=100;s.subscriptions=[{name:'Plan',price:120,weight:1,vat:20,refunds:0,cost:12,costVat:20,reclaim:100}];let r=calculate(s);close(r.subscriptionUnit.sales,100);close(r.subscriptionUnit.cost,10);close(r.subscriptionUnit.vat,18);
 s.vatRegistered=false;r=calculate(s);close(r.subscriptionUnit.sales,120);close(r.subscriptionUnit.cost,12);close(r.subscriptionUnit.vat,0);assert.ok(r.warnings.some(w=>w.includes('VAT registration')));
});
test('product-only sales exclude subscriber growth, CAC excludes subscriber overlap',()=>{
 const s=defaultScenario();s.subscriptionShare=0;let r=calculate(s);close(r.newSubscribers,0);close(r.unique,r.buyers);s.subscriptionShare=75;s.adMode='cac';s.crossBuyer=100;r=calculate(s);close(r.ads,r.acquisitions*s.cac);close(r.unique,r.subscribers+r.buyers-Math.min(r.subscribers,r.buyers));close(r.newBuyers,Math.max(0,r.buyers-r.subscribers)*.3);
});
test('advertising VAT is recoverable only when registered and cost recovery is selected',()=>{
 const s=defaultScenario();s.adVat=20;s.adReclaim=100;let r=calculate(s);close(r.ads,1000/1.2);s.adReclaim=0;r=calculate(s);close(r.ads,1000);s.adReclaim=100;s.vatRegistered=false;r=calculate(s);close(r.ads,1000);
});
test('loss making unit economics and malformed inputs are not presented as a successful target',()=>{
 const s=defaultScenario();s.subscriptions[0].cost=500;s.products[0].cost=500;assert.match(calculate(s).error,/cannot fund/);s.people[1].share=20;assert.throws(()=>calculate(s),/total 100/);s.people[1].share=50;s.tax.ctUpper=10;assert.throws(()=>validateScenario(s),/threshold/);
});
const james={role:'admin',id:'a585991d-da4e-45c9-8353-5b8af54dccf3'},kasia={role:'staff',id:'c49c4a33-4b1f-4f34-aee5-70acf30141aa'};
test('identity checks deny other admins, AI workers and account previews, before any read',async()=>{
 for(const actor of [james,kasia])assert.equal(canUseFinance(actor),true);
 for(const actor of [{role:'admin',id:'other'},{role:'staff',id:'f364e1e4-e59e-4246-98ca-b9bc10039fa8'}, {...james,financePreview:true},{...kasia,role:'worker'}]){
  assert.equal(canUseFinance(actor),false);let reads=0;await assert.rejects(()=>financeRequest({method:'GET'},{setHeader(){}},{actor,params:new URLSearchParams({format:'json'}),api:async()=>{reads++;return []}}),e=>e.status===403);assert.equal(reads,0);
 }
 await assert.rejects(()=>financeRequest({method:'GET'},{setHeader(){}},{actor:james,params:new URLSearchParams({accountPreview:'preview'}),api:async()=>{throw Error('must not read');}}),e=>e.status===403);
});
function response(){return {headers:{},setHeader(k,v){this.headers[k]=v;},end(body){this.body=JSON.parse(body);}};}
test('private saves are origin-checked and revision-guarded; no shared library writes',async()=>{
 const paths=[],params=new URLSearchParams({format:'json'}),id='00000000-0000-4000-8000-000000000001';let stored;
 const api=async(path,o)=>{paths.push(path);assert.ok(path.startsWith('/rest/v1/nufi_private_finance_scenarios'));assert.equal(o.service,true);if(o.method==='POST'){stored={...o.payload,id};return [stored];}if(o.method==='PATCH'){if(!path.includes('revision=eq.'+stored.revision))return [];stored={...stored,...o.payload};return [stored];}return [stored];};
 const req={method:'POST',headers:{origin:'https://team.nutrition.fitness',host:'team.nutrition.fitness'},body:{action:'finance-save',name:'Private target',revision:0,scenario:defaultScenario()}};let res=response();await financeRequest(req,res,{actor:kasia,params,api});assert.equal(res.statusCode,200);assert.equal(res.headers['Cache-Control'],'private, no-store, max-age=0');
 res=response();await financeRequest({...req,headers:{origin:'https://evil.test',host:'team.nutrition.fitness'}},res,{actor:james,params,api});assert.equal(res.statusCode,403);assert.equal(paths.length,1);
 res=response();await financeRequest({...req,body:{...req.body,id,revision:1}},res,{actor:james,params,api});assert.equal(res.statusCode,200);res=response();await financeRequest({...req,body:{...req.body,id,revision:1}},res,{actor:kasia,params,api});assert.equal(res.statusCode,409);
});

