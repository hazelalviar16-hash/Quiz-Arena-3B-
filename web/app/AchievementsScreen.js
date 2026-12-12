'use client';
import {useEffect,useState} from 'react';
import './achievements.css';

// Display info for each badge. The ids match badgeNames in page.js.
const META={
  'first-win':{name:'First Win',target:1,hint:'Score points in any game.',doneText:'You scored points in a game.'},
  streak:{name:'Streak',target:3,hint:'Play 3 days in a row.',doneText:'You played 3 days in a row.'},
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

export default function AchievementsScreen({badges,unlocked,history,streak,accuracy,img,icon}){
  const [filter,setFilter]=useState('all');
  const [fresh,setFresh]=useState([]);

  const ids=[...ORDER.filter(id=>badges.includes(id)),...badges.filter(id=>!ORDER.includes(id))]
    .sort((a,b)=>COMING_SOON.has(a)-COMING_SOON.has(b));
  const rows=ids.map(id=>{
    const meta=META[id]||{name:id.replaceAll('-',' '),target:1,hint:'',doneText:''};
    const soon=COMING_SOON.has(id);
    const done=!soon&&!!unlocked(id);
    const raw=soon?0:progressOf(id,{history,streak,accuracy});
    return {id,...meta,soon,done,progress:done?meta.target:Math.max(0,Math.min(raw,meta.target))};
  });

  const doneKey=rows.filter(r=>r.done).map(r=>r.id).join(',');
  const doneCount=rows.filter(r=>r.done).length;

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

  const shown=rows.filter(r=>filter==='all'?true:filter==='unlocked'?r.done:!r.done);

  return <section className="ach" aria-label="Achievements">
    <div className="ach-top">
      <div className="ach-summary">
        <span className="ach-label"><strong>{doneCount} / {rows.length}</strong> unlocked</span>
        <div className="ach-seg ach-meter" role="progressbar" aria-label="Achievements unlocked" aria-valuemin={0} aria-valuemax={rows.length} aria-valuenow={doneCount}>
          {rows.map((r,n)=><i key={r.id} style={{'--n':n}} className={n<doneCount?'on':''}/>)}
        </div>
      </div>
      <div className="ach-filters" role="group" aria-label="Filter achievements">
        {FILTERS.map(([key,label])=>
          <button type="button" key={key} aria-pressed={filter===key} onClick={()=>setFilter(key)}>
            {label}<span className="ach-n">{key==='all'?rows.length:key==='unlocked'?doneCount:rows.length-doneCount}</span>
          </button>)}
      </div>
    </div>

    <div className="grid three ach-grid">
      {shown.map((r,i)=>{
        const segs=Math.min(r.target,10);
        const filled=Math.round(r.progress/r.target*segs);
        const isNew=fresh.includes(r.id);
        return <article key={r.id} style={{'--i':i}} className={'card badge-card ach-card '+r.id+' '+(r.done?'done':'locked')+(r.soon?' soon':'')+(isNew?' fresh':'')}>
          <div className="ach-head">
            <img className="ach-badge" src={img('badges/'+r.id+(r.done?'':'-locked'))} alt=""/>
            <span className="ach-coin"><img src={icon(r.done?'check':'lock')} alt={r.done?'Unlocked':'Locked'}/></span>
          </div>
          <h3>{r.name}{isNew&&<span className="ach-new">NEW!</span>}</h3>
          <small>{r.soon?'Coming soon':r.done?r.doneText:r.hint}</small>
          {!r.soon&&<div className="ach-prog">
            <div className="ach-seg" role="img" aria-label={r.progress+' of '+r.target}>
              {Array.from({length:segs},(_,n)=><i key={n} style={{'--n':n}} className={n<filled?'on':''}/>)}
            </div>
            {r.target>1&&<span className="ach-count">{r.progress}/{r.target}</span>}
          </div>}
        </article>;
      })}
    </div>
    {!shown.length&&<p className="muted ach-empty">Nothing here yet. Keep playing to earn badges!</p>}
  </section>;
}