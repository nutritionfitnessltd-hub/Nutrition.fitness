import test from 'node:test';
import assert from 'node:assert/strict';
import {defaultScenario,staffCost,taxDefaults,calculate} from '../public/finance-math.mjs';
import {financeRequest} from '../server/private-finance.mjs';
const joyce=()=>({name:'Joyce',type:'overseas-va',country:'Philippines',count:1,salary:0,pension:0,currency:'USD',payBasis:'hourly',rate:6,hoursPerWeek:20,weeksPerYear:52,ukNI:false,employerCosts:20,transferFee:2});
const close=(a,b)=>assert.ok(Math.abs(a-b)<0.001,`${a} != ${b}`);
test('USD hourly VA cost annualises weekly hours, converts to GBP and keeps fees separate',()=>{const r=staffCost(joyce(),taxDefaults,.8);close(r.pay,4992);close(r.pay/12,416);close(r.extras/12,28.32);close(r.ni,0);close(r.pension,0);const s=defaultScenario();s.staff=[joyce()];s.fx={mode:'manual',rate:.8,date:''};const result=calculate(s);close(result.afterTax,5000);close(result.staffExtras,28.32);});
test('UK payroll stays backwards-compatible; overseas employer NI is an explicit override',()=>{const old={name:'Employee',count:2,salary:25000,pension:3};const r=staffCost(old,taxDefaults);close(r.pay,50000);close(r.ni,6000);close(r.pension,1500);const va=joyce();va.rate=10;va.hoursPerWeek=40;close(staffCost(va,taxDefaults,.8).ni,0);va.ukNI=true;close(staffCost(va,taxDefaults,.8).ni,1746);});
test('missing FX and impossible hours do not produce misleading cost estimates',()=>{const s=defaultScenario();s.staff=[joyce()];assert.match(calculate(s).error,/Fetch the USD/);s.staff[0].hoursPerWeek=169;assert.throws(()=>calculate(s),/hours/);});
test('rate fetch validates pair/date, caches only public currency data and handles failure',async()=>{
 const now=Date.parse('2026-11-29T12:00:00Z');const {latestUsdGbp}=await import('../server/finance-fx.mjs?valid');let calls=0;const fetcher=async(url,opts)=>{calls++;assert.equal(url,'https://api.frankfurter.dev/v2/rate/USD/GBP');assert.equal(opts.body,undefined);return {ok:true,json:async()=>({base:'USD',quote:'GBP',date:'2026-11-27',rate:.79})};};const r=await latestUsdGbp(fetcher,now);close(r.rate,.79);await latestUsdGbp(fetcher,now+1000);assert.equal(calls,1);
 const failed=await import('../server/finance-fx.mjs?failure');await assert.rejects(()=>failed.latestUsdGbp(async()=>{throw Error('offline')},now),/unavailable/);
 const stale=await import('../server/finance-fx.mjs?stale');await assert.rejects(()=>stale.latestUsdGbp(async()=>({ok:true,json:async()=>({base:'USD',quote:'GBP',date:'2026-10-01',rate:.8})}),now),/out of date/);
});
test('FX route is private and does not read scenarios or forward financial data',async()=>{
 const params=new URLSearchParams({format:'fx'}),res={setHeader(){},end(body){this.body=JSON.parse(body);}},actor={role:'staff',id:'c49c4a33-4b1f-4f34-aee5-70acf30141aa'};let fetches=0;const fetcher=async()=>{fetches++;return {ok:true,json:async()=>({base:'USD',quote:'GBP',date:new Date().toISOString().slice(0,10),rate:.8})}};await financeRequest({method:'GET'},res,{actor,params,api:async()=>{throw Error('No scenario reads');},fetcher});assert.equal(res.statusCode,200);assert.equal(fetches,1);close(res.body.rate,.8);
 await assert.rejects(()=>financeRequest({method:'GET'},res,{actor:{role:'admin',id:'other'},params,fetcher,api:async()=>[]}),e=>e.status===403);
});

