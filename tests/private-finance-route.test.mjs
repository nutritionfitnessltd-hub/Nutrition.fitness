import test from 'node:test';
import assert from 'node:assert/strict';
import {handleStudio} from '../server/studio.mjs';
import {studioNavigation} from '../server/studio-navigation.mjs';
const owner={role:'admin',id:'a585991d-da4e-45c9-8353-5b8af54dccf3'},kasia={role:'staff',id:'c49c4a33-4b1f-4f34-aee5-70acf30141aa',name:'Kasia',access:{}};
test('Finance navigation and direct HTML/JSON routes use identity rather than broad admin rights',async()=>{
 for(const actor of [owner,kasia,{role:'admin',id:'another-admin'},{role:'staff',id:'joyce'}, {...kasia,financePreview:true}]){
  const permitted=actor===owner||actor===kasia;assert.equal(studioNavigation('finance',actor).html.includes('studio=finance'),permitted);
  for(const format of ['', 'json']){let calls=0;const res={headers:{},setHeader(k,v){this.headers[k]=v;},end(body){this.body=body;}};await handleStudio({method:'GET',headers:{}},res,{params:new URLSearchParams({studio:'finance',format}),actor,api:async()=>{calls++;return [];},load:async()=>{throw Error('Private Finance must not load the shared library');},env:{}});assert.equal(res.statusCode,permitted?200:403);assert.equal(calls,permitted&&format==='json'?1:0);if(permitted){assert.equal(res.headers['Cache-Control'],'private, no-store, max-age=0');if(format)assert.deepEqual(JSON.parse(res.body),{scenarios:[]});else assert.match(res.body,/id="finance-app"/);}}
 }
});

