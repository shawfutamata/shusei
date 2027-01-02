/** 会員UIのスクロールは本文だけ。モバイルの動的な表示領域に合わせて下ナビを固定する。 */
export function scrollBoardToTop(behavior:ScrollBehavior='smooth'){
 const shell=document.querySelector<HTMLElement>('.app-shell');
 if(shell)shell.scrollTo({top:0,behavior});
 else window.scrollTo({top:0,behavior});
}
export function watchBoardViewport(){
 const root=document.documentElement;
 const body=document.body;
 let frame=0;
 function measure(){
   cancelAnimationFrame(frame);
   frame=requestAnimationFrame(()=>{
     const vv=window.visualViewport;
     // ピンチ拡大時は表示領域への強制追従を止め、ブラウザ本来の拡大・移動を尊重。
     const normal=!vv||Math.abs(vv.scale-1)<0.02;
     const height=normal&&vv?vv.height:window.innerHeight;
     const top=normal&&vv?vv.offsetTop:0;
     root.style.setProperty('--board-height',Math.round(height*100)/100+'px');
     root.style.setProperty('--board-top',Math.round(top*100)/100+'px');
     root.style.setProperty('--board-occluded',Math.max(0,window.innerHeight-height-top)+'px');
   });
 }
 root.classList.add('tasuki-board-mounted');body.classList.add('tasuki-board-mounted');measure();
 window.addEventListener('resize',measure);window.addEventListener('orientationchange',measure);
 window.visualViewport?.addEventListener('resize',measure);window.visualViewport?.addEventListener('scroll',measure);
 return ()=>{
   cancelAnimationFrame(frame);root.classList.remove('tasuki-board-mounted');body.classList.remove('tasuki-board-mounted');
   for(const p of ['--board-height','--board-top','--board-occluded'])root.style.removeProperty(p);
   window.removeEventListener('resize',measure);window.removeEventListener('orientationchange',measure);
   window.visualViewport?.removeEventListener('resize',measure);window.visualViewport?.removeEventListener('scroll',measure);
 };
}
