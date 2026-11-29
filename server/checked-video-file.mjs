// Shared, side-effect-free identity check for saved course video exports.
export function checkedVideo(record,sha){
 const files=record.fields?.production?.files;
 return Array.isArray(files)?files.find(f=>{
  if(!f||!(f.bytes>0)||! /^[a-f0-9]{64}$/.test(f.sha256||'')||(sha&&sha!==f.sha256))return false;
  try{const u=new URL(f.url);return u.protocol==='https:'&&!u.username&&!u.password&&u.hostname==='nutritionfitness.sharepoint.com'&&/\.mp4(?:$|\?)/i.test(u.href);}catch{return false;}
 }):undefined;
}
