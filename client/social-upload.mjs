import {upload} from '@vercel/blob/client';
const types={jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp',mp4:'video/mp4',webm:'video/webm',pdf:'application/pdf',zip:'application/zip'};
const base64=file=>new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=()=>reject(Error('This file could not be read.'));reader.readAsDataURL(file);});
for(const panel of document.querySelectorAll('[data-social-upload]')){
 const button=panel.querySelector('button'),picker=panel.querySelector('input'),status=panel.querySelector('[role=status]'),progress=panel.querySelector('progress'),pending=new WeakMap(),done=new WeakSet();let revision=Number(panel.dataset.revision),assetCount=Number(panel.dataset.count)||0;
 picker.addEventListener('change',()=>{status.textContent=picker.files.length?picker.files.length+' asset'+(picker.files.length===1?'':'s')+' selected. Ready to upload.':'';button.textContent='Upload assets';});
 const request=async body=>{const r=await fetch(panel.dataset.url,{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(45000)}),result=await r.json().catch(()=>null);if(!r.ok)throw Error(result?.error||'The upload could not be confirmed.');return result;};
 const editor=document.querySelector('[data-social-editor]');editor?.addEventListener('input',()=>editor.dataset.dirty='1');editor?.addEventListener('change',()=>editor.dataset.dirty='1');
 button.addEventListener('click',async()=>{
  if(editor?.dataset.dirty==='1'){status.textContent='Save your caption and post details before uploading assets.';return;}
  const files=[...picker.files];if(!files.length){status.textContent='Choose assets first.';return;}if(files.filter(f=>!done.has(f)).length+assetCount>10||files.some(f=>!types[f.name.split('.').pop().toLowerCase()]||!f.size||f.size>250*1024*1024)){status.textContent='Choose up to 10 supported files, each up to 250 MB.';return;}
  const controls=[...(editor?.elements||[])].filter(e=>!e.disabled);for(const e of controls)e.disabled=true;button.disabled=picker.disabled=true;progress.hidden=false;
  try{for(const file of files){if(done.has(file))continue;const ext=file.name.split('.').pop().toLowerCase();let state=pending.get(file);if(!state){state={pathname:panel.dataset.prefix+crypto.randomUUID()+'.'+ext,uploaded:false};pending.set(file,state);}status.textContent='Uploading '+file.name+'…';progress.removeAttribute('value');
   if(!state.uploaded){if(file.size<=2*1024*1024)await request({action:'social-file-upload',pathname:state.pathname,data:await base64(file),bytes:file.size});else await upload(state.pathname,file,{access:'private',contentType:types[ext],handleUploadUrl:panel.dataset.url,multipart:file.size>5*1024*1024,onUploadProgress:({percentage})=>{progress.value=percentage;status.textContent=file.name+' · '+Math.round(percentage)+'%';}});state.uploaded=true;}
   const saved=await request({action:'social-file-save',pathname:state.pathname,name:file.name,revision});revision=saved.revision;done.add(file);assetCount++;
  }status.textContent='Assets saved. Opening the updated draft…';location.href=panel.dataset.url.replaceAll('&amp;','&');
  }catch(e){status.textContent=e.message+(files.some(file=>done.has(file))?' Completed assets remain saved. Retry the remaining uploads.':' No asset has been attached yet. Retry, or reload the post.');button.textContent='Retry uploads';}finally{for(const e of controls)e.disabled=false;button.disabled=picker.disabled=false;progress.hidden=true;}
 });
}
