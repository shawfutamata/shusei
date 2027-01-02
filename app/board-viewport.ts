/** CSS alone anchors the board to the layout viewport. JS supplies a transient keyboard
 * inset only for an editable, user-focused field; a stale visualViewport cannot shrink
 * the entire app after the keyboard closes or a PWA is resumed. */
const inputTypes=new Set(['text','search','email','url','tel','number','password']);
function editingElement():HTMLElement|null{
 const element=document.activeElement;
 if(element instanceof HTMLTextAreaElement)return element.disabled||element.readOnly?null:element;
 if(element instanceof HTMLInputElement)return element.disabled||element.readOnly||!inputTypes.has(element.type)?null:element;
 return element instanceof HTMLElement&&element.isContentEditable?element:null;
}
function clearInsets(){
 const root=document.documentElement;
 root.classList.remove('tasuki-board-keyboard');
 for(const p of ['--board-height','--board-top','--board-keyboard-top','--board-occluded'])root.style.removeProperty(p);
}
export function scrollBoardToTop(behavior:ScrollBehavior='smooth'){
 // A real page/tab transition closes the keyboard even in iOS where tapping a button
 // may not transfer focus. It must not keep the previous form's viewport inset.
 editingElement()?.blur();clearInsets();
 const shell=document.querySelector<HTMLElement>('.app-shell');
 if(shell)shell.scrollTo({top:0,behavior});
 else window.scrollTo({top:0,behavior});
}
export function watchBoardViewport(){
 const root=document.documentElement;
 const body=document.body;
 const vv=window.visualViewport;
 let frame=0, fieldFrame=0, timers:number[]=[];
 let armed=!!editingElement();
 function cancelPending(){
  cancelAnimationFrame(frame);cancelAnimationFrame(fieldFrame);
  for(const timer of timers)window.clearTimeout(timer);
  timers=[];
 }
 function revealField(field:HTMLElement,top:number,bottom:number){
  // Adjust only the board/modal scroller, never document scrolling. Its layout has
  // been resized to leave the keyboard outside it; a low composer stays reachable.
  fieldFrame=requestAnimationFrame(()=>{
   if(editingElement()!==field||!root.classList.contains('tasuki-board-keyboard'))return;
   const scroll=field.closest<HTMLElement>('.modal-scroll,.app-shell');
   if(!scroll)return;
   const bounds=scroll.getBoundingClientRect(),rect=field.getBoundingClientRect();
   const safeTop=Math.max(top,bounds.top+(scroll.classList.contains('app-shell')?68:0))+8;
   const safeBottom=Math.min(bottom,bounds.bottom)-12;
   if(rect.bottom>safeBottom)scroll.scrollTop+=rect.bottom-safeBottom;
   else if(rect.top<safeTop)scroll.scrollTop-=safeTop-rect.top;
  });
 }
 function measure(){
  cancelAnimationFrame(frame);cancelAnimationFrame(fieldFrame);
  frame=requestAnimationFrame(()=>{
   const field=editingElement(),visual=window.visualViewport;
   if(!armed||!field||!visual||Math.abs(visual.scale-1)>=0.02){clearInsets();return;}
   const layout=Math.max(root.clientHeight,window.innerHeight);
   const top=Math.max(0,visual.offsetTop),bottom=top+visual.height;
   const occluded=Math.max(0,layout-bottom);
   // Browser address-bar resizing and tiny scroll offsets are not a keyboard.
   // If the browser itself resizes the layout viewport, fixed bottom already works.
   if(!Number.isFinite(occluded)||visual.height<=0||occluded<100){clearInsets();return;}
   root.style.setProperty('--board-keyboard-top',Math.round(top*100)/100+'px');
   root.style.setProperty('--board-occluded',Math.round(occluded*100)/100+'px');
   root.classList.add('tasuki-board-keyboard');
   revealField(field,top,bottom);
  });
 }
 function settle(){
  measure();
  // iOS reports the keyboard transition asynchronously. Retest a few times, but
  // never retain a height as the normal board size.
  for(const timer of timers)window.clearTimeout(timer);
  timers=[80,240,480].map(delay=>window.setTimeout(measure,delay));
 }
 function disarm(){armed=false;cancelPending();clearInsets();}
 function focusIn(){armed=!!editingElement();settle();}
 function focusOut(){disarm();}
 function onPointer(event:PointerEvent){
  const target=event.target;
  if(!(target instanceof Element))return;
  if(target.closest('input,textarea,[contenteditable]')){armed=true;settle();}
  else if(target.closest('.bottom-nav,.header-tools,.mobile-brand,.modal-back')){editingElement()?.blur();disarm();}
 }
 function onResume(){disarm();}
 function orientation(){disarm();}
 function visibility(){disarm();}
 // React can remove a focused field without delivering focusout on some engines.
 const observe=new MutationObserver(()=>{
  if(root.classList.contains('tasuki-board-keyboard')&&!editingElement())disarm();
 });
 observe.observe(body,{childList:true,subtree:true});
 root.classList.add('tasuki-board-mounted');body.classList.add('tasuki-board-mounted');clearInsets();measure();
 window.addEventListener('resize',measure);
 window.addEventListener('orientationchange',orientation);
 window.addEventListener('pageshow',onResume);
 window.addEventListener('pagehide',onResume);
 window.addEventListener('blur',onResume);
 document.addEventListener('visibilitychange',visibility);
 document.addEventListener('focusin',focusIn);
 document.addEventListener('focusout',focusOut);
 document.addEventListener('pointerdown',onPointer,true);
 vv?.addEventListener('resize',measure);
 vv?.addEventListener('scroll',measure);
 return ()=>{
  observe.disconnect();disarm();root.classList.remove('tasuki-board-mounted');body.classList.remove('tasuki-board-mounted');
  window.removeEventListener('resize',measure);
  window.removeEventListener('orientationchange',orientation);
  window.removeEventListener('pageshow',onResume);
  window.removeEventListener('pagehide',onResume);
  window.removeEventListener('blur',onResume);
  document.removeEventListener('visibilitychange',visibility);
  document.removeEventListener('focusin',focusIn);
  document.removeEventListener('focusout',focusOut);
  document.removeEventListener('pointerdown',onPointer,true);
  vv?.removeEventListener('resize',measure);vv?.removeEventListener('scroll',measure);
 };
}
