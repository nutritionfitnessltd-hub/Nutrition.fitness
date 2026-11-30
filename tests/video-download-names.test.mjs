import test from 'node:test';
import assert from 'node:assert/strict';
import {Writable} from 'node:stream';
import {productionVideoSource} from '../server/production-video.mjs';
class Sink extends Writable{constructor(){super();this.headers={};this.bytes=0;}setHeader(k,v){this.headers[k]=v;}_write(c,e,done){this.bytes+=c.length;done();}}
test('private playback exposes a safe readable download filename on GET and HEAD',async()=>{
 for(const method of ['GET','HEAD']){const sha='a'.repeat(64),record={id:'video',kind:'asset',revision:3,title:'TRX Row',fields:{production:{files:[{name:"TRX Row – Beginner's.mp4",url:'https://nutritionfitness.sharepoint.com/sites/Nutrition.fitness/Shared%20Documents/Content%20Library/Exercises/TRX%20Row/TRX%20Row.mp4',bytes:10,sha256:sha}]}}},data={actor:{role:'admin'},byId:new Map([['video',record]])},res=new Sink();await productionVideoSource({method,headers:{}},res,new URLSearchParams({id:'video',sha,revision:'3'}),data,{BLOB_READ_WRITE_TOKEN:'fixture'},async()=>({stream:new Response('0123456789').body,headers:new Headers()}),async()=>({size:10,url:'https://fixture.private.blob.vercel-storage.com/video.mp4'}));assert.equal(res.statusCode,200);assert.equal(res.headers['Content-Disposition'],"inline; filename*=UTF-8''TRX%20Row%20%E2%80%93%20Beginner%27s.mp4");assert.equal(res.bytes,method==='GET'?10:0);assert.equal(res.headers['Cache-Control'],'private, no-store');}
});

