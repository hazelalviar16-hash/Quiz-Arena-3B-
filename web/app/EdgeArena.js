'use client';
import {ArrowIcon} from './NavIconButton';
import JoinEntry from './JoinEntry';
import {HostLobbyHeader, HostRound, PlayerRoster, RoomShare, playerCharacter} from './HostLobby';
import {useCallback,useEffect,useRef,useState} from 'react';
import {saveQuizImages} from './QuizMedia';
import {saveQuizAudio} from './QuizAudio';
import {isPracticeOnly} from './PracticeHandout.mjs';
import './edge-arena.css';
const key='qa-live-player-v1';
function local(k,d=null){try{return JSON.parse(localStorage.getItem(k))??d}catch{return d}}
function save(k,v){localStorage.setItem(k,JSON.stringify(v))}
function playerKey(){let k=local(key);if(!k){k=Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');save(key,k)}return k}
function coordinator(){return process.env.NEXT_PUBLIC_EDGE_COORDINATOR||`${location.protocol}//${location.hostname}:4100`}
async function request(url,body,timeout=8000){const r=await fetch(url,{method:body===undefined?'GET':'POST',headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(timeout),cache:'no-store'});const data=await r.json();if(!r.ok)throw Object.assign(Error(data.error||'Request failed'),{status:r.status});return data}
async function blobURL(dbName,store,id){if(!id)return null;const blob=await new Promise((resolve,reject)=>{const req=indexedDB.open(dbName,1);req.onupgradeneeded=()=>req.result.createObjectStore(store);req.onerror=()=>reject(req.error);req.onsuccess=()=>{const d=req.result;try{const tx=d.transaction(store,'readonly'),r=tx.objectStore(store).get(id);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);tx.oncomplete=()=>d.close();tx.onabort=()=>d.close()}catch(e){d.close();reject(e)}}});if(!blob)throw Error('A quiz media file is missing on this device. Re-upload it before hosting.');return new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.readAsDataURL(blob)})}
const image=id=>blobURL('quiz-arena-media','images',id),audio=id=>blobURL('qa-audio-v1','audio',id);
async function exportQuiz(quiz, questionTime) {
  const questions = await Promise.all(quiz.questions.map(async ([text, choices, answer, metadata]) => {
    const meta = metadata || {};
    const options = {};
    for (const [index, id] of Object.entries(meta.options || {})) options[index] = await image(id);
    return [text, choices, answer, {
      ...meta,
      time: questionTime ?? meta.time,
      image: await image(meta.image),
      audio: await audio(meta.audio),
      options,
    }];
  }));
  const coverImage = quiz.coverImage ? await image(quiz.coverImage) : undefined;
  return {title: quiz.title, subject: quiz.subject, coverImage, questions};
}

async function storePracticeQuiz(quiz) {
  const images = [], audioFiles = [], transfers = [];
  function queue(dataUrl, key, files) {
    if (!dataUrl) return null;
    const id = quiz.id + ':' + key;
    transfers.push(fetch(dataUrl).then(response => response.blob()).then(blob => files.push([id, blob])));
    return id;
  }
  // Keep media out of localStorage so large handouts fit in the same stores as uploaded quizzes.
  const coverImage = queue(quiz.coverImage, 'cover', images);
  const questions = quiz.questions.map(([text, choices, correct, meta], index) => [text, choices, correct, {
    ...meta,
    image: queue(meta.image, 'question:' + index, images),
    audio: queue(meta.audio, 'audio:' + index, audioFiles),
    options: Object.fromEntries((meta.options || []).flatMap((dataUrl, option) => dataUrl
      ? [[option, queue(dataUrl, 'option:' + index + ':' + option, images)]]
      : [])),
  }]);
  await Promise.all(transfers);
  await Promise.all([saveQuizImages(images), saveQuizAudio(audioFiles)]);
  return {...quiz, coverImage, questions, practiceOnly: true};
}
const distance=(a,b)=>{const rad=Math.PI/180,dLat=(a.lat-b.lat)*rad,dLon=(a.lon-b.lon)*rad;return 6371000*2*Math.asin(Math.min(1,Math.sqrt(Math.sin(dLat/2)**2+Math.cos(a.lat*rad)*Math.cos(b.lat*rad)*Math.sin(dLon/2)**2)))};
function locate(){return new Promise(resolve=>{if(!navigator.geolocation||!window.isSecureContext)return resolve(null);navigator.geolocation.getCurrentPosition(p=>resolve({lat:p.coords.latitude,lon:p.coords.longitude,accuracy:p.coords.accuracy}),()=>resolve(null),{timeout:5000,maximumAge:0,enableHighAccuracy:true})})}
async function probe(n,code){try{const samples=[];for(let i=0;i<3;i++){const t=performance.now(),h=await request(n.url+'/health?room='+code);if(!h.ready||h.node!==n.id)throw Error('Not ready');samples.push(performance.now()-t)}return {...n,ms:Math.round(samples.sort((a,b)=>a-b)[1]*10)/10}}catch{return {...n,ms:null}}}
function ArtIcon({name}){return <img className="ea-icon" src={'/assets/icons/'+name+'.png'} alt="" aria-hidden="true"/>}
function Banner({title,sub,Pixel}){return <div className="mp-marquee mp-lit"><div className="ea-kicker"><ArtIcon name="wifi"/> EDGE ARENA</div><Pixel text={title}/><p className="qa-lobby-subtitle">{sub}</p></div>}
function PanelTitle({icon,children}){return <h3 className="ea-panel-title"><ArtIcon name={icon}/>{children}</h3>}
function NodeTiles({nodes=[],assigned}){return <div className="ea-node-list">{nodes.map(n=><div className={'ea-node-tile'+(n.id===assigned?' ea-node-selected':'')} key={n.id}><div className="ea-node-top"><ArtIcon name={n.id===assigned?'lock':'wifi'}/><strong>Node {n.id}</strong></div><span>{n.ms===null?'Unavailable':n.ms===undefined?'Quiz cached':`${n.ms} ms`}{n.distance!=null?` · ${Math.round(n.distance)} m`:''}</span>{n.id===assigned&&<small>Assigned · locked</small>}</div>)}</div>}

function Rankings({rows=[], Avatar=null, currentPlayerId=null}){
  if(!rows.length)return <div className="ea-ranking"><p>No players yet.</p></div>;
  return <div className="ea-ranking" role="list">
    {rows.map((p,i)=>{
      const isMe=Boolean(currentPlayerId&&p.player===currentPlayerId);
      const char=p.avatar||playerCharacter(p.player||p.name||String(i));
      return <div className={'ea-lb-row'+(isMe?' ea-lb-self':'')} role="listitem" key={p.player||i}>
        <span className="ea-lb-rank">{i+1}.</span>
        {Avatar&&<span className="ea-lb-avatar" aria-hidden="true"><Avatar chosen={char} small transparent/></span>}
        <span className="ea-lb-name">{p.name}{isMe?' (You)':''}</span>
        <strong className="ea-lb-score">{p.score} pts</strong>
      </div>;
    })}
  </div>;
}

function csvCell(value){let v=String(value??'');if(/^[=+@\-\t\r]/.test(v))v="'"+v;return '"'+v.replace(/"/g,'""')+'"'}
function exportResults(view){const rows=[['Player','Node','Score','Submitted answers','Total questions'],...(view.submissions||[]).map(p=>[p.name,p.node,p.score,Object.keys(p.answers||{}).length,view.total])];const url=URL.createObjectURL(new Blob([rows.map(r=>r.map(csvCell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='quiz-arena-'+view.code+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
function usePoll(fn,enabled,ms=1000){const f=useRef(fn);f.current=fn;useEffect(()=>{if(!enabled)return;let active=true,t;const loop=async()=>{try{await f.current(()=>active)}finally{if(active)t=setTimeout(loop,ms)}};loop();return()=>{active=false;clearTimeout(t)}},[enabled,ms])}
function mergeView(prev,next){if(!prev||next.stage>prev.stage)return next;if(next.stage<prev.stage)return prev;return {...next,question:next.questionUnchanged?prev.question:next.question,answered:prev.answered||next.answered,answer:next.answer||prev.answer,solution:next.solution??prev.solution??null,score:next.score===null?null:Math.max(prev.score??0,next.score)}}
function useClock(active=true){const [now,setNow]=useState(0);useEffect(()=>{if(!active)return;setNow(Date.now());const t=setInterval(()=>setNow(Date.now()),250);return()=>clearInterval(t)},[active]);return now}
const noPlayers = [];

export function EdgeHost({quiz,rules,user,Avatar,dark,onBack,hostProgress}){
const [session,setSession]=useState(null),[view,setView]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[base,setBase]=useState(''),[origin,setOrigin]=useState('');
const mounted=useRef(false),initialAttempt=useRef(false),inFlight=useRef(false),reuseRoom=useRef(true);
const phase = view?.phase;
const isLive = Boolean(phase && phase !== 'lobby' && phase !== 'results');
const now = useClock(isLive);

const prepare=useCallback(async endpoint=>{
  if(inFlight.current)return;
  inFlight.current=true;
  setBusy(true);
  setError('');
  try{
    if (isPracticeOnly(quiz)) throw Error('Practice copies cannot be hosted.');
    const saved=reuseRoom.current?local('qa-live-host'):null;
    const selectedMode=rules?.mode||'casual';
    const roomRules=saved?.rules;
    const sameRules=roomRules?.questionTime===rules?.questionTime&&(roomRules?.mode||'casual')===selectedMode&&(selectedMode==='official'||(
      (roomRules?.leaderboard!==false)===(rules?.leaderboard!==false)&&
      ['multiplier','survival','mystery'].every(rule=>Boolean(roomRules?.[rule])===Boolean(rules?.[rule]))
    ));
    if(saved?.quizId===quiz.id&&saved.title===quiz.title&&saved.total===quiz.questions.length&&sameRules){
      try{
        const current=await request(endpoint+'/host/state',{code:saved.code,hostToken:saved.hostToken});
        if(mounted.current){setSession(saved);setView(current)}
        return;
      }catch(error){
        if(error.status!==404&&error.status!==403)throw error;
      }
    }
    const packaged=await exportQuiz(quiz,rules?.questionTime);
    if(!mounted.current)return;
    const created=await request(endpoint+'/rooms',{quiz:packaged,host:user.name,rules});
    if(!mounted.current)return;
    const current={...created,quizId:quiz.id,rules:{...created.rules,questionTime:created.rules?.questionTime??rules?.questionTime}};
    setSession(current);
    setView(current);
    try{save('qa-live-host',current)}catch{}
  }catch(error){
    if(mounted.current)setError(error.message+' — Check that the local room service is running.');
  }finally{
    inFlight.current=false;
    if(mounted.current)setBusy(false);
  }
},[quiz,rules,user.name]);

useEffect(()=>{
  mounted.current=true;
  if(!initialAttempt.current){
    initialAttempt.current=true;
    const endpoint=coordinator();
    setBase(endpoint);
    setOrigin(location.origin);
    prepare(endpoint);
  }
  return()=>{mounted.current=false};
},[prepare]);

function createAnother(){
  reuseRoom.current=false;
  setSession(null);
  setView(null);
  prepare(base);
}
usePoll(async alive=>{try{const v=await request(base+'/host/state',{code:session.code,hostToken:session.hostToken});if(alive()){setView(old=>old&&(old.stage>v.stage||old.serverNow>v.serverNow)?old:v)}}catch(e){if(alive())setError(e.message)}},!!session&&!!base,1200);
async function advance(){setBusy(true);setError('');try{const v=await request(base+'/host/advance',{code:session.code,hostToken:session.hostToken,stage:view?.stage??-1});setView(old=>old?.serverNow>v.serverNow?old:{...old,...v})}catch(e){setError(e.message)}finally{setBusy(false)}}
async function control(route,extra={}){setBusy(true);setError('');try{const result=await request(base+route,{code:session.code,hostToken:session.hostToken,...extra});if(result.phase)setView(old=>old?.serverNow>result.serverNow?old:{...old,...result});const v=await request(base+'/host/state',{code:session.code,hostToken:session.hostToken});setView(old=>old?.serverNow>v.serverNow?old:v)}catch(e){setError(e.message)}finally{setBusy(false)}}
const players = view?.submissions || noPlayers;
const shareOrigin = (view?.webUrl || session?.webUrl || origin).replace(/\/$/, '');
const sharing = session && shareOrigin ? {
  code: String(session.code),
  entryUrl: shareOrigin,
  link: shareOrigin + '/?room=' + session.code,
  qr: base + '/qr?room=' + session.code + '&web=' + encodeURIComponent(shareOrigin + '/'),
  localOnly: /^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(shareOrigin),
} : null;
const resultsTitle = view?.rules?.mode === 'official' ? 'Private submission tracking' : 'Class results';

return <section className="host-lobby ea">
  <HostLobbyHeader title={quiz.title} dark={dark} playerCount={session ? players.length : null}
    nodeCount={view?.nodes?.length ?? 0} sharing={isLive ? sharing : null} hasRoom={Boolean(session)}
    onBack={() => {
      if (!session || confirm('Leave the host screen? The room remains open.')) onBack();
    }}/>
  {!session && <div className="host-lobby-content host-lobby-preparing">
    {hostProgress}
    <h2>{error ? 'Could not prepare lobby' : 'Preparing lobby'}</h2>
    {error ? <>
      <p className="host-lobby-error" role="alert">{error}</p>
      <button type="button" className="host-lobby-primary" disabled={busy || !base} onClick={() => prepare(base)}>Retry connection</button>
    </> : <p role="status">Connecting to the room service and preparing your quiz…</p>}
  </div>}
  {session && phase === 'lobby' && <div className="host-lobby-content host-lobby-waiting">
    {sharing && <RoomShare key={'share-' + session.code} {...sharing}/>}
    <PlayerRoster key={'players-' + session.code} players={players} Avatar={Avatar}/>
    <button type="button" className="host-lobby-primary" disabled={busy} onClick={advance}>Start game <ArrowIcon direction="right" size={20}/></button>
    {error && <p className="host-lobby-error" role="alert">{error}</p>}
  </div>}
  {session && isLive && <div className="host-lobby-content">
    <HostRound view={view} now={now || Date.now()} busy={busy} onAdvance={advance} onPause={() => control('/host/pause')}/>
    {error && <p className="host-lobby-error" role="alert">{error}</p>}
    <details className="host-lobby-tracking">
      <summary>{resultsTitle}</summary>
      <Rankings rows={view.leaderboard} Avatar={Avatar}/>
      <ResultsBreakdown view={view}/>
    </details>
  </div>}
  {session && phase === 'results' && <HostResults view={view} Avatar={Avatar} busy={busy} control={control}
    error={error} onCreateRoom={createAnother}/>}
</section>;
}

function HostResults({view, Avatar, busy, control, error, onCreateRoom}) {
  const official = view.rules?.mode === 'official';
  const players = view.submissions || [];
  const submitted = players.reduce((total, player) => total + Object.keys(player.answers || {}).length, 0);
  const expected = players.length * view.total;

  return <div className="host-lobby-content host-lobby-results">
    <div className="host-results-header">
      <div>
        <p className="host-results-complete">Game complete</p>
        <h2>Class results</h2>
      </div>
      <button type="button" disabled={busy} onClick={onCreateRoom}>Create another room</button>
    </div>
    {error && <p className="host-lobby-error" role="alert">{error}</p>}
    <div className="host-results-layout">
      <div className="host-results-main">
        <section className="host-results-card host-results-scores" aria-labelledby="host-results-scores-title">
          <div className="host-results-card-heading">
            <h3 id="host-results-scores-title">{official ? 'Private scores' : 'Leaderboard'}</h3>
            {expected > 0 && <p><strong>{submitted} / {expected}</strong> submissions</p>}
          </div>
          {view.leaderboard?.length > 0 && <div className="host-results-score-labels" aria-hidden="true">
            <span>Player</span><span>Score</span>
          </div>}
          <Rankings rows={view.leaderboard} Avatar={Avatar}/>
        </section>
        <ResultsBreakdown view={view}/>
      </div>
      <section className="host-results-card host-results-actions" aria-label="Sharing controls">
        {official ? <section>
          <h3>Final scores</h3>
          {view.released ? <p role="status">Scores released to players.</p> : <>
            <p>Review challenges and grades before releasing scores.</p>
            <button type="button" className="host-lobby-primary" disabled={busy} onClick={() => {
              if (confirm('Release final scores? Further adjustments will be locked.')) control('/host/release');
            }}>Release scores</button>
          </>}
        </section> : <CasualSharePanel view={view} busy={busy} control={control}/>}
        <section>
          <h3>Practice handout</h3>
          {view.rules?.allowPracticeCopy === false ? <p>Practice sharing is disabled for this quiz.</p> :
            view.handoutId ? <p role="status">Practice copy shared with players.</p> : <>
              <p>Let players save a copy to practice on their own.</p>
              <button type="button" className="host-results-text-button" disabled={busy}
                onClick={() => control('/host/handout')}>Share practice copy</button>
            </>}
        </section>
      </section>
    </div>
    {(official || view.challenges?.length > 0) && <section className="host-results-card host-results-review" aria-label="Review and grading">
      <GradePanel view={view} busy={busy} control={control}/>
    </section>}
  </div>;
}

function CasualSharePanel({view, busy, control}) {
  const [copied, setCopied] = useState('');
  const summaryText = [
    `Quiz Arena Results — ${view.title} (Room ${view.code})`,
    ...(view.leaderboard || []).map((p, i) => `${i + 1}. ${p.name}: ${p.score} pts (${p.correctCount}/${view.total} correct)`),
  ].join('\n');

  async function shareSummary() {
    setCopied('');
    try {
      if (navigator.share) {
        await navigator.share({title: `${view.title} — Quiz Arena Results`, text: summaryText});
        setCopied('Score summary shared.');
        return;
      }
    } catch {}
    try {
      await navigator.clipboard.writeText(summaryText);
      setCopied('Score summary copied to clipboard.');
    } catch {
      setCopied('Could not copy automatically. Use Export results CSV.');
    }
  }

  return <section>
    <h3>Final scores</h3>
    {view.sharedResults ? <p role="status">Scores shared with players.</p> :
      <button type="button" className="host-lobby-primary" disabled={busy} onClick={() => control('/host/share-casual')}>
        Share final scores
      </button>}
    <div className="host-results-export">
      <button type="button" className="host-results-text-button" onClick={shareSummary}>Share summary</button>
      <button type="button" className="host-results-text-button" onClick={() => exportResults(view)}>Export CSV</button>
    </div>
    {copied && <p role="status">{copied}</p>}
  </section>;
}

function AnswerControls({q,disabled,submit,answer=null,solution=null,official=false}){
  const [selected,setSelected]=useState([]),[text,setText]=useState('');
  const multi=['ms','seq'].includes(q.type);
  const rawSub=official?answer?.choice:answer?.submitted;
  const hasSubmitted=Boolean(answer);
  if(q.type==='id'){
    const val=typeof rawSub==='string'?rawSub:text;
    const idRight=!official&&answer?.correct===true;
    const idWrong=!official&&((answer&&answer.correct===false)||(!answer&&typeof solution==='string'));
    return <div className="stack">
      <div className={'ea-id-wrap'+(idRight?' is-correct':idWrong?' is-wrong':'')}>
        <input aria-label="Your answer" placeholder="Type your answer" maxLength={500} value={val} disabled={disabled} onChange={e=>setText(e.target.value)}/>
        {idRight&&<span className="ea-choice-mark is-check" role="status" aria-label="Correct"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 6L9 17l-5-5"/></svg></span>}
        {idWrong&&<span className="ea-id-reveal" role="status">{typeof solution==='string'&&<small>Answer: <strong>{solution}</strong></small>}<span className="ea-choice-mark is-cross" aria-label="Incorrect"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M18 6L6 18M6 6l12 12"/></svg></span></span>}
      </div>
      {!hasSubmitted&&<button className="yellow" disabled={disabled||!text.trim()} onClick={()=>submit(text)}>Submit answer</button>}
    </div>;
  }
  const activeList=Array.isArray(rawSub)?rawSub:selected;
  const hasFullSol=!official&&solution!==null&&solution!==undefined;
  const hasFallback=!official&&!hasFullSol&&hasSubmitted&&typeof answer?.correct==='boolean';
  return <div className="stack">
    <div className="options game-options">
      {q.choices.map((c,i)=>{
        const isPicked=multi?activeList.includes(i):(hasSubmitted?rawSub===i:selected.includes(i));
        let isRight=false,isWrong=false,seqHint=null;
        if(q.type==='seq'&&hasFullSol&&Array.isArray(solution)){
          const corPos=solution.indexOf(i),subPos=Array.isArray(rawSub)?rawSub.indexOf(i):-1;
          if(Array.isArray(rawSub)&&rawSub.length){isRight=subPos===corPos;isWrong=subPos!==corPos;if(isWrong)seqHint='#'+(corPos+1)}
          else{isRight=true;seqHint='#'+(corPos+1)}
        }else if(q.type==='ms'&&hasFullSol&&Array.isArray(solution)){
          isRight=solution.includes(i);
          isWrong=!solution.includes(i);
        }else if(hasFullSol){
          isRight=i===solution;
          isWrong=i!==solution;
        }else if(hasFallback&&isPicked){
          isRight=answer.correct;
          isWrong=!answer.correct;
        }
        const cls='choice choice-'+i
          +(!hasSubmitted&&selected.includes(i)?' typed-chosen':'')
          +(isPicked?' is-picked':'')
          +(official&&hasSubmitted&&isPicked?' is-official-picked':'')
          +(isRight?' is-correct':'')
          +(isWrong?' is-wrong':'');
        const letterLabel=q.type==='seq'&&activeList.includes(i)?activeList.indexOf(i)+1:String.fromCharCode(65+i);
        return <button key={i} disabled={disabled} aria-pressed={!hasSubmitted&&selected.includes(i)} className={cls}
          onClick={()=>multi?setSelected(s=>s.includes(i)?s.filter(x=>x!==i):[...s,i]):submit(i)}>
          <span className="choice-letter">{letterLabel}</span>
          <span className="ea-choice-body">{c}{q.options?.[i]&&<img className="ea-question-image" src={q.options[i]} alt="Answer image"/>}</span>
          {seqHint&&<small className="ea-seq-hint">{seqHint}</small>}
          {isRight&&<span className="ea-choice-mark is-check" aria-label="Correct"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 6L9 17l-5-5"/></svg></span>}
          {isWrong&&<span className="ea-choice-mark is-cross" aria-label="Incorrect"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M18 6L6 18M6 6l12 12"/></svg></span>}
        </button>;
      })}
    </div>
    {q.type==='seq'&&!hasSubmitted&&activeList.length>0&&<p>Order: {activeList.map(i=>q.choices[i]).join(' → ')}</p>}
    {multi&&!hasSubmitted&&<button className="yellow" disabled={disabled||(q.type==='seq'?selected.length!==q.choices.length:!selected.length)} onClick={()=>submit(selected)}>Submit answer</button>}
  </div>;
}
const MYSTERY_BACKS = ['amethyst', 'flame', 'emerald', 'moon'];
const MYSTERY_POWERS = {
  double: {id: 'double', title: 'DOUBLE STRIKE', desc: '2× points on next correct answer', theme: 'crimson'},
  shield: {id: 'shield', title: 'SHIELD', desc: 'Protect 1 life & block 1 rival attack', theme: 'emerald'},
  steal: {id: 'steal', title: 'SCORE STEAL', desc: 'Steal 10% (5–25 pts) from a rival', theme: 'amethyst'},
  freeze: {id: 'freeze', title: 'TIME FREEZE', desc: 'Cut 5s from a rival’s timer', theme: 'sapphire'},
};
function shuffleMysteryDeck(hasRivals) {
  const pool = hasRivals ? ['double', 'shield', 'steal', 'freeze'] : ['double', 'shield', 'double', 'shield'];
  const arr = [...pool];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
function PixelPowerIcon({id}) {
  if (id === 'double') return <svg viewBox="0 0 16 16" shapeRendering="crispEdges" aria-hidden="true">
    <path fill="#201d19" d="M6 1h5v1h1v3h-2v2h3v2h-1v2h-2v2H8v2H6v-4H4V9h1V6H3V3h2V1z"/>
    <path fill="#ffc83d" d="M7 2h4v2H9v3h3v1h-2v2H8v3H7v-4H5V8h2V5H4V3h3z"/>
    <path fill="#fff8cc" d="M7 3h3v1H8v3H6V4h1z"/>
  </svg>;
  if (id === 'shield') return <svg viewBox="0 0 16 16" shapeRendering="crispEdges" aria-hidden="true">
    <path fill="#201d19" d="M3 1h10v2h2v6h-1v3h-2v2h-2v1H6v-1H4v-2H2V9H1V3h2z"/>
    <path fill="#ffc83d" d="M3 2h10v2h1v5h-1v2h-2v2H9v1H7v-1H5v-2H3V9H2V4h1z"/>
    <path fill="#249854" d="M4 4h8v5h-1v2H9v1H7v-1H5V9H4z"/>
    <path fill="#fff8cc" d="M7 5h2v2h2v2H9v2H7V9H5V7h2z"/>
  </svg>;
  if (id === 'steal') return <svg viewBox="0 0 16 16" shapeRendering="crispEdges" aria-hidden="true">
    <path fill="#201d19" d="M5 1h6v2h2v3h1v4h-1v3h-2v2H5v-2H3v-3H2V6h1V3h2z"/>
    <path fill="#d875ff" d="M5 2h6v2h2v2h1v4h-1v2h-2v2H5v-2H3v-2H2V6h1V4h2z"/>
    <path fill="#f5c6ff" d="M6 3h4v2h2v2H8V5H6z"/>
    <path fill="#8833bf" d="M4 9h4v2h4v2H5v-2H4z"/>
  </svg>;
  return <svg viewBox="0 0 16 16" shapeRendering="crispEdges" aria-hidden="true">
    <path fill="#201d19" d="M3 1h10v3h-1v2h-2v4h2v2h1v3H3v-3h1v-2h2V6H4V4H3z"/>
    <path fill="#ffc83d" d="M4 2h8v1H4zm0 11h8v1H4z"/>
    <path fill="#7ee2ff" d="M5 3h6v2H9v2H7V5H5zm2 6h2v2h2v2H5v-2h2z"/>
    <path fill="#ffffff" d="M6 4h3v1H6zm1 6h2v1H7z"/>
  </svg>;
}
function MysteryCardOverlay({pending, rivals, busy, Pixel, onActivate}) {
  const [open, setOpen] = useState(false);
  const [deck, setDeck] = useState(() => shuffleMysteryDeck(false));
  const [picked, setPicked] = useState(null);
  const hadRivalsRef = useRef(false);
  const timerRef = useRef(null);

  useEffect(() => () => clearTimeout(timerRef.current), []);

  useEffect(() => {
    if (pending && !open) {
      clearTimeout(timerRef.current);
      hadRivalsRef.current = rivals.length > 0;
      setDeck(shuffleMysteryDeck(rivals.length > 0));
      setPicked(null);
      setOpen(true);
    } else if (!pending && !picked && open) {
      setOpen(false);
    }
  }, [pending, open, picked, rivals.length]);

  useEffect(() => {
    if (open && !picked && (rivals.length > 0) !== hadRivalsRef.current) {
      hadRivalsRef.current = rivals.length > 0;
      setDeck(shuffleMysteryDeck(rivals.length > 0));
    }
  }, [open, picked, rivals.length]);

  if (!open) return null;
  const activePower = picked ? MYSTERY_POWERS[picked.powerId] : null;
  const needsTarget = Boolean(picked && (picked.powerId === 'steal' || picked.powerId === 'freeze') && rivals.length > 0);

  async function selectCard(idx) {
    if (picked || busy) return;
    let powerId = deck[idx];
    if ((powerId === 'steal' || powerId === 'freeze') && !rivals.length) {
      powerId = idx % 2 === 0 ? 'double' : 'shield';
    }
    setPicked({idx, powerId});
    if (powerId === 'double' || powerId === 'shield') {
      const ok = await onActivate(powerId);
      if (!ok) {
        setPicked(null);
        return;
      }
      clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        setOpen(false);
        setPicked(null);
      }, 1300);
    }
  }

  async function selectRival(targetId) {
    if (!picked || busy) return;
    const ok = await onActivate(picked.powerId, targetId);
    if (ok) {
      clearTimeout(timerRef.current);
      setOpen(false);
      setPicked(null);
    }
  }

  function dismissEarly() {
    if (!picked || needsTarget) return;
    clearTimeout(timerRef.current);
    setOpen(false);
    setPicked(null);
  }

  return <div className="ea-mystery-overlay" role="dialog" aria-modal="false" aria-label="Pick a mystery card" onClick={picked && !needsTarget ? dismissEarly : undefined}>
    <div className="ea-mc-stage" onClick={e => e.stopPropagation()}>
      <div className="ea-mc-header">
        <h2>{picked ? activePower.title : 'Pick a Mystery Card'}</h2>
        <p className="ea-mc-sub">
          {!picked ? '3-streak bonus · Select a card to flip' : needsTarget ? 'Choose a rival below to apply this effect' : `${activePower.desc} · Active`}
        </p>
      </div>

      <div className={'ea-mc-row' + (picked ? ' has-picked' : '')}>
        <span className="ea-mc-spark s1" aria-hidden="true"/>
        <span className="ea-mc-spark s2" aria-hidden="true"/>
        <span className="ea-mc-spark s3" aria-hidden="true"/>
        <span className="ea-mc-spark s4" aria-hidden="true"/>
        {MYSTERY_BACKS.map((back, idx) => {
          const isChosen = picked?.idx === idx;
          const power = MYSTERY_POWERS[isChosen ? picked.powerId : deck[idx]];
          return <button key={back} type="button"
            className={'ea-mc-slot' + (isChosen ? ' is-flipped' : picked ? ' is-dimmed' : '')}
            disabled={busy || (Boolean(picked) && !isChosen)}
            aria-label={isChosen ? `${power.title}: ${power.desc}` : `Mystery card ${idx + 1}`}
            onClick={() => isChosen && !needsTarget ? dismissEarly() : selectCard(idx)}>
            <span className="ea-mc-inner">
              <span className="ea-mc-face ea-mc-back">
                <img src={`/assets/cards/mystery-${back}.png`} alt="" draggable="false"/>
              </span>
              <span className={'ea-mc-face ea-mc-front theme-' + power.theme}>
                <span className="ea-mc-emblem"><PixelPowerIcon id={power.id}/></span>
                <strong className="ea-mc-plaque">{power.title}</strong>
                <small className="ea-mc-desc">{power.desc}</small>
              </span>
            </span>
          </button>;
        })}
      </div>

      {needsTarget && <div className="ea-mc-targets">
        <span className="ea-mc-target-label">TARGET A RIVAL:</span>
        <div className="ea-mc-target-list">
          {rivals.map(o => <button key={o.player} type="button" className="ea-mc-target-btn" disabled={busy} onClick={() => selectRival(o.player)}>
            {o.name}{o.score !== null ? ` · ${o.score} pts` : ''}
          </button>)}
        </div>
      </div>}
    </div>
  </div>;
}

function PixelHeart({state = 'full'}) {
  if (state === 'cracking') {
    return <span className="ea-pixel-heart is-cracking" aria-hidden="true">
      <svg className="ea-heart-base" viewBox="0 0 9 8" shapeRendering="crispEdges">
        <path fill="#a89e91" d="M1 0h2v1h1v1h1V1h1V0h2v1h1v3H8v1H7v1H6v1H5v1H4V7H3V6H2V5H1V4H0V1h1z"/>
        <path fill="#efe8dc" d="M1 1h2v1h1v1h1V2h1V1h2v3H7v1H6v1H5v1H4V6H3V5H2V4H1z"/>
      </svg>
      <svg className="ea-heart-half is-left" viewBox="0 0 9 8" shapeRendering="crispEdges">
        <path fill="#201d19" d="M1 0h2v1h1v3H3v2H2v1H1V5H0V1h1z"/>
        <path fill="#dc3b34" d="M1 1h2v3H2v2H1V1z"/>
        <path fill="#ff9e99" d="M1 2h1v1H1z"/>
      </svg>
      <svg className="ea-heart-half is-right" viewBox="0 0 9 8" shapeRendering="crispEdges">
        <path fill="#201d19" d="M6 0h2v1h1v3H8v1H7v1H6v1H5V4h1V1z"/>
        <path fill="#e35b54" d="M6 1h2v3H7v1H6v1H5V4h1z"/>
      </svg>
      <span className="ea-heart-shard s1"/><span className="ea-heart-shard s2"/><span className="ea-heart-shard s3"/>
    </span>;
  }
  const empty = state === 'empty';
  return <span className={'ea-pixel-heart' + (state === 'danger' ? ' is-danger' : '')} aria-hidden="true">
    <svg viewBox="0 0 9 8" shapeRendering="crispEdges">
      <path fill={empty ? '#a89e91' : '#201d19'} d="M1 0h2v1h1v1h1V1h1V0h2v1h1v3H8v1H7v1H6v1H5v1H4V7H3V6H2V5H1V4H0V1h1z"/>
      <path fill={empty ? '#efe8dc' : '#dc3b34'} d="M1 1h2v1h1v1h1V2h1V1h2v3H7v1H6v1H5v1H4V6H3V5H2V4H1z"/>
      {!empty && <path fill="#ff9e99" d="M1 2h1v1H1zm5 0h1v1H6z"/>}
    </svg>
  </span>;
}

export function EdgeJoin({user,Avatar,chosen,Pixel,dark,onBack,onActiveChange,initialCode='',onResult,onPractice,onSavePractice,getSavedPractice,canSavePractice=true}){const [code,setCode]=useState(initialCode),[displayName,setDisplayName]=useState(user.name),[base,setBase]=useState(''),[assignment,setAssignment]=useState(null),[view,setView]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[connected,setConnected]=useState(false),[pingMs,setPingMs]=useState(null),[ranking,setRanking]=useState([]),[opponents,setOpponents]=useState([]),[clockOffset,setClockOffset]=useState(0);const [grade,setGrade]=useState(null),[best,setBest]=useState(null),[handoutId,setHandoutId]=useState(null),[resumedNotice,setResumedNotice]=useState(false),[streakBurst,setStreakBurst]=useState(0),[lifeLoss,setLifeLoss]=useState(null);const now=useClock(Boolean(assignment)),recorded=useRef(false),viewRef=useRef(null),prevPhaseRef=useRef(null),prevStreakRef=useRef(null),prevLivesRef=useRef(null),streakTimerRef=useRef(null),lifeTimerRef=useRef(null);viewRef.current=view;useEffect(()=>()=>{clearTimeout(streakTimerRef.current);clearTimeout(lifeTimerRef.current)},[]);useEffect(()=>{setBase(coordinator());const saved=local('qa-live-active');if(saved&&(!initialCode||initialCode===saved.code)){setAssignment(saved);setCode(saved.code)}},[initialCode]);
useEffect(()=>{
  if(!view||view.rules?.mode!=='casual')return;
  const curStreak=view.streak??0;
  if(prevStreakRef.current===null){
    prevStreakRef.current=curStreak;
  }else if(curStreak!==prevStreakRef.current){
    if(view.rules?.multiplier&&prevStreakRef.current<3&&curStreak>=3){
      setStreakBurst(n=>n+1);
      clearTimeout(streakTimerRef.current);
      streakTimerRef.current=setTimeout(()=>setStreakBurst(0),1850);
    }else if(curStreak<3&&streakBurst){
      clearTimeout(streakTimerRef.current);
      setStreakBurst(0);
    }
    prevStreakRef.current=curStreak;
  }
  if(view.rules?.survival){
    const curLives=view.lives??3;
    if(prevLivesRef.current===null){
      prevLivesRef.current=curLives;
    }else if(curLives!==prevLivesRef.current){
      if(curLives<prevLivesRef.current){
        setLifeLoss({seq:Date.now(),lostIdx:Math.max(0,Math.min(2,curLives))});
        clearTimeout(lifeTimerRef.current);
        lifeTimerRef.current=setTimeout(()=>setLifeLoss(null),1300);
      }
      prevLivesRef.current=curLives;
    }
  }
},[view,streakBurst]);
useEffect(()=>{onActiveChange?.(Boolean(assignment));return ()=>onActiveChange?.(false)},[assignment,onActiveChange]);
const updateCode=useCallback(next=>{setCode(next);setError('')},[]);
async function join(e){e?.preventDefault();if(busy||!base)return;if(!/^\d{6}$/.test(code))return setError('Enter all six digits.');setBusy(true);setError('');try{const previous=local('qa-live-assignment:'+code);if(previous){setAssignment(previous);save('qa-live-active',previous);return}const r=await request(base+'/nodes?room='+code);const location=await locate();const results=await Promise.all(r.nodes.map(n=>probe(n,code)));const eligible=results.filter(n=>n.ms!==null);let useDistance=!!(location&&eligible.length&&eligible.every(n=>Number.isFinite(n.lat)&&Number.isFinite(n.lon))&&location.accuracy<=100);if(useDistance){for(const n of eligible)n.distance=distance(location,n);const ranked=eligible.map(n=>n.distance).sort((a,b)=>a-b);if(ranked.length>1&&ranked[1]-ranked[0]<=2*location.accuracy)useDistance=false}eligible.sort((a,b)=>useDistance?a.distance-b.distance||a.ms-b.ms:a.ms-b.ms);if(!eligible.length)throw Error('No eligible node is reachable');setPingMs(eligible[0].ms);const a=await request(base+'/join',{code,player:playerKey(),name:displayName.trim()||user.name,avatar:chosen||null,node:eligible[0].id});save('qa-live-assignment:'+code,a);save('qa-live-active',a);setAssignment(a)}catch(e){setError(e.message)}finally{setBusy(false)}}
usePoll(async alive=>{try{const t0=performance.now();const v=await request(assignment.url+'/player/state',{token:assignment.token,knownStage:viewRef.current?.question?viewRef.current.stage:null});const rtt=Math.max(1,Math.round((performance.now()-t0)*10)/10);if(alive()){if(prevPhaseRef.current==='paused'&&v.phase==='question'){setResumedNotice(true);setTimeout(()=>setResumedNotice(false),2500)}prevPhaseRef.current=v.phase;setPingMs(rtt);setView(prev=>mergeView(prev,v));setClockOffset(v.serverNow-Date.now());setConnected(true);setError('')}}catch(e){if(alive()){setConnected(false);setError('Connection interrupted. Retrying… '+e.message)}}},!!assignment,550);
usePoll(async alive=>{try{const r=await request(base+'/leaderboard?room='+assignment.code);if(alive()){setRanking(r.leaderboard||[]);setOpponents(r.opponents||[])}}catch{}},!!assignment&&!!base,1500);
usePoll(async alive=>{try{const g=await request(base+'/player/grade',{token:assignment.token});if(alive())setGrade(g)}catch{}},!!assignment&&!!base&&view?.phase==='results'&&view?.rules?.mode==='official',1500);
usePoll(async alive => {
  try {
    const {id} = await request(base + '/player/handout', {token: assignment.token});
    if (alive()) setHandoutId(id);
  } catch {}
}, !!assignment && !!base && view?.phase === 'results' && !handoutId, 1500);
useEffect(()=>{if(view?.phase==='results'&&view.rules?.mode!=='official'&&!recorded.current&&assignment){recorded.current=true;if(view.quizKey){const bestKey='qa-live-best:'+view.quizKey;const previous=local(bestKey,0);const value=Math.max(previous,view.score);save(bestKey,value);setBest(value)}const k='qa-live-recorded:'+assignment.code;if(!local(k,false)){save(k,true);onResult?.({quizId:'edge-'+assignment.code,title:view.title,score:view.score,maxPoints:view.maximum,correctCount:view.correctCount,total:view.total,mode:'multiplayer',date:new Date().toISOString()})}}},[view,assignment,onResult]);
async function submit(answer){if(busy||!connected)return;setBusy(true);setError('');try{const v=await request(assignment.url+'/player/answer',{token:assignment.token,stage:view.stage,answer,knownStage:view.stage});setView(prev=>mergeView(prev,v));setClockOffset(v.serverNow-Date.now())}catch(e){setError(e.message)}finally{setBusy(false)}}
async function activateMystery(card,target=null){if(busy||!connected||!base)return false;setBusy(true);setError('');try{const r=await request(base+'/player/mystery',{token:assignment.token,card,target});if(r.view){setView(prev=>mergeView(prev,r.view));setClockOffset(r.view.serverNow-Date.now())}return true}catch(e){setError(e.message);return false}finally{setBusy(false)}}
function leave() {
  const finished = view?.phase === 'results';
  if (!finished && !confirm('Leave this room? Enter its code again to return to your attempt.')) return;
  if (local('qa-live-active')?.code === assignment.code) localStorage.removeItem('qa-live-active');
  if (finished) localStorage.removeItem('qa-live-assignment:' + assignment.code);
  onBack();
}
if (!assignment) return <JoinEntry code={code} onCodeChange={updateCode} displayName={displayName}
  onNameChange={setDisplayName} defaultName={user.name} dark={dark} error={error} busy={busy}
  ready={Boolean(base)} onJoin={join} onBack={onBack}/>;
const remaining=Math.max(0,Math.ceil((((view?.end||0)-(view?.freezeMs||0))-(view?.pauseAt||now+clockOffset))/1000)),q=view?.question,phase=view?.phase;
const rivals=opponents.filter(o=>o.player!==assignment.player);
const cardLabels={double:'Double Strike (2× next)',shield:'Shield (Life & Attack guard)'};
const showLeaderboard=(view?.rules?.leaderboard!==false||view?.sharedResults)&&view?.rules?.mode!=='official';
const totalSteps=view?.total||0,stageIdx=view?.stage??0;
const curLives=view?.lives??3,curStreak=view?.streak??0;
const multiplierActive=Boolean(view?.rules?.mode==='casual'&&view.rules.multiplier&&curStreak>=3);
const multFactor=(multiplierActive?2:1)*(view?.card==='double'?2:1);
return <section className="ea ea-play-shell">
  <div className="ea-hud-bar" role="region" aria-label="Quiz status">
    <div className="ea-hud-left">
      <button type="button" className="ea-back-btn" title="Leave room" aria-label="Leave room" onClick={leave}>
        <ArrowIcon direction="left" size={20}/>
      </button>
      <div className="ea-hud-progress">
        <strong>{phase==='results'?'Results':q?`Question ${stageIdx+1} of ${totalSteps}`:(view?.title||'Get ready')}</strong>
        {q&&totalSteps>0&&<div className="ea-hud-track" aria-hidden="true">
          {totalSteps<=20?Array.from({length:totalSteps},(_,i)=><span key={i} className={i<stageIdx?'is-done':i===stageIdx?'is-now':''}/>):<span className="ea-hud-fill" style={{width:`${(stageIdx+1)/totalSteps*100}%`}}/>}
        </div>}
        <span className={'ea-ping-pill'+(connected?' is-online':' is-offline')} role="status">
          <span className="ea-ping-dot" aria-hidden="true"/>
          {connected?(pingMs!=null?`Connected · ${pingMs} ms`:'Connected'):'Reconnecting…'}
        </span>
      </div>
    </div>
    <div className="ea-hud-right">
      <span className="ea-stat-pill">{view?.rules?.mode==='official'?'Official':`${view?.score??0} pts`}</span>
      {view?.rules?.mode==='casual'&&view.rules.survival&&<span className="ea-hud-anchor">
        <span className={'ea-stat-pill ea-lives-pill'+(lifeLoss?' is-hit':'')} aria-label={`${curLives} of 3 lives`}>
          <span className="ea-hearts-row" aria-hidden="true">
            {[0,1,2].map(i=><PixelHeart key={i} state={lifeLoss&&lifeLoss.lostIdx===i?'cracking':i<curLives?(curLives===1?'danger':'full'):'empty'}/>)}
          </span>
          <span>{curLives}/3</span>
        </span>
        {lifeLoss&&<span key={lifeLoss.seq} className="ea-life-callout" role="status">
          <span>-1</span><PixelHeart state="full"/>
        </span>}
      </span>}
      {view?.rules?.mode==='casual'&&<span className="ea-hud-anchor">
        {streakBurst>0&&<>
          <span key={'ring-'+streakBurst} className="ea-streak-ring" aria-hidden="true"/>
          <span key={'sparks-'+streakBurst} className="ea-streak-sparks" aria-hidden="true"><i/><i/><i/><i/></span>
        </>}
        <span className={'ea-stat-pill ea-streak-pill'+(multiplierActive?' is-multiplier':'')+(streakBurst>0?' is-igniting':'')}>
          <svg className="ea-stat-flame" viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true"><path d="M13.5 2s.8 3.2-1.4 5.5c-1.8 1.9-2.8 3.4-2.8 5.5 0 2.1 1.5 3.8 3.5 3.8 2.3 0 3.7-2 3.3-4.6 2.1 1.6 3.4 4.1 3.4 6.8 0 4.4-3.6 8-8 8s-8-3.6-8-8c0-4.3 2.9-7.5 5.4-9.8C10.9 7.3 13.5 4.8 13.5 2z"/></svg>
          <span>Streak {curStreak}{multiplierActive?' · 2×':''}</span>
        </span>
        {streakBurst>0&&<span key={'call-'+streakBurst} className="ea-streak-callout" role="status">
          <svg className="ea-stat-flame" viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true"><path d="M13.5 2s.8 3.2-1.4 5.5c-1.8 1.9-2.8 3.4-2.8 5.5 0 2.1 1.5 3.8 3.5 3.8 2.3 0 3.7-2 3.3-4.6 2.1 1.6 3.4 4.1 3.4 6.8 0 4.4-3.6 8-8 8s-8-3.6-8-8c0-4.3 2.9-7.5 5.4-9.8C10.9 7.3 13.5 4.8 13.5 2z"/></svg>
          2× MULTIPLIER ACTIVE!
        </span>}
      </span>}
      {view?.rules?.mode==='casual'&&view.card&&<span className="ea-stat-pill ea-stat-card">{cardLabels[view.card]||view.card}</span>}
      {q&&phase!=='results'&&<span className={'ea-timer-pill'+(phase==='paused'?' is-paused':remaining<=5?' is-urgent':'')} role={phase==='paused'?'status':undefined}>
        {phase==='paused'?<>
          <svg viewBox="0 0 16 16" width="13" height="13" fill="currentColor" aria-hidden="true"><rect x="3" y="2.5" width="3.5" height="11" rx="1"/><rect x="9.5" y="2.5" width="3.5" height="11" rx="1"/></svg>
          Paused · {remaining}s
        </>:`${remaining}s${view.freezeMs?' (-5s)':''}`}
      </span>}
    </div>
  </div>

  {view?.cardNotice&&<p className="ea-card-notice" role="status">{view.cardNotice}</p>}
  {view?.eliminated&&phase!=='results'&&<p className="ea-card-notice" role="status">Survival run ended — wait for final results.</p>}

  <MysteryCardOverlay
    pending={Boolean(view?.rules?.mode==='casual'&&view.rules.mystery&&view.mysteryPending&&phase!=='results')}
    rivals={rivals}
    busy={busy}
    Pixel={Pixel}
    onActivate={activateMystery}/>

  {phase==='results'?(
    <div className={'ea-stage-grid'+(showLeaderboard?' has-board':'')}>
      <div className="ea-stage-main stack">
        {view?.rules?.mode==='official'?(
          <div className="ea-question-card stack">
            <h2>{grade?.released?`${grade.score} / ${grade.maximum} points`:'Submission complete'}</h2>
            <p>{grade?.released?'Your score is available.':'Your score is private until the host releases it.'}</p>
          </div>
        ):(
          <div className="ea-question-card stack">
            <h2>{view.score} / {view.maximum} points</h2>
            <p>Quiz complete. Bonus-enabled rooms display a theoretical points cap.</p>
            {best!==null&&<p>Personal best for these quiz settings: {best} points</p>}
          </div>
        )}
        {handoutId&&<PlayerHandout key={handoutId} id={handoutId} base={base} token={assignment.token} savedQuiz={getSavedPractice(handoutId)} canSavePractice={canSavePractice} onPractice={onPractice} onSave={onSavePractice}/>}
        <ChallengeForm base={base} assignment={assignment} view={view} closed={grade?.released||view?.sharedResults}/>
      </div>
      {showLeaderboard&&<div className="ea-stage-side">
        <div className="ea-lb-card">
          <div className="ea-lb-head">
            <svg className="ea-lb-trophy" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 4h12v4a6 6 0 0 1-12 0V4z"/><path d="M6 6H3v2a3 3 0 0 0 3 3"/><path d="M18 6h3v2a3 3 0 0 1-3 3"/><path d="M12 14v4"/><path d="M8 20h8"/></svg>
            <strong>{view?.sharedResults?'Shared Leaderboard':'Final Leaderboard'}</strong>
          </div>
          <Rankings rows={ranking} Avatar={Avatar} currentPlayerId={assignment.player}/>
        </div>
      </div>}
    </div>
  ):q?(
    <div className={'ea-stage-grid'+(showLeaderboard?' has-board':'')}>
      <div className="ea-stage-main">
        <div className={'ea-question-card'+(phase==='paused'?' is-paused':'')+(lifeLoss?' is-life-hit':'')}>
          <div className="ea-q-meta">
            <span className={'ea-pt-pill'+(multFactor>1?' is-boosted':'')}>
              {multFactor>1&&<svg viewBox="0 0 16 16" width="13" height="13" fill="currentColor" aria-hidden="true"><path d="M9.5 1L3 9h4.5L6.5 15 13 7H8.5z"/></svg>}
              {multFactor>1?`${multFactor}× · +${q.points*multFactor} pts`:`+${q.points} pt${q.points===1?'':'s'}`}
            </span>
            {phase==='paused'&&<span className="ea-paused-tag" role="status">Paused</span>}
            {resumedNotice&&phase==='question'&&<span className="ea-resumed-tag" role="status">Resumed</span>}
            {!view.answered&&phase!=='paused'&&(phase==='locked'||remaining===0)&&<span className="ea-paused-tag" role="status">Time’s up</span>}
          </div>
          <h2>{q.text}</h2>
          {q.image&&<img className="ea-question-image" src={q.image} alt="Question image"/>}
          {q.audio&&<audio controls preload="metadata" src={q.audio}/>}
          <div className={'ea-answers-wrap'+(phase==='paused'?' is-paused':'')}>
            <AnswerControls key={view.stage} q={q} answer={view.answer} solution={view.solution} official={view.rules?.mode==='official'} disabled={busy||!connected||view.answered||view.eliminated||phase!=='question'||remaining===0} submit={submit}/>
          </div>
        </div>
      </div>
      {showLeaderboard&&<div className="ea-stage-side">
        <div className="ea-lb-card">
          <div className="ea-lb-head">
            <svg className="ea-lb-trophy" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 4h12v4a6 6 0 0 1-12 0V4z"/><path d="M6 6H3v2a3 3 0 0 0 3 3"/><path d="M18 6h3v2a3 3 0 0 1-3 3"/><path d="M12 14v4"/><path d="M8 20h8"/></svg>
            <strong>Leaderboard</strong>
          </div>
          <Rankings rows={ranking} Avatar={Avatar} currentPlayerId={assignment.player}/>
        </div>
      </div>}
    </div>
  ):(
    <div className="ea-question-card ea-waiting-card stack">
      <h2>{view?.title||'Connecting to room…'}</h2>
      <p>Waiting for the host to start the game.</p>
    </div>
  )}
  {error&&<p role="alert" className="ea-error">{error}</p>}
</section>}

function PlayerHandout({id, base, token, savedQuiz, canSavePractice = true, onPractice, onSave}) {
  const prepared = useRef(null);
  const [action, setAction] = useState(null);
  const [error, setError] = useState('');

  async function open(nextAction) {
    if (action) return;
    if (nextAction === 'save' && !canSavePractice) {
      setError('Your role does not have permission to save a separate practice copy.');
      return;
    }
    setAction(nextAction);
    setError('');
    try {
      let quiz = savedQuiz || prepared.current;
      if (!quiz) {
        const result = await request(base + '/player/handout', {token, includeQuiz: true}, 60000);
        if (result.quiz?.id !== id) throw Error('This practice copy is unavailable.');
        quiz = await storePracticeQuiz(result.quiz);
        prepared.current = quiz;
      }
      if (nextAction === 'save') onSave(quiz);
      else onPractice(quiz);
    } catch (error) {
      setError(error.message || 'Could not prepare the practice copy. Try again.');
    } finally {
      setAction(null);
    }
  }

  return <section className="ea-panel ea-practice-handout" aria-busy={Boolean(action)}>
    <h3>Practice handout</h3>
    <div className="controls">
      <button type="button" className="yellow" disabled={Boolean(action)} onClick={() => open('practice')}>Practice now</button>
      {!savedQuiz && canSavePractice && <button type="button" disabled={Boolean(action)} onClick={() => open('save')}>Save to Library</button>}
    </div>
    {!savedQuiz && !canSavePractice && <small>Saving a separate practice copy to Library is restricted for your role.</small>}
    {action && <p role="status">Preparing practice copy…</p>}
    {savedQuiz && <p role="status">Saved to Library.</p>}
    {error && <p role="alert" className="ea-error">{error}</p>}
  </section>;
}

function ResultsBreakdown({view}) {
  const players = view.submissions || [];
  const questions = view.questions || [];
  if (!players.length || !questions.length) return null;

  return <div className="host-results-card host-results-breakdown">
    <details>
      <summary>Question breakdown</summary>
      <div className="host-results-table-scroll" tabIndex={0} role="region" aria-label="Question breakdown table">
        <table className="host-results-table">
          <thead><tr><th scope="col">Question</th><th scope="col">Correct</th><th scope="col">Missing</th><th scope="col">Avg. time</th></tr></thead>
          <tbody>{questions.map((question, index) => {
            const answers = players.map(player => player.answers?.[index]).filter(Boolean);
            const correct = answers.filter(answer => answer.correct).length;
            const times = answers.map(answer => answer.responseMs).filter(Number.isFinite);
            const average = times.length ? times.reduce((sum, time) => sum + time, 0) / times.length / 1000 : null;
            return <tr key={index}>
              <th scope="row"><span className="host-results-question-number">Q{index + 1}</span>{question.text}</th>
              <td>{correct} / {players.length}</td>
              <td>{players.length - answers.length}</td>
              <td>{average === null ? '—' : `${average.toFixed(2)} s`}</td>
            </tr>;
          })}</tbody>
        </table>
      </div>
    </details>
    <details>
      <summary>Player answer grid</summary>
      <p className="host-results-legend">✓ Correct <span>× Incorrect</span> <span>– Missing</span></p>
      <div className="host-results-table-scroll" tabIndex={0} role="region" aria-label="Player answer grid table">
        <table className="host-results-table host-results-answer-grid">
          <thead><tr><th scope="col">Player</th>{questions.map((_, index) => <th scope="col" key={index}>Q{index + 1}</th>)}</tr></thead>
          <tbody>{players.map(player => <tr key={player.player}>
            <th scope="row">{player.name}</th>
            {questions.map((_, index) => {
              const answer = player.answers?.[index];
              const result = answer ? (answer.correct ? 'correct' : 'incorrect') : 'missing';
              return <td key={index}><span className="host-results-answer-mark" data-result={result}
                role="img" aria-label={result}>{answer ? (answer.correct ? '✓' : '×') : '–'}</span></td>;
            })}
          </tr>)}</tbody>
        </table>
      </div>
    </details>
  </div>;
}

function GradePanel({view, busy, control}) {
  const [player, setPlayer] = useState('');
  const [stage, setStage] = useState(0);
  const [points, setPoints] = useState('');
  const selected = view.submissions?.find(submission => submission.player === player);
  const question = view.questions?.[stage];
  const maxPoints = question?.points ?? 0;
  const official = view.rules?.mode === 'official';
  const showGrading = official || view.challenges?.some(challenge => challenge.status === 'accepted');
  const locked = view.released || view.sharedResults;

  return <div className="stack">
    {view.challenges?.length > 0 && <ChallengeReview view={view} busy={busy} control={control}/>}
    {showGrading && <section className="stack">
      <h3>{official ? 'Grading center' : 'Challenge score adjustment'}</h3>
      {locked ? <p>Final scores are locked.</p> : <>
        <div className="host-results-grade-fields">
          <label>Player<select value={player} onChange={e => setPlayer(e.target.value)}>
            <option value="">Choose player</option>
            {view.submissions?.map(p => <option key={p.player} value={p.player}>{p.name}</option>)}
          </select></label>
          <label>Question<select value={stage} onChange={e => setStage(Number(e.target.value))}>
            {view.questions?.map((q, index) => <option key={index} value={index}>Q{index + 1} · {q.text}</option>)}
          </select></label>
          <label>Override points<input type="number" min="0" max={maxPoints} step="0.01" value={points} onChange={e => setPoints(e.target.value)}/></label>
        </div>
        {selected && <p>Submitted: {displaySubmission(question, selected.answers?.[stage]?.submitted)} · Current points: {selected.overrides?.[stage] ?? selected.answers?.[stage]?.points ?? 0}</p>}
        <button type="button" disabled={busy || !selected || points === '' || Number(points) < 0 || Number(points) > maxPoints}
          onClick={() => control('/host/grade', {player, stage, points:Number(points)})}>Save manual grade</button>
      </>}
    </section>}
  </div>;
}

function ChallengeForm({base,assignment,view,closed}){const [stage,setStage]=useState(0),[reason,setReason]=useState(''),[status,setStatus]=useState(''),[rows,setRows]=useState([]),[busy,setBusy]=useState(false);async function refresh(){try{const r=await request(base+'/player/challenges',{token:assignment.token});setRows(r.challenges)}catch(e){setStatus(e.message)}}usePoll(async alive=>{try{const r=await request(base+'/player/challenges',{token:assignment.token});if(alive())setRows(r.challenges)}catch{}},!!base,2000);async function submit(){setBusy(true);try{await request(base+'/player/challenge',{token:assignment.token,stage,reason});setReason('');setStatus('Challenge submitted');await refresh()}catch(e){setStatus(e.message)}finally{setBusy(false)}}return <div className="ea-panel stack"><h3>Challenge an answer</h3>{!closed&&<><label>Question<select value={stage} onChange={e=>setStage(Number(e.target.value))}>{Array.from({length:view.total},(_,i)=><option key={i} value={i}>Question {i+1}</option>)}</select></label><textarea value={reason} maxLength={500} onChange={e=>setReason(e.target.value)} placeholder="Explain the issue"/><button disabled={busy||!reason.trim()} onClick={submit}>Submit challenge</button></>}{status&&<p role="status">{status}</p>}{rows.map(c=><p key={c.id}>Q{c.stage+1}: {c.status} {c.note||''}</p>)}</div>}
function ChallengeReview({view,busy,control}){const [notes,setNotes]=useState({});return <div className="stack"><h3>Challenge review</h3>{!(view.challenges||[]).length&&<p>No challenges submitted.</p>}{view.challenges?.map(c=><div className="ea-panel stack" key={c.id}><b>{c.name} · Q{c.stage+1} · {c.status}</b><p>{c.reason}</p>{c.status==='pending'&&!view.released&&!view.sharedResults&&<><input value={notes[c.id]||''} onChange={e=>setNotes(n=>({...n,[c.id]:e.target.value}))} placeholder="Review note"/><div className="controls"><button disabled={busy} onClick={()=>control('/host/challenge',{challenge:c.id,decision:'accepted',note:notes[c.id]})}>Accept</button><button disabled={busy} onClick={()=>control('/host/challenge',{challenge:c.id,decision:'rejected',note:notes[c.id]})}>Reject</button></div><small>Adjust points in the score panel below if accepted.</small></>}</div>)}</div>}

function displaySubmission(q,a){if(a===undefined||a===null)return 'No answer';if(!q)return String(a);if(q.type==='id')return String(a);if(Array.isArray(a))return a.map(i=>q.choices?.[i]??String(i)).join(q.type==='seq'?' → ':', ');return q.choices?.[a]??String(a)}
