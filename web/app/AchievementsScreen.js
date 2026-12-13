'use client';
import {useEffect,useState} from 'react';
import './achievements.css';

// Display info for each badge. The ids match badgeNames in page.js.
const META={
  'first-win':{name:'First Win',target:1,hint:'Score points in any game.',doneText:'You scored points in a game.'},
  streak:{name:'Daily Streak',target:7,hint:'Play 7 days in a row.',doneText:'You played 7 days in a row.'},
  speedster:{name:'Speedster',target:1,hint:'',doneText:''},
  champion:{name:'Champion',target:1,hint:'',doneText:''},
  'perfect-score':{name:'Perfect Score',target:1,hint:'Get every answer right in a game.',doneText:'You got every answer right.'},
  explorer:{name:'Explorer',target:1,hint:'Finish any game.',doneText:'You finished a game.'},
  'quiz-master':{name:'Quiz Master',target:10,hint:'Finish 10 games.',doneText:'You finished 10 games.'},
  'team-player':{name:'Team Player',target:1,hint:'Play a multiplayer game.',doneText:'You played a multiplayer game.'}
};
// Original order, with the two unfinished badges moved to the end.
const ORDER=['first-win','streak','perfect-score','explorer','quiz-master','team-player','speedster','champion'];
// These two need game features that are not built yet.
const COMING_SOON=new Set(['speedster','champion']);
const SEEN_KEY='quiz-arena-seen-badges';
const FILTERS=[['all','All'],['unlocked','Unlocked'],['locked','Locked']];

// Pieces for the "all clear" confetti. Fixed values so server and client render the same markup.
const CONFETTI=Array.from({length:22},(_,n)=>({x:(n*37+11)%96+2,d:(n%7)*.14,c:['var(--yellow)','var(--green,#4caf50)','var(--red)','#fff'][n%4]}));

// Arcade-style score: ticks up one point at a time (jumps straight to the value if motion is reduced).
function useCountUp(target){
  const [v,setV]=useState(0);
  useEffect(()=>{
    if(target<=0){setV(0);return;}
    if(window.matchMedia('(prefers-reduced-motion: reduce)').matches){setV(target);return;}
    let n=0,timer;
    const start=setTimeout(()=>{
      n=1;setV(1);
      if(target>1)timer=setInterval(()=>{n++;setV(n);if(n>=target)clearInterval(timer);},120);
    },400);
    return()=>{clearTimeout(start);clearInterval(timer);};
  },[target]);
  return v;
}

// What to do next, shown when a locked card is clicked.
function popOf(r){
  if(r.soon)return 'Coming soon!';
  const left=r.target-r.progress;
  switch(r.id){
    case 'first-win':return 'Score some points!';
    case 'streak':return left+' more '+(left===1?'day':'days')+' to go!';
    case 'perfect-score':return 'Get all answers right!';
    case 'explorer':return 'Finish a game!';
    case 'quiz-master':return 'Play '+left+' more '+(left===1?'game':'games')+'!';
    case 'team-player':return 'Play multiplayer!';
    default:return 'Locked!';
  }
}
// How much is left, for badges that take more than one step.
function leftOf(r){
  if(r.done||r.soon||r.target<2)return '';
  const left=r.target-r.progress,unit=r.id==='streak'?'day':r.id==='quiz-master'?'game':'step';
  return ' '+left+' '+unit+(left===1?'':'s')+' to go.';
}

// What a screen reader says for a card: name, status and progress together.
function labelOf(r){
  if(r.soon)return r.name+'. Coming soon.';
  if(r.done)return r.name+'. Unlocked. '+r.doneText;
  return r.name+'. Locked. '+r.hint+' Progress: '+r.progress+' of '+r.target+'.';
}

function progressOf(id,{history,streak,accuracy}){
  switch(id){
    case 'first-win':return history.some(r=>r.score>0)?1:0;
    case 'streak':return streak;
    case 'perfect-score':return history.some(r=>accuracy(r)===1)?1:0;
    case 'explorer':return history.length>0?1:0;
    case 'quiz-master':return history.length;
    case 'team-player':return history.some(r=>r.mode==='multiplayer')?1:0;
    default:return 0;
  }
}

export default function AchievementsScreen({badges,unlocked,history,streak,accuracy,img,icon,onPlay}){
  const [filter,setFilter]=useState('all');
  const [fresh,setFresh]=useState([]);
  const [popped,setPopped]=useState(null);   // card showing its pop-up after a tap, click or key press

  useEffect(()=>{
    if(!popped)return;
    const timer=setTimeout(()=>setPopped(null),1400);
    return()=>clearTimeout(timer);
  },[popped]);

  const ids=[...ORDER.filter(id=>badges.includes(id)),...badges.filter(id=>!ORDER.includes(id))]
    .sort((a,b)=>COMING_SOON.has(a)-COMING_SOON.has(b));
  const rows=ids.map(id=>{
    const meta=META[id]||{name:id.replaceAll('-',' '),target:1,hint:'',doneText:''};
    const soon=COMING_SOON.has(id);
    const done=!soon&&!!unlocked(id);
    const raw=soon?0:progressOf(id,{history,streak,accuracy});
    return {id,...meta,soon,done,progress:done?meta.target:Math.max(0,Math.min(raw,meta.target))};
  });

  const available=rows.filter(r=>!r.soon);
  const complete=available.length>0&&available.every(r=>r.done);   // everything that can be earned is earned
  const allDone=rows.length>0&&rows.every(r=>r.done);               // nothing left, not even coming-soon
  const doneKey=rows.filter(r=>r.done).map(r=>r.id).join(',');
  const doneCount=rows.filter(r=>r.done).length;
  const soonRows=rows.filter(r=>r.soon);                            // shown apart and not counted
  // A new player starts with First Win. After that it is the closest badge to unlocking
  // (ignores finished and coming-soon ones; first in order wins ties).
  const newPlayer=doneCount===0;
  const next=(newPlayer&&rows.find(r=>r.id==='first-win'))||rows.filter(r=>!r.done&&!r.soon).reduce((best,r)=>!best||r.progress/r.target>best.progress/best.target?r:best,null);

  const score=useCountUp(doneCount);

  // Mark badges unlocked since the last visit as NEW.
  useEffect(()=>{
    const done=doneKey?doneKey.split(','):[];
    try{
      const raw=localStorage.getItem(SEEN_KEY);
      if(raw===null){localStorage.setItem(SEEN_KEY,JSON.stringify(done));return;}
      const parsed=JSON.parse(raw);
      const seen=Array.isArray(parsed)?parsed:[];
      const added=done.filter(id=>!seen.includes(id));
      setFresh(added);
      if(added.length)localStorage.setItem(SEEN_KEY,JSON.stringify(done));
    }catch{/* storage unavailable: skip the NEW tags */}
  },[doneKey]);

  const celebrate=complete&&fresh.length>0;   // confetti only on the visit where the last badge landed
  const shown=available.filter(r=>filter==='all'?true:filter==='unlocked'?r.done:!r.done);

  const card=(r,i)=>{
        const segs=Math.min(r.target,10);
        const filled=Math.round(r.progress/r.target*segs);
        const isNew=fresh.includes(r.id);
        return <article key={r.id} style={{'--i':i}} className={'card badge-card ach-card '+r.id+' '+(r.done?'done':'locked')+(r.soon?' soon':'')+(isNew?' fresh':'')+(next&&next.id===r.id?' up-next':'')+(popped===r.id?' popped':'')} data-pop={r.done?undefined:popOf(r)} aria-label={labelOf(r)}
          tabIndex={0} onClick={()=>setPopped(r.id)}
          onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();setPopped(r.id);}}}>
          <div className="ach-head">
            <img className="ach-badge" src={img('badges/'+r.id+(r.done?'':'-locked'))} alt=""/>
            <span className="ach-coin"><img src={icon(r.done?'check':'lock')} alt={r.done?'Unlocked':'Locked'}/></span>
          </div>
          <h3>{r.name}{isNew&&<span className="ach-new">NEW!</span>}</h3>
          <small>{r.soon?'Coming soon':r.done?r.doneText:r.hint+leftOf(r)}</small>
          {!r.soon&&<div className="ach-prog">
            <div className="ach-seg" role="img" aria-label={r.progress+' of '+r.target}>
              {Array.from({length:segs},(_,n)=><i key={n} style={{'--n':n}} className={n<filled?'on':''}/>)}
            </div>
            {(r.target>1||!r.done)&&<span className="ach-count">{r.progress}/{r.target}</span>}
          </div>}
        </article>;
      };

  return <section className={'ach'+(complete?' is-clear':'')} aria-label="Achievements">
    {celebrate&&<div className="ach-confetti" aria-hidden="true">
      {CONFETTI.map((p,n)=><i key={n} style={{'--x':p.x+'%','--d':p.d+'s','--c':p.c}}/>)}
    </div>}
    <p className="ach-sr" role="status">{rows.filter(r=>r.id===popped).map(r=>r.name+': '+(r.done?'Unlocked!':popOf(r)))}</p>
    <div className="ach-top">
      <div className={'ach-summary'+(complete?' clear':'')}>
        <div className="ach-total"><strong key={score} className="ach-tick" aria-hidden="true">{score}<span>/{available.length}</span></strong><small>unlocked</small><small className="ach-pct">{available.length?Math.round(doneCount/available.length*100):0}% complete</small></div>
        <div className="ach-sum-main">
          <div className="ach-seg ach-meter" role="progressbar" aria-label="Achievements unlocked" aria-valuemin={0} aria-valuemax={available.length} aria-valuenow={doneCount} aria-valuetext={doneCount+' of '+available.length+' unlocked'}>
            {available.map((r,n)=><i key={r.id} style={{'--n':n}} className={n<doneCount?'on':''}/>)}
          </div>
          <div className="ach-next-row">
          {(complete||next)&&<p className="ach-next">{complete
            ?<><span className="ach-cursor" aria-hidden="true">★</span><b>ALL CLEAR!</b>{allDone?' Every badge unlocked.':' New badges are coming soon.'}</>
            :newPlayer
            ?<><span className="ach-cursor" aria-hidden="true">▶</span>Play your first game to start earning badges</>
            :<><span className="ach-cursor" aria-hidden="true">▶</span>Next up: <b>{next.name}</b>{next.target>1&&<> ({next.progress}/{next.target})</>}</>}</p>}
          {!complete&&next&&onPlay&&<button type="button" className="ach-play" onClick={()=>onPlay(next.id)}>Play now</button>}
          </div>
        </div>
      </div>
      <div className="ach-filters" role="group" aria-label="Filter achievements">
        {FILTERS.map(([key,label])=>
          <button type="button" key={key} aria-pressed={filter===key} onClick={()=>setFilter(key)}>
            {label}<span className="n">{key==='all'?available.length:key==='unlocked'?doneCount:available.length-doneCount}</span>
          </button>)}
      </div>
    </div>

    <div key={filter} className="grid three ach-grid">
      {shown.map(card)}
    </div>
    {filter==='all'&&soonRows.length>0&&<>
      <h3 className="ach-group">Coming soon</h3>
      <div className="grid three ach-grid">{soonRows.map(card)}</div>
    </>}
    {!shown.length&&<p className="muted ach-empty">Nothing here yet. Keep playing to earn badges!</p>}
  </section>;
}