'use client';
import NavIconButton from './NavIconButton';
import JoinEntry from './JoinEntry';
import {HostLobbyHeader, HostRound, PlayerRoster, RoomShare} from './HostLobby';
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
async function exportQuiz(q){const questions=await Promise.all(q.questions.map(async x=>{const m=x[3]||{},options={};for(const [i,id] of Object.entries(m.options||{}))options[i]=await image(id);return [x[0],x[1],x[2],{...m,image:await image(m.image),audio:await audio(m.audio),options}]}));return {title:q.title,subject:q.subject,coverImage:q.coverImage?await image(q.coverImage):undefined,questions}}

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

function Rankings({rows=[]}){return <div className="ea-ranking"><div className="ea-row ea-head"><span>Player</span><span>Node</span><span>Score</span></div>{rows.length?rows.map((p,i)=><div className="ea-row" key={i}><span>{i+1}. {p.name}</span><span>{p.node}</span><strong>{p.score}</strong></div>):<p>No players yet.</p>}</div>}

function csvCell(value){let v=String(value??'');if(/^[=+@\-\t\r]/.test(v))v="'"+v;return '"'+v.replace(/"/g,'""')+'"'}
function exportResults(view){const rows=[['Player','Node','Score','Submitted answers','Total questions'],...(view.submissions||[]).map(p=>[p.name,p.node,p.score,Object.keys(p.answers||{}).length,view.total])];const url=URL.createObjectURL(new Blob([rows.map(r=>r.map(csvCell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='quiz-arena-'+view.code+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
function usePoll(fn,enabled,ms=1000){const f=useRef(fn);f.current=fn;useEffect(()=>{if(!enabled)return;let active=true,t;const loop=async()=>{try{await f.current(()=>active)}finally{if(active)t=setTimeout(loop,ms)}};loop();return()=>{active=false;clearTimeout(t)}},[enabled,ms])}
function mergeView(prev,next){if(!prev||next.stage>prev.stage)return next;if(next.stage<prev.stage)return prev;return {...next,question:next.questionUnchanged?prev.question:next.question,answered:prev.answered||next.answered,answer:next.answer||prev.answer,score:next.score===null?null:Math.max(prev.score??0,next.score)}}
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
    const sameRules=(roomRules?.mode||'casual')===selectedMode&&(selectedMode==='official'||(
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
    const packaged=await exportQuiz(quiz);
    if(!mounted.current)return;
    const created=await request(endpoint+'/rooms',{quiz:packaged,host:user.name,rules});
    if(!mounted.current)return;
    const current={...created,quizId:quiz.id};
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
async function advance(){setBusy(true);setError('');try{const v=await request(base+'/host/advance',{code:session.code,hostToken:session.hostToken});setView(old=>old?.serverNow>v.serverNow?old:{...old,...v})}catch(e){setError(e.message)}finally{setBusy(false)}}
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
    <button type="button" className="host-lobby-primary" disabled={busy} onClick={advance}>Start game <span aria-hidden="true">→</span></button>
    {error && <p className="host-lobby-error" role="alert">{error}</p>}
  </div>}
  {session && isLive && <div className="host-lobby-content">
    <HostRound view={view} now={now || Date.now()} busy={busy} onAdvance={advance} onPause={() => control('/host/pause')}/>
    {error && <p className="host-lobby-error" role="alert">{error}</p>}
    <details className="host-lobby-tracking">
      <summary>{resultsTitle}</summary>
      <Rankings rows={view.leaderboard}/>
      <ClassSummary view={view}/>
    </details>
  </div>}
  {session && phase === 'results' && <div className="host-lobby-content host-lobby-results">
    <h2>{resultsTitle}</h2>
    <Rankings rows={view.leaderboard}/>
    <ClassSummary view={view}/>
    {view.rules?.mode === 'casual' && <CasualSharePanel view={view} busy={busy} control={control}/>}
    <section className="host-lobby-tracking">
      <h3>Practice handout</h3>
      {view.rules?.allowPracticeCopy === false ? (
        <p role="status">Separate practice copy sharing was disabled for this quiz.</p>
      ) : view.handoutId ? <p role="status">Practice copy shared with players.</p> : <>
        <p>Players can practice on their own or save the quiz to their Library.</p>
        <button type="button" disabled={busy} onClick={() => control('/host/handout')}>Share practice copy</button>
      </>}
    </section>
    <GradePanel view={view} busy={busy} control={control}/>
    {error && <p className="host-lobby-error" role="alert">{error}</p>}
    <button type="button" className="host-lobby-primary" disabled={busy} onClick={createAnother}>Create another room</button>
  </div>}
</section>;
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

  return <section className="host-lobby-tracking stack">
    <h3>Share casual quiz scores</h3>
    <div className="controls">
      {view.sharedResults ? (
        <p role="status">Final scores and rankings shared with all players.</p>
      ) : (
        <button type="button" className="green" disabled={busy} onClick={() => control('/host/share-casual')}>
          Share final scores with players
        </button>
      )}
      <button type="button" onClick={shareSummary}>Copy / share score summary</button>
      <button type="button" className="yellow" onClick={() => exportResults(view)}>Export results CSV</button>
    </div>
    {copied && <p role="status">{copied}</p>}
  </section>;
}

function AnswerControls({q,disabled,submit}){const [selected,setSelected]=useState([]),[text,setText]=useState('');const multi=['ms','seq'].includes(q.type);return <div className="stack">{q.type==='id'?<input aria-label="Your answer" placeholder="Type your answer" maxLength={500} value={text} disabled={disabled} onChange={e=>setText(e.target.value)}/>:<div className="options game-options">{q.choices.map((c,i)=><button key={i} disabled={disabled} aria-pressed={selected.includes(i)} className={'choice choice-'+i+(selected.includes(i)?' typed-chosen':'')} onClick={()=>multi?setSelected(s=>s.includes(i)?s.filter(x=>x!==i):[...s,i]):submit(i)}><span className="choice-letter">{q.type==='seq'&&selected.includes(i)?selected.indexOf(i)+1:String.fromCharCode(65+i)}</span><span>{c}{q.options?.[i]&&<img className="ea-question-image" src={q.options[i]} alt="Answer image"/>}</span></button>)}</div>}{q.type==='seq'&&<p>Order: {selected.map(i=>q.choices[i]).join(' → ')}</p>}{(multi||q.type==='id')&&<button className="yellow" disabled={disabled||(q.type==='id'?!text.trim():q.type==='seq'?selected.length!==q.choices.length:!selected.length)} onClick={()=>submit(q.type==='id'?text:selected)}>Submit answer</button>}</div>}
export function EdgeJoin({user,Pixel,dark,onBack,initialCode='',onResult,onPractice,onSavePractice,getSavedPractice,canSavePractice=true}){const [code,setCode]=useState(initialCode),[displayName,setDisplayName]=useState(user.name),[base,setBase]=useState(''),[assignment,setAssignment]=useState(null),[view,setView]=useState(null),[discovery,setDiscovery]=useState([]),[reason,setReason]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[connected,setConnected]=useState(false),[ranking,setRanking]=useState([]),[opponents,setOpponents]=useState([]),[localRanks,setLocalRanks]=useState([]),[clockOffset,setClockOffset]=useState(0);const [grade,setGrade]=useState(null),[best,setBest]=useState(null),[handoutId,setHandoutId]=useState(null),[resumedNotice,setResumedNotice]=useState(false),[pendingTargetCard,setPendingTargetCard]=useState(null);const now=useClock(Boolean(assignment)),recorded=useRef(false),viewRef=useRef(null),prevPhaseRef=useRef(null);viewRef.current=view;useEffect(()=>{setBase(coordinator());const saved=local('qa-live-active');if(saved&&(!initialCode||initialCode===saved.code)){setAssignment(saved);setCode(saved.code)}},[initialCode]);
const updateCode=useCallback(next=>{setCode(next);setError('')},[]);
async function join(e){e?.preventDefault();if(busy||!base)return;if(!/^\d{6}$/.test(code))return setError('Enter all six digits.');setBusy(true);setError('');try{const previous=local('qa-live-assignment:'+code);if(previous){setAssignment(previous);save('qa-live-active',previous);return}const r=await request(base+'/nodes?room='+code);const location=await locate();const results=await Promise.all(r.nodes.map(n=>probe(n,code)));const eligible=results.filter(n=>n.ms!==null);let useDistance=!!(location&&eligible.length&&eligible.every(n=>Number.isFinite(n.lat)&&Number.isFinite(n.lon))&&location.accuracy<=100);if(useDistance){for(const n of eligible)n.distance=distance(location,n);const ranked=eligible.map(n=>n.distance).sort((a,b)=>a-b);if(ranked.length>1&&ranked[1]-ranked[0]<=2*location.accuracy)useDistance=false}eligible.sort((a,b)=>useDistance?a.distance-b.distance||a.ms-b.ms:a.ms-b.ms);setDiscovery(results);setReason(useDistance?'Physical proximity, then latency':'Network proximity (latency fallback)');if(!eligible.length)throw Error('No eligible node is reachable');const a=await request(base+'/join',{code,player:playerKey(),name:displayName.trim()||user.name,node:eligible[0].id});save('qa-live-assignment:'+code,a);save('qa-live-active',a);setAssignment(a)}catch(e){setError(e.message)}finally{setBusy(false)}}
usePoll(async alive=>{try{const v=await request(assignment.url+'/player/state',{token:assignment.token,knownStage:viewRef.current?.question?viewRef.current.stage:null});if(alive()){if(prevPhaseRef.current==='paused'&&v.phase==='question'){setResumedNotice(true);setTimeout(()=>setResumedNotice(false),3500)}prevPhaseRef.current=v.phase;setView(prev=>mergeView(prev,v));setClockOffset(v.serverNow-Date.now());setConnected(true);setError('')}}catch(e){if(alive()){setConnected(false);setError('Connection interrupted. Retrying original Node '+assignment.node+' only. '+e.message)}}},!!assignment,550);
usePoll(async alive=>{try{const r=await request(base+'/leaderboard?room='+assignment.code);if(alive()){setRanking(r.leaderboard||[]);setOpponents(r.opponents||[])}}catch{}},!!assignment&&!!base,1500);
usePoll(async alive=>{try{const r=await request(assignment.url+'/local-leaderboard?room='+assignment.code);if(alive())setLocalRanks(r)}catch{}},!!assignment,2000);
usePoll(async alive=>{try{const g=await request(base+'/player/grade',{token:assignment.token});if(alive())setGrade(g)}catch{}},!!assignment&&!!base&&view?.phase==='results'&&view?.rules?.mode==='official',1500);
usePoll(async alive => {
  try {
    const {id} = await request(base + '/player/handout', {token: assignment.token});
    if (alive()) setHandoutId(id);
  } catch {}
}, !!assignment && !!base && view?.phase === 'results' && !handoutId, 1500);
useEffect(()=>{if(view?.phase==='results'&&view.rules?.mode!=='official'&&!recorded.current&&assignment){recorded.current=true;if(view.quizKey){const bestKey='qa-live-best:'+view.quizKey;const previous=local(bestKey,0);const value=Math.max(previous,view.score);save(bestKey,value);setBest(value)}const k='qa-live-recorded:'+assignment.code;if(!local(k,false)){save(k,true);onResult?.({quizId:'edge-'+assignment.code,title:view.title,score:view.score,maxPoints:view.maximum,correctCount:view.correctCount,total:view.total,mode:'multiplayer',date:new Date().toISOString()})}}},[view,assignment,onResult]);
async function submit(answer){if(busy||!connected)return;setBusy(true);setError('');try{const v=await request(assignment.url+'/player/answer',{token:assignment.token,stage:view.stage,answer,knownStage:view.stage});setView(prev=>mergeView(prev,v));setClockOffset(v.serverNow-Date.now())}catch(e){setError(e.message)}finally{setBusy(false)}}
async function activateMystery(card,target=null){if(busy||!connected||!base)return;setBusy(true);setError('');try{const r=await request(base+'/player/mystery',{token:assignment.token,card,target});setPendingTargetCard(null);if(r.view){setView(prev=>mergeView(prev,r.view));setClockOffset(r.view.serverNow-Date.now())}}catch(e){setError(e.message)}finally{setBusy(false)}}
function leave(){if(view?.phase!=='results'&&!confirm('Leave this screen? Your node assignment stays locked; you can resume the same room.'))return;if(view?.phase==='results'){localStorage.removeItem('qa-live-active');localStorage.removeItem('qa-live-assignment:'+assignment.code)}onBack()}
if (!assignment) return <JoinEntry code={code} onCodeChange={updateCode} displayName={displayName}
  onNameChange={setDisplayName} defaultName={user.name} dark={dark} error={error} busy={busy}
  ready={Boolean(base)} onJoin={join} onBack={onBack}/>;
const remaining=Math.max(0,Math.ceil((((view?.end||0)-(view?.freezeMs||0))-(view?.pauseAt||now+clockOffset))/1000)),q=view?.question,phase=view?.phase;
const rivals=opponents.filter(o=>o.player!==assignment.player);
const cardLabels={double:'Double Strike (2× next)',shield:'Shield (Life & Attack guard)'};
return <section className="mp-arcade mp-lobby mp-unified ea">
  <NavIconButton inHeader exit label="Leave room screen" onClick={leave}/>
  <article className="mp-cabinet mp-purple mp-lobby-console">
    <Banner Pixel={Pixel} title={phase==='results'?'GAME RESULTS':phase==='paused'?'GAME PAUSED':q?'QUIZ IN PROGRESS':'GET READY'}
      sub={phase==='paused'?'The host paused the quiz. Your timer and answers are held.':'Your assigned edge node stays locked throughout the quiz.'}/>
    <div className={'ea-panel ea-connection'+(connected?' ea-connected':' ea-reconnecting')}><div className="ea-connection-main"><ArtIcon name="lock"/><div><strong>Node {assignment.node} · Assignment locked</strong><p role="status">{connected?'Connected to original edge node':'Reconnecting to original edge node'}</p></div></div><strong className="ea-score-chip">{view?.rules?.mode==='official'?'Official assessment':`${view?.score??0} pts`}</strong></div>{reason&&<div className="ea-panel"><PanelTitle icon="wifi">Node discovery</PanelTitle><small>{reason}</small><NodeTiles nodes={discovery} assigned={assignment.node}/></div>}{phase==='results'&&view?.rules?.mode==='official'?<div className="ea-panel stack"><h2>{grade?.released?`${grade.score} / ${grade.maximum} points`:'Submission complete'}</h2><p>{grade?.released?'Your score is available.':'Your score is private until the host releases it.'}</p></div>:phase==='results'?<div className="ea-panel"><h2>{view.score} / {view.maximum} points</h2><p>Quiz complete. Overall rankings update when nodes synchronize. Bonus-enabled rooms display a theoretical points cap.</p>{best!==null&&<p>Personal best for these quiz settings: {best} points</p>}{(view.rules?.leaderboard!==false||view.sharedResults)&&<><h3>Node {assignment.node} leaderboard</h3><Rankings rows={localRanks}/></>}</div>:q?<div className="ea-panel stack ea-gameplay"><div className="ea-question-head"><strong>Question {view.stage+1} of {view.total}</strong><strong className="ea-timer"><ArtIcon name="clock"/>{remaining}s{view.freezeMs?' (-5s)':''} · {q.points} pts</strong></div>{phase==='paused'&&<div className="ea-paused-banner" role="status" aria-live="polite"><strong>Quiz paused by host</strong><span>Wait for the host to resume. Remaining time ({remaining}s) is frozen.</span></div>}{resumedNotice&&phase==='question'&&<p className="ea-card-notice" role="status">Quiz resumed — continue answering!</p>}{view.cardNotice&&<p className="ea-card-notice" role="status">{view.cardNotice}</p>}{view.rules?.mode==='casual'&&<div className="ea-casual-stats">{view.rules.survival&&<strong>Lives: {view.lives??3}/3</strong>}<strong>Streak: {view.streak??0}</strong>{view.card&&<strong>Active card: {cardLabels[view.card]||view.card}</strong>}{view.eliminated&&<strong>Survival run ended — wait for results</strong>}</div>}{view.rules?.mode==='casual'&&view.rules.mystery&&view.mysteryPending&&<div className="ea-mystery-tray"><strong>3-Streak Mystery Card Earned! Pick one to activate immediately:</strong><div className="ea-mystery-grid">{[['double','Double Strike','2× points on next correct answer'],['shield','Shield','Protect 1 life & block 1 rival attack'],['steal','Score Steal','Steal 10% (5–25 pts) from a rival'],['freeze','Time Freeze','Cut 5s from a rival’s answer timer']].map(([id,label,desc])=><button key={id} type="button" className="ea-mystery-card" disabled={busy||((id==='steal'||id==='freeze')&&!rivals.length)} onClick={()=>id==='steal'||id==='freeze'?setPendingTargetCard(id):activateMystery(id)}><strong>{label}</strong><small>{desc}</small></button>)}</div>{pendingTargetCard&&<div className="stack"><small>Choose a rival for {pendingTargetCard==='steal'?'Score Steal':'Time Freeze'}:</small><div className="controls">{rivals.map(o=><button key={o.player} type="button" className="yellow" disabled={busy} onClick={()=>activateMystery(pendingTargetCard,o.player)}>{o.name}{o.score!==null?` (${o.score} pts)`:''}</button>)}<button type="button" onClick={()=>setPendingTargetCard(null)}>Cancel</button></div></div>}</div>}<h2>{q.text}</h2>{q.image&&<img className="ea-question-image" src={q.image} alt="Question image"/>}{q.audio&&<audio controls preload="metadata" src={q.audio}/>}<AnswerControls key={view.stage} q={q} disabled={busy||!connected||view.answered||view.eliminated||phase!=='question'||remaining===0} submit={submit}/>{view.answered?<p role="status">{view.rules?.mode==='official'?'Answer recorded. Waiting for next question.':`${view.answer.correct?'Correct':'Incorrect'} · +${view.answer.points} points. Waiting for next question.`}</p>:phase==='paused'?null:phase==='locked'||remaining===0?<p>Time is up. Waiting for the host.</p>:null}</div>:<div className="ea-panel"><h2>{view?.title||'Connecting to your assigned node'}</h2><p>Waiting for the host to start the game.</p></div>}{phase === 'results' && handoutId && <PlayerHandout key={handoutId} id={handoutId} base={base}
      token={assignment.token} savedQuiz={getSavedPractice(handoutId)} canSavePractice={canSavePractice}
      onPractice={onPractice} onSave={onSavePractice}/>}
    {(view?.rules?.leaderboard!==false||view?.sharedResults)&&view?.rules?.mode!=='official'&&<div className="ea-panel"><PanelTitle icon="trophy">{view?.sharedResults?'Shared overall leaderboard':'Live overall leaderboard'}</PanelTitle><Rankings rows={ranking}/></div>}{phase==='results'&&<ChallengeForm base={base} assignment={assignment} view={view} closed={grade?.released||view?.sharedResults}/>}{error&&<p role="alert" className="ea-error">{error}</p>}</article></section>}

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

function ClassSummary({view}){const players=view?.submissions||[],questions=view?.questions||[];if(!players.length)return null;const answered=players.reduce((n,p)=>n+Object.keys(p.answers||{}).length,0),total=players.length*questions.length;return <div className="ea-class-summary stack"><h3>Class performance</h3><p>{players.length} players · {answered} / {total} submissions</p><h4>Question difficulty and missed answers</h4>{questions.map((q,i)=>{const entries=players.map(p=>p.answers?.[i]),count=entries.filter(a=>a?.correct).length,miss=entries.filter(a=>!a).length;return <div key={i} className="ea-chart-row"><b>Q{i+1}</b><progress max={players.length} value={count}/><small>{count} correct · {miss} missing</small></div>})}<h4>Missed submissions per question</h4>{questions.map((q,i)=>{const missed=players.filter(p=>!p.answers?.[i]).length;return <div className="ea-chart-row" key={i}><b>Q{i+1}</b><progress max={players.length} value={missed}/><small>{missed} missing</small></div>})}<h4>Class heatmap</h4><div className="ea-heat-scroll"><table><thead><tr><th>Player</th>{questions.map((q,i)=><th key={i}>Q{i+1}</th>)}</tr></thead><tbody>{players.map(p=><tr key={p.player}><th>{p.name}</th>{questions.map((q,i)=><td key={i} className={p.answers?.[i]?.correct?'ea-cell-good':p.answers?.[i]?'ea-cell-bad':'ea-cell-missing'}>{p.answers?.[i]?.correct?'✓':p.answers?.[i]?'×':'–'}</td>)}</tr>)}</tbody></table></div><h4>Mean response time (seconds)</h4>{questions.map((q,i)=>{const values=players.map(p=>p.answers?.[i]?.responseMs).filter(Number.isFinite),mean=values.length?values.reduce((a,b)=>a+b,0)/values.length/1000:0;return <div className="ea-chart-row" key={i}><b>Q{i+1}</b><progress max={Math.max(1,mean,...questions.map((_,j)=>Math.max(0,...players.map(p=>(p.answers?.[j]?.responseMs||0)/1000))))} value={mean}/><small>{values.length?mean.toFixed(2)+'s':'No submissions'}</small></div>})}</div>}
function GradePanel({view,busy,control}){const [player,setPlayer]=useState(''),[stage,setStage]=useState(0),[points,setPoints]=useState('');const selected=view.submissions?.find(p=>p.player===player);const isOfficial=view.rules?.mode==='official';const hasAcceptedCasual=!isOfficial&&(view.challenges||[]).some(c=>c.status==='accepted');const locked=view.released||view.sharedResults;return <div className="stack"><ChallengeReview view={view} busy={busy} control={control}/>{(isOfficial||hasAcceptedCasual)&&<><h3>{isOfficial?'Grading center':'Challenge score adjustment'}</h3>{locked?<p>{isOfficial?'Scores released. Further edits are locked.':'Final scores shared. Further edits are locked.'}</p>:<><label>Player<select value={player} onChange={e=>setPlayer(e.target.value)}><option value="">Choose player</option>{view.submissions?.map(p=><option key={p.player} value={p.player}>{p.name}</option>)}</select></label><label>Question<select value={stage} onChange={e=>setStage(Number(e.target.value))}>{view.questions?.map((q,i)=><option key={i} value={i}>Q{i+1}: {q.text}</option>)}</select></label>{selected&&<p>Submitted: {displaySubmission(view.questions?.[stage],selected.answers?.[stage]?.submitted)} · Current points: {selected.overrides?.[stage]??selected.answers?.[stage]?.points??0}</p>}<label>Override points<input type="number" min="0" max={view.questions?.[stage]?.points??0} step="0.01" value={points} onChange={e=>setPoints(e.target.value)}/></label><button disabled={busy||!selected||points===''||Number(points)<0||Number(points)>(view.questions?.[stage]?.points??0)} onClick={()=>control('/host/grade',{player,stage,points:Number(points)})}>Save manual grade</button>{isOfficial&&<button className="green" disabled={busy} onClick={()=>{if(confirm('Release final scores? Further adjustments will be locked.'))control('/host/release')}}>Release scores</button>}</>}</>}</div>}

function ChallengeForm({base,assignment,view,closed}){const [stage,setStage]=useState(0),[reason,setReason]=useState(''),[status,setStatus]=useState(''),[rows,setRows]=useState([]),[busy,setBusy]=useState(false);async function refresh(){try{const r=await request(base+'/player/challenges',{token:assignment.token});setRows(r.challenges)}catch(e){setStatus(e.message)}}usePoll(async alive=>{try{const r=await request(base+'/player/challenges',{token:assignment.token});if(alive())setRows(r.challenges)}catch{}},!!base,2000);async function submit(){setBusy(true);try{await request(base+'/player/challenge',{token:assignment.token,stage,reason});setReason('');setStatus('Challenge submitted');await refresh()}catch(e){setStatus(e.message)}finally{setBusy(false)}}return <div className="ea-panel stack"><h3>Challenge an answer</h3>{!closed&&<><label>Question<select value={stage} onChange={e=>setStage(Number(e.target.value))}>{Array.from({length:view.total},(_,i)=><option key={i} value={i}>Question {i+1}</option>)}</select></label><textarea value={reason} maxLength={500} onChange={e=>setReason(e.target.value)} placeholder="Explain the issue"/><button disabled={busy||!reason.trim()} onClick={submit}>Submit challenge</button></>}{status&&<p role="status">{status}</p>}{rows.map(c=><p key={c.id}>Q{c.stage+1}: {c.status} {c.note||''}</p>)}</div>}
function ChallengeReview({view,busy,control}){const [notes,setNotes]=useState({});return <div className="stack"><h3>Challenge review</h3>{!(view.challenges||[]).length&&<p>No challenges submitted.</p>}{view.challenges?.map(c=><div className="ea-panel stack" key={c.id}><b>{c.name} · Q{c.stage+1} · {c.status}</b><p>{c.reason}</p>{c.status==='pending'&&!view.released&&!view.sharedResults&&<><input value={notes[c.id]||''} onChange={e=>setNotes(n=>({...n,[c.id]:e.target.value}))} placeholder="Review note"/><div className="controls"><button disabled={busy} onClick={()=>control('/host/challenge',{challenge:c.id,decision:'accepted',note:notes[c.id]})}>Accept</button><button disabled={busy} onClick={()=>control('/host/challenge',{challenge:c.id,decision:'rejected',note:notes[c.id]})}>Reject</button></div><small>Adjust points in the score panel below if accepted.</small></>}</div>)}</div>}

function displaySubmission(q,a){if(a===undefined||a===null)return 'No answer';if(!q)return String(a);if(q.type==='id')return String(a);if(Array.isArray(a))return a.map(i=>q.choices?.[i]??String(i)).join(q.type==='seq'?' → ':', ');return q.choices?.[a]??String(a)}
