'use client';
import {useEffect} from 'react';
// Visual effects only; never changes React state, timers, scores or input values.
export default function ArcadeMotion(){
 useEffect(()=>{
  const root=document.documentElement, media=window.matchMedia('(prefers-reduced-motion: reduce)');
  const running=new Map();
  const reduced=()=>media.matches||root.classList.contains('qa-solo-reduced');
  const cancel=()=>{for(const a of running.values())a.cancel();running.clear()};
  const play=(el,frames,duration=230)=>{if(!el?.animate||reduced()||!el.isConnected||el.closest('.avatar,.qa3-sprite,.play-mascot,.qa-studio-preview,.player-chip,.qa-account-trigger')||el.querySelector('.avatar,.qa3-sprite'))return;running.get(el)?.cancel();const a=el.animate(frames,{duration,easing:'ease-out'});running.set(el,a);a.onfinish=a.oncancel=()=>{if(running.get(el)===a)running.delete(el)}};
  const pop=el=>play(el,[{scale:'1'},{scale:'1.025'},{scale:'1'}],260);
  const fade=el=>play(el,[{opacity:.65},{opacity:1}],190);
  const slide=el=>play(el,[{opacity:.7,translate:'5px 0'},{opacity:1,translate:'0 0'}],200);
  const observer=new MutationObserver(records=>{
   if(reduced()){cancel();return}
   const changed=new Set();
   for(const r of records){const el=r.target.nodeType===1?r.target:r.target.parentElement;if(!el)continue;
    if(r.type==='attributes'){
     const attr=r.attributeName;
     if(attr==='class'&&el.matches('.la-study-card')&&((r.oldValue||'').includes('la-flipped')!==el.classList.contains('la-flipped')))fade(el);
     if(attr==='fill'&&el.matches('.qa-life-meter svg'))play(el,[{scale:'1',opacity:1},{scale:el.getAttribute('fill')==='none'?'.8':'1.16',opacity:.5},{scale:'1',opacity:1}],350);
     if(attr==='aria-pressed'&&el.matches('.qa-mystery-choices button,.la-rating button')&&el.getAttribute(attr)==='true'&&r.oldValue!=='true')pop(el);
     if(attr==='disabled'&&el.matches('.qa-cabinet-mystery-button')&&!el.disabled)pop(el);
     if(attr==='data-result'&&el.matches('.qa-live-console')){const result=el.getAttribute(attr);if(result==='correct')pop(el.querySelector('.qa-live-feedback-icon'));else if(result==='wrong'||result==='timeout')fade(el.querySelector('.qa-p2-footer'));}
     if(attr==='class'&&el.matches('.choice')&&!((r.oldValue||'').split(/\s+/).includes('correct'))&&el.classList.contains('correct'))pop(el);
     if(attr==='class'&&el.matches('.choice')&&!((r.oldValue||'').split(/\s+/).includes('wrong'))&&el.classList.contains('wrong'))play(el,[{translate:'0 0'},{translate:'-2px 0'},{translate:'2px 0'},{translate:'0 0'}],200);
     
     if(attr==='open'&&el.matches('details[open]'))fade(el.querySelector(':scope > :not(summary)'));
     if(attr==='data-theme')fade(document.querySelector('.qa-global-page-header'));
    }else{
     const metric=el.closest('.qa-p2-stats strong:not(.qa-life-meter),.qa-progress-metric strong,.qa-progress-xp-label,.ea-score-chip');if(metric&&!metric.closest('.qa-p2-clock'))changed.add(metric);
     if(r.type==='childList')for(const n of r.addedNodes){if(n.nodeType!==1)continue;if(n.matches('.qa-settings-grid,.qa-progress-grid,.qa-progress-history-row,.qa-reward-grid,.la-answer,.la-bank-preview,.qa-mystery-choices'))slide(n);}
    }
   }
   for(const el of changed)pop(el);
  });
  observer.observe(root,{subtree:true,childList:true,characterData:true,attributes:true,attributeOldValue:true,attributeFilter:['class','aria-pressed','disabled','fill','open','data-result','data-theme']});
  const onPreference=()=>{if(reduced())cancel()};media.addEventListener?.('change',onPreference);
  return()=>{observer.disconnect();media.removeEventListener?.('change',onPreference);cancel()};
 },[]);
 return null;
}
