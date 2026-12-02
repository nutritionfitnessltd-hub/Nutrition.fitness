import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {JSDOM,VirtualConsole} from 'jsdom';

const script=(await readFile(new URL('../client/social-upload.mjs',import.meta.url),'utf8')).replace("import {put} from '@vercel/blob/client';",'const put=window.fixturePut;');
async function run({denied=false}={}){
 const dom=new JSDOM('<section data-social-upload data-revision="3" data-count="0" data-prefix="fixture/" data-url="/content-library/?work=1&amp;studio=social&amp;id=fixture"><input type="file"><button>Upload</button><progress hidden></progress><p role="status"></p></section>',{url:'https://fixture.test',runScripts:'outside-only',virtualConsole:new VirtualConsole()}),w=dom.window,calls=[];
 let finish;const finished=new Promise(resolve=>finish=resolve);w.AbortSignal=AbortSignal;
 w.fixturePut=async(path,file,options)=>{calls.push({put:path,bytes:file.size,options});options.onUploadProgress({percentage:100});return {pathname:path};};
 w.fetch=async(url,options)=>{const body=JSON.parse(options.body);calls.push({url,options,body});if(body.action==='social-file-token')return new Response(JSON.stringify(denied?{error:'Session expired'}:{clientToken:'vercel_blob_client_fixture_scoped'}),{status:denied?401:200,headers:{'Content-Type':'application/json'}});if(body.action==='social-file-save'){queueMicrotask(finish);return new Response(JSON.stringify({saved:true,revision:4}),{headers:{'Content-Type':'application/json'}});}assert.fail('Unexpected request');};
 const file=new w.File([new Uint8Array(6*1024*1024)],'reel.mp4',{type:'video/mp4'});Object.defineProperty(w.document.querySelector('input'),'files',{value:[file]});
 w.eval(script);w.document.querySelector('button').click();if(denied){for(let i=0;i<50&&w.document.querySelector('button').disabled;i++)await new Promise(r=>setTimeout(r,5));}else {await finished;await new Promise(r=>setTimeout(r,0));}
 return {w,calls,dom};
}
test('large reel requests a scoped token, uploads privately in parts and attaches only after upload',async()=>{
 const {w,calls,dom}=await run();assert.equal(calls.length,3);assert.equal(calls[0].body.action,'social-file-token');assert.equal(calls[0].body.multipart,true);assert.equal(calls[0].options.credentials,'same-origin');assert.equal(calls[1].options.token,'vercel_blob_client_fixture_scoped');assert.equal(calls[1].options.access,'private');assert.equal(calls[1].options.multipart,true);assert.equal(calls[2].body.action,'social-file-save');assert.equal(calls[2].body.revision,3);assert.equal(calls[2].body.pathname,calls[1].put);assert.match(w.document.querySelector('[role=status]').textContent,/Assets saved/);dom.window.close();
});
test('expired session gives a useful sign-in message and never uploads or attaches the reel',async()=>{
 const {w,calls,dom}=await run({denied:true});assert.equal(calls.length,1);assert.match(w.document.querySelector('[role=status]').textContent,/session has expired/);assert.equal(w.document.querySelector('button').disabled,false);dom.window.close();
});
