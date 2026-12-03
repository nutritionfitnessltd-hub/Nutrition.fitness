// Refresh only the progress view; never reload an unsaved editor or paid POST.
for(const form of document.querySelectorAll('.creative-studio form')){
 const mode=form.elements.namedItem('mode'),media=form.elements.namedItem('media');
 const show=(name,visible)=>{const input=form.elements.namedItem(name);if(input){input.closest('label').hidden=!visible;}};
 const update=()=>{if(mode)show('count',mode.value==='campaign');if(media){const video=media.value==='video';show('images',!video);show('duration',video);show('audio',video);const aspect=form.elements.namedItem('aspect');if(aspect){const square=aspect.querySelector('[value="1:1"]');if(square)square.disabled=video;if(video&&aspect.value==='1:1')aspect.value='9:16';}}};
 mode?.addEventListener('change',update);media?.addEventListener('change',update);update();
 form.addEventListener('submit',()=>{const button=form.querySelector('button.primary');if(button){button.disabled=true;button.textContent='Saving…';}});
}
if(document.querySelector('[data-creative-progress]')){
 let timer;const refresh=()=>{clearTimeout(timer);if(!document.hidden)timer=setTimeout(()=>location.reload(),20000);};
 document.addEventListener('visibilitychange',refresh);refresh();
}
