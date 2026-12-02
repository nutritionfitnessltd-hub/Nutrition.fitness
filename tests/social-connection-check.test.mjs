import test from 'node:test';
import assert from 'node:assert/strict';
import {ensureSocialConnection} from '../server/social-delivery.mjs';
import {sealGhlToken} from '../server/newsletter-sync.mjs';
const env={NUFI_GHL_SEAL_KEY:'a'.repeat(64)},token='fixture-social-private-token';
function fixture(){let connection;const api=async(path,o={})=>{
 if(o.payload){connection=o.payload.payload;return [];}
 if(path.includes('private:ghl-social-sync'))return connection?[{payload:connection}]:[];
 if(path.includes('private:ghl-newsletter-sync'))return [{payload:{enabled:true,sealedToken:sealGhlToken(token,env)}}];
 return [];
 };return {api,current:()=>connection};}
test('server reuses the saved token for a read-only GHL account check, without creating posts',async()=>{
 const f=fixture();let calls=0;const fetcher=async(url,options)=>{calls++;assert.match(url,/\/accounts$/);assert.equal(options.method,'GET');assert.equal(options.headers.Authorization,'Bearer '+token);return new Response(JSON.stringify({results:{accounts:[{id:'fixture-account',platform:'instagram'}]}}),{headers:{'Content-Type':'application/json'}});};
 const c=await ensureSocialConnection(f.api,env,fetcher);assert.equal(c.enabled,true);assert.ok(c.sealedToken);assert.equal(c.detail,'Connected account access verified.');
 await ensureSocialConnection(f.api,env,fetcher);assert.equal(calls,1);
});
test('missing Social Planner permission stays disconnected and reports the HTTP status safely',async()=>{
 const f=fixture();let calls=0;const fetcher=async()=>{calls++;return new Response('{}',{status:403,headers:{'Content-Type':'application/json'}});};
 const c=await ensureSocialConnection(f.api,env,fetcher);assert.equal(c.enabled,false);assert.match(c.detail,/HTTP 403/);assert.ok(!JSON.stringify(c).includes(token));
 await ensureSocialConnection(f.api,env,fetcher);assert.equal(calls,1);
});
test('legacy private integrations are tested read-only and retain their working API version',async()=>{
 const f=fixture(),versions=[];const fetcher=async(url,o)=>{versions.push(o.headers.Version);assert.equal(o.method,'GET');return o.headers.Version==='v3'?new Response(JSON.stringify({message:'Invalid version'}),{status:401}):new Response(JSON.stringify({results:{accounts:[{id:'fixture-account'}]}}));};
 const c=await ensureSocialConnection(f.api,env,fetcher);assert.equal(c.enabled,true);assert.equal(c.apiVersion,'2021-07-28');assert.deepEqual(versions,['v3','2021-07-28']);
});
test('GHL scope diagnostics are preserved without disclosing the saved token',async()=>{
 const f=fixture();const c=await ensureSocialConnection(f.api,env,async()=>new Response(JSON.stringify({message:'Token '+token+' lacks socialplanner/account.readonly'}),{status:401}));
 assert.equal(c.enabled,false);assert.match(c.detail,/socialplanner\/account.readonly/);assert.ok(!c.detail.includes(token));assert.equal(c.lastCheckVersion,2);
});
