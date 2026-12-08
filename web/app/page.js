'use client';
import {survivalStats,survivalTime} from './SurvivalRules.mjs';
import NavIconButton, {ArrowIcon} from './NavIconButton';
import {useState,useEffect,useRef} from 'react';
import './arcade-hub.css';
import './multiplayer.css';
import './quiz-editor.css';
import './gold-lobby.css';
import {valid,correct,answerText,solution,points,totalPoints,accuracy,scoreText,kind,withSharedQuestionTime} from './QuestionTypes';
import TypedAnswers from './TypedAnswers';
import QuizEditor from './QuizEditor';
import {Photo} from './QuizMedia';
import {QuizAudio} from './QuizAudio';
import AIQuizDraft from './AIQuizDraft';
import {StudyDeck,QuestionBank,SoloHub,SoloCreate} from './ArenaLearning';
import {PracticeSetup,MaterialBuilder,SoloProgress,SoloPreferences,FlashcardBuilder,SoloReward,RewardsPanel,SyncPanel,downloadJSON} from './SoloTools';
import {localRead,localWrite,localDay,bookmarkKey,uniqueId,studyRecord,mergeStudyLog,mergeHistory,mergeSchedule,exportBackup,validateBackup,restoreBackup,progressSnapshot,parseProgressSnapshot,soloXP} from './SoloData';
import {downloadOffline} from './SoloOffline';
import {EdgeHost,EdgeJoin} from './EdgeArena';
import {isPracticeOnly} from './PracticeHandout.mjs';
import {GameSetup,ModeratorPreview} from './ModeratorSetup';
import HostProgress from './HostProgress';
import HowToPlay from './HowToPlay';
import SavedHostQuizzes from './SavedHostQuizzes';
import M from './manifest.json';
import CharacterPicker from './CharacterPicker';
import ArcadeEntry from './ArcadeEntry';
import AdminAccess,{QuizApprovalsPanel} from './AdminAccess';
import {isSupabaseConfigured} from './SupabaseClient';
import {
  deleteCloudQuiz,
  fetchCloudSessionUser,
  isUuid,
  loadCloudAccessPolicy,
  loadCloudAuditLogs,
  loadCloudProfiles,
  loadCloudQuizzes,
  mergeAuditLogs,
  recordCloudAuditLog,
  reviewCloudQuiz,
  saveCloudQuiz,
  signOutSupabase,
  syncCloudAttempt,
} from './SupabaseSync';
import {
  ACCOUNTS_STORAGE_KEY,
  AUDIT_STORAGE_KEY,
  POLICY_STORAGE_KEY,
  PERMISSIONS,
  QUIZ_STATUS_LABELS,
  ROLE_LABELS,
  appendAuditEntry,
  canHostQuiz,
  guestSessionUser,
  hasPermission,
  normalizeAccounts,
  normalizePolicy,
  quizStatus,
  resolvePermissions,
  sessionUserFromAccount,
} from './AccessControl.mjs';
import glyphs from './glyphs';
const defaults=Object.fromEntries(M.layerOrder.map(k=>[k,M.layers[k][0].id]));
const sample={id:'starter',title:'General knowledge',questions:[['Which number is prime?',['4','7','9','12'],1],['What planet is known as the Red Planet?',['Earth','Venus','Mars','Jupiter'],2],['How many sides does a hexagon have?',['5','6','7','8'],1],['Which is a web markup language?',['HTML','SQL','Python','C'],0],['What is 8 × 7?',['54','56','64','48'],1]]};

const iconPixels={"home":[".......##.......","......####......",".....######.....","....########....","...##########...","..############..",".##############.","...##......##...","...##......##...","...##.####.##...","...##.####.##...","...##.####.##...","...##.####.##...","...####..####..."],"multiplayer":["...####..####...","..######.#####..","..######.#####..","..######.#####..","...####..####...","................","..######.#####..",".########.#####.",".########.#####.",".########.#####.",".########.#####."],"solo":[".....######.....","...##......##.##","..##........###.",".##..####..###..",".##.##..####....","##.##..###...###","##.##.###.##.###","##.##..##.##.###","##..######...###",".##..........##.",".##..........##.","..##........##..","...##########..."],"trophy":["...##########...","####........####","##.#........#.##","##.#........#.##","##.#........#.##",".###........###.","..###......###..","....##....##....",".....######.....",".......##.......",".......##.......",".......##.......","....########....","....########...."],"character":["....########....","...##########...","..###......###..","..##........##..",".###.##..##.###.",".###.##..##.###.","..##........##..","..##..####..##..","...##########...",".....######.....","...##########...","..###.####.###..","..##..####..##..","......####......"],"profile":["################","##............##","##..###.......##","##.#####.####.##","##.#####......##","##..###..####.##","##.......####.##","##.#####......##","##.#####.####.##","##............##","################"],"settings":["......####......","..##..####..##..",".##############.",".##############.","..####....####..","######....######","#####......#####","#####......#####","######....######","..####....####..",".##############.",".##############.","..##..####..##..","......####......"],"help":[".....######.....","...##......##...","..##..####..##..",".##..##..##..##.",".##......##..##.","##......##....##","##.....##.....##","##.....##.....##","##............##",".##....##....##.",".##....##....##.","..##........##..","...##......##...",".....######....."],"book":[".######..######.","##....####....##","##.....##.....##","##.###.##.###.##","##.....##.....##","##.###.##.###.##","##.....##.....##","##.###.##.###.##","##.....##.....##","##....####....##",".######..######."],"logout":[".########.......",".##....##.......",".##....##..##...",".##....##...##..",".##....##....##.",".##...##########",".##...##########",".##....##....##.",".##....##...##..",".##....##..##...",".##....##.......",".########......."],"flame":[".......##.......","......###.......","......####......",".....#####......","..##.######.....","..##########....",".###########....",".#####..#####...",".####....####...",".###..##..###...","..##..##..##....","...##....##.....","....######......"]};
function ArenaIcon({name}){const rows=iconPixels[name]||iconPixels.help;return <svg className="arena-icon" viewBox="0 0 16 16" fill="currentColor" shapeRendering="crispEdges" aria-hidden="true">{rows.flatMap((row,y)=>Array.from(row,(pixel,x)=>pixel==='#'?<rect key={`${x}-${y}`} x={x} y={y+Math.floor((16-rows.length)/2)} width="1" height="1"/>:null))}</svg>}
const navGroups=[['PLAY',[['dashboard','Dashboard','home'],['multiplayer','Multiplayer','multiplayer'],['solo','Solo Mode','solo']]],['LEARNING',[['learning','My Learning','learning'],['library','Study Library','book']]],['COLLECTION',[['achievements','Achievements','trophy'],['characters','Character Studio','character']]],['SUPPORT',[['help','How to play','help']]]];
const nav=[...navGroups.flatMap(g=>g[1]),['profile','Profile','profile'],['settings','Settings','settings']];
iconPixels.learning=['.......##.......','.....######.....','...##########...','.##############.','...##########...','.....######.##..','.....##..##.##..','.....######.##..','......####..##..','............##..'];
iconPixels.admin=['....########....','..############..','..##........##..','..##..####..##..','..##..####..##..','..##........##..','...###....###...','....########....','.....######.....','......####......'];
const badgeNames=['first-win','streak','speedster','champion','perfect-score','explorer','quiz-master','team-player'];
const dashboardModes = [
  { destination: 'multiplayer', tag: 'Compete', icon: 'multiplayer', title: 'Multiplayer', description: 'Join a live room, host a quiz, or challenge friends in real time.', action: 'Play Multiplayer', artWidth: 540, artHeight: 200 },
  { destination: 'solo', tag: 'Practice', icon: 'solo', title: 'Solo Mode', description: 'Practice at your own pace and build confidence one quiz at a time.', action: 'Start Practice', artWidth: 460, artHeight: 254 },
];
const dashboardDate = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
const img=(p)=>'/assets/'+p+'.png';
const read=(k,d)=>{try{return JSON.parse(localStorage.getItem('qa-retro3-'+k))??d}catch{return d}};
const write=(k,v)=>{try{localStorage.setItem('qa-retro3-'+k,JSON.stringify(v));return true}catch{return false}};
const rawRead=(k,d)=>{try{return JSON.parse(localStorage.getItem(k))??d}catch{return d}};
const rawWrite=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v));return true}catch{return false}};
const day=()=>{let d=new Date();return `${d.getFullYear()}-${d.getMonth()+1}-${d.getDate()}`};
function Pixel({text}){let x=0,rects=[];for(const c of text){let rows=(glyphs[c]||(c==='?'?'01110/10001/00001/00010/00100/00000/00100':c==='!'?'11/11/11/11/11/00/11':null))?.split('/');if(!rows){x+=4;continue}rows.forEach((r,y)=>[...r].forEach((v,i)=>{if(v==='1')rects.push(<rect key={`${x+i}-${y}`} x={x+i} y={y} width="1" height="1"/>)}));x+=rows[0].length+1}return <svg className="pixel" viewBox={`0 0 ${x} 7`} role="img" aria-label={text} fill="currentColor" shapeRendering="crispEdges">{rects}</svg>}
function Avatar({chosen,small=false,transparent=false}){return <div className={'avatar '+(small?'mini':'')+(chosen.soloReward?' qa-avatar-rewarded':'')} role="img" aria-label="Player character">{M.layerOrder.filter(k=>!transparent||k!=='background').map(k=><img key={k} alt="" src={'/'+(M.layers[k].find(a=>a.id===chosen[k])||M.layers[k][0]).src}/>)}<SoloReward id={chosen.soloReward}/></div>}
// Presentation and optional local sound only; App retains all scoring and timing.
function PracticeArcade({game,idx,seconds,answer,score,responses,chosen,user,pick,next,exit,paused,togglePause,onBookmark,bookmarked,preferences,onMystery}){
 const q=game.questions[idx],last=idx===game.questions.length-1;
 const survival=game.practiceOptions?.style==='survival';
 const result=answer===null?'waiting':game.survivalUsed?.[idx]==='skip'?'skipped':answer===-1?'timeout':correct(q,answer)?'correct':'wrong';
 const urgent=!paused&&result==='waiting'&&seconds>0&&seconds<=5;
 const recorded=answer===null?responses:[...responses,answer];
 const stats=survival?survivalStats(game.questions,recorded,game.survivalUsed,correct,points):null; const [mysteryOpen,setMysteryOpen]=useState(false);
 useEffect(()=>setMysteryOpen(false),[idx]);
 let streak=0;for(let j=recorded.length-1;j>=0&&correct(game.questions[j],recorded[j]);j--)streak++;
 const [sound,setSound]=useState(false);const audio=useRef(null),stage=useRef(null),lastCue=useRef('');
 useEffect(()=>{setSound(read('practice-sound',false)===true);return()=>{const c=audio.current;if(c){audio.current=null;setTimeout(()=>{try{c.close().catch(()=>{})}catch{}},650)}}},[]);
 function unlock(enabled=sound){if(!enabled)return;try{const C=window.AudioContext||window.webkitAudioContext;if(!C)return;if(!audio.current||audio.current.state==='closed')audio.current=new C();if(audio.current.state==='suspended')audio.current.resume().catch(()=>{})}catch{}}
 function cue(name){const c=audio.current;if(!sound||!c||c.state!=='running')return;try{const notes={click:[450],correct:[523.25,659.25,783.99],wrong:[260,196],tick:[420],next:[440,587],finish:[523,659,784,1046]}[name]||[];notes.forEach((hz,i)=>{const o=c.createOscillator(),g=c.createGain(),t=c.currentTime+i*.085;o.type='triangle';o.frequency.value=hz;g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(.035,t+.012);g.gain.exponentialRampToValueAtTime(.0001,t+.10);o.connect(g);g.connect(c.destination);o.start(t);o.stop(t+.11)})}catch{}}
 // Browser audio is opt-in. Do not play effects over attached question audio.
 function playCue(name){if(Array.from(stage.current?.querySelectorAll('audio')||[]).some(el=>!el.paused&&!el.ended))return;cue(name)}
 useEffect(()=>{const id=idx+':'+result+':'+(urgent?seconds:'');if(lastCue.current===id)return;lastCue.current=id;if(!sound)return;if(result==='correct')playCue('correct');else if(result==='wrong'||result==='timeout')playCue('wrong');else if(urgent)playCue('tick')},[idx,result,urgent,seconds,sound]);
 function toggleSound(){const enabled=!sound;setSound(enabled);write('practice-sound',enabled);if(enabled)unlock(true)}
 function onPick(value){if(paused||answer!==null||seconds===0)return;unlock();if(kind(q)==='id')playCue('click');pick(value)}
 const advanceRef=useRef(null);advanceRef.current=()=>{if(!paused&&answer!==null){playCue(last||stats?.lives===0?'finish':'next');next()}};
 useEffect(()=>{if(paused||answer===null)return;const timer=setTimeout(()=>advanceRef.current?.(),650);return()=>clearTimeout(timer)},[idx,answer,paused]);
 useEffect(()=>{if(!preferences?.keyboard)return;const key=e=>{if(e.repeat||e.altKey||e.ctrlKey||e.metaKey||e.target?.isContentEditable||/INPUT|TEXTAREA|SELECT|BUTTON/.test(e.target?.tagName||''))return;if(e.key.toLowerCase()==='p'&&answer===null){e.preventDefault();togglePause()}else if(e.key.toLowerCase()==='b'){e.preventDefault();onBookmark()}};window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key)},[preferences?.keyboard,answer,paused,idx,bookmarked]);
 const clock=<div className={'qa-p2-clock'+(urgent?' urgent':'')}><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="12" cy="13" r="8"/><path d="M12 8v5l3 2M9 2h6"/></svg><span className="qa-focus-time-label">{urgent?'Hurry!':'Time left'}</span><strong>{seconds<0?'Untimed':String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0')}</strong></div>;
 const mysteryControl=survival&&game.practiceOptions.mystery&&<div className="qa-mystery-strip"><button className="qa-cabinet-mystery-button" type="button" aria-expanded={mysteryOpen} disabled={!stats.available||answer!==null||paused||seconds<=0||!!game.survivalUsed?.[idx]} onClick={()=>setMysteryOpen(v=>!v)}><svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M3 7h18v5H3zM5 12v9h14v-9M12 7v14M12 7C2 7 6 0 12 7c6-7 10 0 0 0Z"/></svg><span><b>Mystery Card</b><small>{stats.available} available</small></span></button>{mysteryOpen&&answer===null&&!paused&&!game.survivalUsed?.[idx]&&<div className="qa-mystery-choices">{[["life","Life Boost","Restore one lost life"],["time","Time Boost","Add 10 seconds"],["skip","Skip Card","Protect a life"]].map(([id,title,desc])=><button key={id} disabled={id==="life"&&stats.lives===3} onClick={()=>{onMystery(id);setMysteryOpen(false)}}><b>{title}</b><small>{desc}</small></button>)}</div>}</div>;
 return <section ref={stage} className={"game-stage arcade-play qa-practice-two qa-arcade-rev"+(survival?" qa-cabinet-survival":"")}  onPointerDownCapture={()=>unlock()} onKeyDownCapture={()=>unlock()} onClickCapture={e=>{if(answer===null&&seconds>0&&e.target.closest?.('.choice')){unlock();playCue('click')}}}>
  <div className="qa-p2-header"><NavIconButton exit label="Exit quiz" onClick={exit} className="qa-focus-exit"/><div className="qa-p2-heading">{survival?<svg className="qa-cabinet-shield" viewBox="0 0 48 48" width="44" height="44" aria-hidden="true" shapeRendering="crispEdges"><path fill="#211d18" d="M8 4h32v5h5v22h-5v7h-7v5H15v-5H8v-7H3V9h5z"/><path fill="#efaa27" d="M8 9h32v21h-5v7h-7v5h-8v-5h-7v-7H8z"/><path fill="#b94335" d="M13 13h22v15h-5v7H18v-7h-5z"/><path fill="#ffe291" d="M16 17h4v4h8v-4h4v12H16z"/><path fill="#fff4cb" d="M22 14h4v9h-4z"/></svg>:<img src={img('brand/logo-dark')} alt="Quiz Arena"/>}<div className="qa-cabinet-title"><h1>{survival?"Survival Challenge":"Practice Quiz"}</h1>{survival&&<small>{game.title} · {q[3]?.difficulty||"medium"}</small>}</div></div><div className="qa-practice-tools"><button className="qa-cabinet-icon" type="button" title={bookmarked?"Remove bookmark":"Bookmark"} aria-label={bookmarked?"Remove bookmark":"Bookmark"} aria-pressed={bookmarked} onClick={onBookmark}><svg viewBox="0 0 24 24" width="22" height="22" fill={bookmarked?"currentColor":"none"} stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M6 3h12v18l-6-5-6 5z"/></svg></button><button className="qa-cabinet-icon" type="button" title={paused?"Resume":"Pause"} aria-label={paused?"Resume":"Pause"} disabled={answer!==null} onClick={togglePause}><svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true">{paused?<path d="M7 4l14 8-14 8z"/>:<path d="M6 4h4v16H6zM14 4h4v16h-4z"/>}</svg></button><button className="qa-sound" type="button" title={sound?'Mute sound effects':'Enable sound effects'} aria-label={sound?'Mute sound effects':'Enable sound effects'} aria-pressed={sound} onClick={toggleSound}><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 9h4l5-4v14l-5-4H3z"/>{sound?<><path d="M15 9a4 4 0 0 1 0 6"/><path d="M18 6a8 8 0 0 1 0 12"/></>:<path d="m16 9 5 6m0-6-5 6"/>}</svg></button><div className="game-player"><Avatar chosen={chosen} small/><b>{user.name}</b></div></div></div>
  <div className="qa-p2-summary">{!survival&&<h2><ArenaIcon name="book"/><span>{game.title}</span></h2>}<div className="qa-p2-stats"><div><ArenaIcon name="trophy"/><span>Score</span><strong>{survival?stats.score:score+" / "+totalPoints(game)}</strong></div><div><ArenaIcon name="flame"/><span>Streak</span><strong>{survival?stats.streak:streak}</strong></div>{survival&&<><div><span>Lives</span><strong className="qa-life-meter" aria-label={stats.lives+" lives remaining"}>{[0,1,2].map(i=><svg key={i} aria-hidden="true" viewBox="0 0 24 24" width="19" height="19" fill={i<stats.lives?"currentColor":"none"} stroke="currentColor" strokeWidth="2"><path d="M12 21L3.5 12.5C-2 6 6 0 12 6c6-6 14 0 8.5 6.5Z"/></svg>)}</strong></div><div><span>Combo</span><strong>×{stats.combo}</strong></div>{clock}</>}</div>{survival&&mysteryControl}</div>

 <div className="qa-p2-console qa-live-console" data-result={result} data-finale={last&&result==='correct'?'true':'false'}>
   <div className="qa-p2-hud"><div className="qa-p2-progress"><strong>Question {idx+1} of {game.questions.length}</strong><div className={'question-track'+(game.questions.length>20?' qa-long-track':'')} role="group" aria-label="Question progress">{game.questions.length>20?<span className="qa-progress-fill" style={{width:`${(idx+1)/game.questions.length*100}%`}}/>:game.questions.map((question,i)=>{const done=i<recorded.length;const state=done?(correct(question,recorded[i])?'correct-step':'wrong-step'):i===idx?'current':'';return <span key={`step-${i}`} title={`Question ${i+1}: ${done?(state==='correct-step'?'Correct':'Incorrect or timed out'):i===idx?'Current':'Unanswered'}`} className={state}/>})}</div></div>{!survival&&clock}</div>
   <div hidden={paused} style={paused?{display:"none"}:undefined} className="qa-p2-body" data-urgent={urgent?'true':'false'} data-question-type={kind(q)}><article className="question-board" key={`question-${idx}`}><div className="play-mascot"><span className="qa-live-spark" aria-hidden="true"/><Avatar chosen={chosen} transparent/><span className="qa-live-platform" aria-hidden="true"/></div><small className="qa-point-tag">+{points(q)} {points(q)===1?'point':'points'}</small><div className="qa-p2-question"><h2>{q[0]}</h2><Photo id={q[3]?.image}/><QuizAudio key={`audio-${idx}`} id={q[3]?.audio}/></div></article><TypedAnswers key={`answers-${idx}`} q={q} answer={answer} pick={onPick}/></div>
   {paused&&<div className="qa-paused-cover"><h2>Practice paused</h2><p>Your question and timer are paused.</p><button className="yellow" onClick={togglePause}>Resume practice</button></div>}<div className="qa-p2-footer game-feedback qa-auto-feedback"><p role="status" aria-live="polite">{result==='waiting'?<span>{paused?'Paused':'Answer to continue automatically'}</span>:<><span className="qa-live-feedback-icon" aria-hidden="true"/><b>{result==='skipped'?'Skipped — life protected':result==='correct'?`Correct! +${points(q)*(survival?stats.combo:1)} points`:result==='timeout'?'Time is up!':'Not quite.'}</b><span>{last||stats?.lives===0?'Opening results…':'Next question…'}</span></>}</p></div>
  </div>
 </section>
}
function blank(){return ['', ['','','',''],0]}
export default function App(){
const [ready,setReady]=useState(false),[user,setUser]=useState(null),[screen,setScreen]=useState('dashboard'),[theme,setTheme]=useState('light'),[dark,setDark]=useState(false),[collapsed,setCollapsed]=useState(false),[chosen,setChosen]=useState(defaults),[quizzes,setQuizzes]=useState([sample]),[history,setHistory]=useState([]),[streak,setStreak]=useState(1),[notice,setNotice]=useState(''),[name,setName]=useState(''),[register,setRegister]=useState(false),[code,setCode]=useState(''),[room,setRoom]=useState(null),[draft,setDraft]=useState({title:'',questions:[blank()]}),[topic,setTopic]=useState(''),[game,setGame]=useState(null),[idx,setIdx]=useState(0),[seconds,setSeconds]=useState(20),[answer,setAnswer]=useState(null),[score,setScore]=useState(0),[mode,setMode]=useState('solo'),[result,setResult]=useState(null);
const [menu,setMenu]=useState(false),[search,setSearch]=useState(''),[filter,setFilter]=useState('all'),[sort,setSort]=useState('recent'),[favorites,setFavorites]=useState([]),[preview,setPreview]=useState(null),[editing,setEditing]=useState(null),[libraryEdit,setLibraryEdit]=useState(false),[responses,setResponses]=useState([]),[review,setReview]=useState(null);const accountRef=useRef(null);
const [joinFromLink,setJoinFromLink]=useState('');
useEffect(() => {
  const params = new URLSearchParams(location.search);
  if (params.get('leaveRoom') === '1') {
    localStorage.removeItem('qa-live-active');
    window.history.replaceState(window.history.state, '', location.pathname);
    setScreen('multiplayer');
    return;
  }

  let roomCode = params.get('room');
  if (!roomCode) {
    try { roomCode = JSON.parse(localStorage.getItem('qa-live-active') || 'null')?.code; } catch {}
  }
  if (roomCode && /^\d{6}$/.test(roomCode)) {
    setJoinFromLink(roomCode);
    setCode(roomCode);
    setScreen('join');
  }
}, []);
const [soloMode,setSoloMode]=useState('practice');
const [practiceQuiz,setPracticeQuiz]=useState(null),[paused,setPaused]=useState(false),[resumeSession,setResumeSession]=useState(null),[bookmarks,setBookmarks]=useState({}),[soloPrefs,setSoloPrefs]=useState({goal:3,keyboard:true,reminderTime:'18:00'}),[soloReminder,setSoloReminder]=useState(false),[soloReview,setSoloReview]=useState(null);
const [studyLog,setStudyLog]=useState([]),[syncStatus,setSyncStatus]=useState(''),[syncPulse,setSyncPulse]=useState(0),[studyDueOnly,setStudyDueOnly]=useState(false),[scheduleVersion,setScheduleVersion]=useState(0);const syncLatest=useRef(null);syncLatest.current={quizzes,history,studyLog,screen};
useEffect(()=>{setResumeSession(localRead('resume',null));setStudyLog(localRead('studyLog',[]));setBookmarks(localRead('bookmarks',{}));setSoloPrefs(localRead('preferences',{goal:3,keyboard:true,reminderTime:'18:00'}))},[]);
useEffect(()=>{if(ready){if(!localWrite('bookmarks',bookmarks)||!localWrite('preferences',soloPrefs)||!localWrite('studyLog',studyLog))setNotice('Some Solo progress could not be stored locally. Export a backup.');document.documentElement.classList.toggle('qa-solo-text',!!soloPrefs.largeText);document.documentElement.classList.toggle('qa-solo-reduced',!!soloPrefs.reduceMotion)}},[ready,bookmarks,soloPrefs,studyLog]);
useEffect(()=>{if(!ready||!soloPrefs.reminders)return;function check(){const now=new Date(),time=String(now.getHours()).padStart(2,'0')+':'+String(now.getMinutes()).padStart(2,'0');if(time>=soloPrefs.reminderTime&&localRead('reminderSeen','')!==localDay()&&!history.some(r=>r.mode==='solo'&&localDay(new Date(r.date))===localDay())){setSoloReminder(true);localWrite('reminderSeen',localDay())}}check();const t=setInterval(check,30000);return()=>clearInterval(t)},[ready,soloPrefs,history]);
function saveSession(){if(screen==='game'&&mode==='solo'&&game){const data={game,idx,seconds,answer,score,responses};setResumeSession(data);localWrite('resume',data)}}
useEffect(()=>{saveSession()},[screen,game,idx,seconds,answer,score,responses]);
function resumePractice(){const r=resumeSession;if(!r?.game?.questions?.length)return;setGame(r.game);setMode('solo');setIdx(r.idx);setSeconds(r.seconds);setAnswer(r.answer);setScore(r.score);setResponses(r.responses);setPaused(false);setScreen('game')}
function discardResume(){setResumeSession(null);localWrite('resume',null)}
function openPractice(q){setPracticeQuiz(q);go('soloSetup')}
function savePracticeCopy(quiz) {
  if (!hasPermission(user, 'copyForPractice', accessPolicy)) {
    denyAccess('Your role does not have permission to save a separate practice copy.', 'join');
    throw Error('Practice copy permission required.');
  }
  if (quizzes.some(q => q.id === quiz.id)) return;
  const updated = [...quizzes, quiz];
  if (!write('quizzes', updated)) throw Error('Could not save the practice copy to your Library.');
  setQuizzes(updated);
}
function duplicateQuiz(quiz) {
  if (isPracticeOnly(quiz) && !hasPermission(user, 'copyForPractice', accessPolicy)) {
    denyAccess('Your role does not have permission to copy practice quizzes.', screen);
    return;
  }
  if (!isPracticeOnly(quiz) && !hasPermission(user, 'createQuizzes', accessPolicy)) {
    denyAccess('Quiz creation is not enabled for your role.', screen);
    return;
  }
  setQuizzes(old => [...old, {...quiz, id: uniqueId(), title: quiz.title + ' (copy)',
    status: isPracticeOnly(quiz) ? undefined : 'draft',
    ...(isPracticeOnly(quiz) ? {practiceOnly: true} : {})}]);
}
function retryMissed(r){const questions=r.questions?.filter((q,j)=>!correct(q,r.answers?.[j]))||[];if(questions.length)start({id:r.quizId,title:r.title+' — missed questions',subject:r.subject,questions})}
function toggleBookmark(){if(!game?.questions?.[idx])return;const original=game.questions[idx],key=original[3]?.bookmarkKey||bookmarkKey(game,original);setBookmarks(b=>{const next={...b};if(next[key])delete next[key];else next[key]=true;return next})}
function importSolo(list){setQuizzes(q=>[...q,...list]);setNotice(list.length+' quiz(es) imported. Media attachments are not included.')}
function patchSoloMetadata(id,values){setQuizzes(old=>old.map(q=>q.id===id?{...q,...values}:q))}
function recordStudy(q,i,grade,m){setStudyLog(old=>mergeStudyLog(old,[studyRecord(q,i,grade,m)]))}
function backupSolo(){downloadJSON('quiz-arena-study-backup.json',exportBackup(quizzes,history,studyLog,bookmarks))}
function mergeDeckProgress(rows){let changed=false,ok=true;for(const row of rows){const result=mergeSchedule(row.quiz,row.ratings,row.schedule);changed=changed||result.changed;ok=ok&&result.ok}if(changed)setScheduleVersion(v=>v+1);return ok}
function restoreSolo(raw){const data=validateBackup(raw);if(!confirm('Merge this study backup with your existing local quizzes and progress? Existing quizzes will not be overwritten.'))return;const merged=restoreBackup(quizzes,data);const ok=mergeDeckProgress(merged.deckMerges);setQuizzes(merged.quizzes);setHistory(h=>mergeHistory(h,merged.history));setStudyLog(h=>mergeStudyLog(h,merged.studyLog));setBookmarks(b=>({...b,...Object.fromEntries(merged.bookmarks.map(k=>[k,true]))}));setNotice(ok?'Study backup merged. Media attachments are not included.':'Backup merged, but some review progress could not be saved locally.')}
function equipSoloReward(id){const next={...chosen,soloReward:id};setChosen(next);if(!write('character',next))setNotice('Could not save character reward locally.')}
useEffect(()=>{if(!ready||!user||!soloPrefs.syncEnabled||!/^[0-9a-f]{64}$/.test(soloPrefs.syncKey||'')||!/^[0-9a-f]{32}$/.test(soloPrefs.deviceId||''))return;let stopped=false,busy=false;const controller=new AbortController();async function sync(){if(stopped||busy||['game','study'].includes(syncLatest.current.screen))return;busy=true;setSyncStatus('Synchronizing local progress…');try{const current=syncLatest.current,headers={Authorization:'Bearer '+soloPrefs.syncKey,'Content-Type':'application/json'};const sent=await fetch('/api/solo-sync',{method:'POST',headers,signal:controller.signal,body:JSON.stringify({deviceId:soloPrefs.deviceId,snapshot:progressSnapshot(current.quizzes,current.history,current.studyLog)})});const result=await sent.json();if(!sent.ok)throw Error(result.error||'Local host unavailable');const received=await fetch('/api/solo-sync',{headers,cache:'no-store',signal:controller.signal}),data=await received.json();if(!received.ok)throw Error(data.error||'Local host unavailable');if(stopped||['game','study'].includes(syncLatest.current.screen))return;for(const remote of data.snapshots||[]){if(remote.deviceId===soloPrefs.deviceId)continue;try{const incoming=parseProgressSnapshot(remote.snapshot,syncLatest.current.quizzes);if(!mergeDeckProgress(incoming.deckMerges))throw Error('Local storage full');setHistory(old=>mergeHistory(old,incoming.history));setStudyLog(old=>mergeStudyLog(old,incoming.studyLog))}catch{setSyncStatus('A remote snapshot could not be merged. Use a manual backup.');return}}setSyncStatus('Last synchronized '+new Date().toLocaleTimeString())}catch(e){if(!stopped)setSyncStatus('Progress kept locally. '+(e.message||'Host unavailable')+'. Retrying when reachable.')}finally{busy=false}}sync();const timer=setInterval(sync,60000);window.addEventListener('online',sync);return()=>{stopped=true;controller.abort();clearInterval(timer);window.removeEventListener('online',sync)}},[ready,user?.name,soloPrefs.syncEnabled,soloPrefs.syncKey,soloPrefs.deviceId,syncPulse,screen]);

const [soloDraft,setSoloDraft]=useState({title:'',questions:[blank()]}),[soloEditing,setSoloEditing]=useState(null);
useEffect(()=>{setSoloDraft(read('soloDraft',{title:'',questions:[blank()]}));setSoloEditing(read('soloEditing',null))},[]);
useEffect(()=>{if(ready){if(!write('soloDraft',soloDraft)||!write('soloEditing',soloEditing))setNotice('Solo draft could not be saved locally.')}},[ready,soloDraft,soloEditing]);
const hasSoloDraft=!!soloEditing||!!soloDraft.title.trim()||soloDraft.questions.some(q=>q[0].trim()||q[1].some(a=>a.trim()));
function replaceSoloDraft(q=null){if(!hasPermission(user,'createQuizzes',accessPolicy)){setNotice('Quiz creation is not enabled for your role.');return false}if(hasSoloDraft&&!confirm('Replace your unfinished Solo draft?'))return false;setSoloEditing(q?.id||null);setSoloDraft(q?{...q,title:q.title,coverImage:q.coverImage||null,questions:q.questions.map(x=>JSON.parse(JSON.stringify(x)))}:{title:'',questions:[blank()]});return true}
function saveSoloQuiz(play=false){if(!hasPermission(user,'createQuizzes',accessPolicy)){setNotice('Quiz creation is not enabled for your role.');return}if(!soloDraft.title.trim()||!soloDraft.questions.length||soloDraft.questions.some(q=>!valid(q))){setNotice('Enter a title and complete all questions.');return}const id=soloEditing&&quizzes.some(q=>q.id===soloEditing)?soloEditing:Date.now().toString();const q={...soloDraft,id};setQuizzes(old=>old.some(x=>x.id===id)?old.map(x=>x.id===id?q:x):[...old,q]);setSoloDraft({title:'',questions:[blank()]});setSoloEditing(null);if(play)openPractice(q);else go('solo')}

const [studyQuiz,setStudyQuiz]=useState(null);const [studyMode,setStudyMode]=useState('cards');
const [pendingQuiz,setPendingQuiz]=useState(null),[moderators,setModerators]=useState([]),[setupOrigin,setSetupOrigin]=useState('host');
const [hostQuizType,setHostQuizType]=useState('casual');
const [joinedLiveRoom,setJoinedLiveRoom]=useState(false);
const [accounts,setAccounts]=useState([]),[accessPolicy,setAccessPolicy]=useState(()=>normalizePolicy(null)),[auditLog,setAuditLog]=useState([]);
useEffect(()=>{setFavorites(read('favorites',[]));setEditing(read('editing',null));setLibraryEdit(read('libraryEdit',false))},[]);
useEffect(()=>{if(ready){write('favorites',favorites);write('editing',editing);write('libraryEdit',libraryEdit)}},[ready,favorites,editing,libraryEdit]);
useEffect(()=>{if(!menu)return;const outside=e=>{if(!accountRef.current?.contains(e.target))setMenu(false)};const key=e=>{if(e.key==='Escape'){setMenu(false);accountRef.current?.querySelector('button')?.focus()}};document.addEventListener('pointerdown',outside);document.addEventListener('keydown',key);return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',key)}},[menu]);
useEffect(()=>{
  const loadedAccounts=normalizeAccounts(rawRead(ACCOUNTS_STORAGE_KEY,[]));
  const loadedPolicy=normalizePolicy(rawRead(POLICY_STORAGE_KEY,null));
  const loadedAudit=rawRead(AUDIT_STORAGE_KEY,[]);
  setAccounts(loadedAccounts);
  setAccessPolicy(loadedPolicy);
  setAuditLog(Array.isArray(loadedAudit)?loadedAudit:[]);
  const storedUser=read('user',null);
  if(storedUser){
    const matched=storedUser.id?loadedAccounts.find(a=>a.id===storedUser.id):null;
    if(matched){
      if(matched.status==='suspended'){
        setUser(null);
        setNotice('Your account has been suspended by an administrator.');
      }else{
        setUser(sessionUserFromAccount(matched));
      }
    }else if(storedUser.role){
      setUser(storedUser);
    }else if(storedUser.name==='Guest'){
      setUser(guestSessionUser('Guest'));
    }else{
      setUser({id:'legacy-local',name:storedUser.name||'Player',email:null,role:loadedPolicy.defaultNewRole||'player',status:'active',permissions:{}});
    }
  }
  setTheme(read('theme','light'));setCollapsed(read('collapsed',innerWidth<900));setChosen({...defaults,...read('character',{})});setQuizzes(read('quizzes',[sample]));setHistory(read('history',[]));setDraft(read('draft',{title:'',questions:[blank()]}));let s=read('streak',{date:'',count:0});let yesterday=new Date();yesterday.setDate(yesterday.getDate()-1);let yd=`${yesterday.getFullYear()}-${yesterday.getMonth()+1}-${yesterday.getDate()}`;let count=s.date===day()?s.count:s.date===yd?s.count+1:1;setStreak(count);write('streak',{date:day(),count});setReady(true);
  if(isSupabaseConfigured){
    fetchCloudSessionUser().then(cloudUser=>{
      if(cloudUser){
        if(cloudUser.status==='suspended'){
          signOutSupabase();setUser(null);
          setNotice('Your account has been suspended by an administrator.');
        }else{
          setUser(cloudUser);
          syncCloudState(cloudUser,loadedPolicy);
        }
      }
    }).catch(()=>{});
  }
},[]);

async function syncCloudState(activeUser,fallbackPolicy=accessPolicy){
  if(!isSupabaseConfigured||!activeUser?.cloud)return;
  try{
    const cloudPolicy=await loadCloudAccessPolicy();
    const effectivePolicy=cloudPolicy||fallbackPolicy;
    if(cloudPolicy)setAccessPolicy(cloudPolicy);
    const cloudQuizzes=await loadCloudQuizzes();
    if(Array.isArray(cloudQuizzes)){
      setQuizzes(prev=>{
        const cloudIds=new Set(cloudQuizzes.map(q=>q.id));
        const localOnly=prev.filter(q=>!q.cloud&&!cloudIds.has(q.id));
        return [...cloudQuizzes,...localOnly];
      });
    }
    if(hasPermission(activeUser,'manageAccounts',effectivePolicy)){
      const [cloudProfiles,cloudAudit]=await Promise.all([loadCloudProfiles(),loadCloudAuditLogs()]);
      if(Array.isArray(cloudProfiles)&&cloudProfiles.length)setAccounts(cloudProfiles);
      if(Array.isArray(cloudAudit))setAuditLog(prev=>mergeAuditLogs(prev,cloudAudit));
    }
  }catch{}
}
useEffect(()=>{if(!ready)return;let m=matchMedia('(prefers-color-scheme: dark)');const apply=()=>{let d=theme==='dark'||theme==='system'&&m.matches;setDark(d);document.documentElement.dataset.theme=d?'dark':'light'};apply();m.addEventListener('change',apply);write('theme',theme);return()=>m.removeEventListener('change',apply)},[theme,ready]);
useEffect(()=>{if(ready){write('user',user);write('collapsed',collapsed);rawWrite(ACCOUNTS_STORAGE_KEY,accounts);rawWrite(POLICY_STORAGE_KEY,accessPolicy);rawWrite(AUDIT_STORAGE_KEY,auditLog);const ok=[write('quizzes',quizzes),write('history',history),write('draft',draft)].every(Boolean);if(!ok)setNotice('Local storage is full or unavailable. Recent changes may not persist.')}},[ready,user,collapsed,quizzes,history,draft,accounts,accessPolicy,auditLog]);
useEffect(()=>{if(screen!=='game'||answer!==null||paused||seconds<0)return;let t=setInterval(()=>setSeconds(s=>Math.max(0,s-1)),1000);return()=>clearInterval(t)},[screen,idx,answer,paused,seconds<0]);
useEffect(()=>{if(screen==='game'&&!paused&&seconds===0&&answer===null)setAnswer(-1)},[seconds,screen,answer,paused]);
useEffect(()=>{const reset=()=>{window.scrollTo(0,0);const main=document.querySelector('.shell > main');if(main){main.scrollTop=0;main.parentElement.scrollTop=0}};reset();const frame=requestAnimationFrame(reset);return()=>cancelAnimationFrame(frame)},[screen]);
const canManageAccounts=hasPermission(user,'manageAccounts',accessPolicy);
const canHostGames=hasPermission(user,'hostGames',accessPolicy);
const canHostOfficial=hasPermission(user,'hostOfficial',accessPolicy);
const canCreateQuizzes=hasPermission(user,'createQuizzes',accessPolicy);
const canModerateSessions=hasPermission(user,'moderateSessions',accessPolicy);
const canApproveQuizzes=hasPermission(user,'approveQuizzes',accessPolicy);
const canPublishQuizzes=hasPermission(user,'publishQuizzes',accessPolicy);
const canCopyForPractice=hasPermission(user,'copyForPractice',accessPolicy);
function denyAccess(message,targetScreen=screen){
  setNotice(message);
  setAuditLog(prev=>appendAuditEntry(prev,{actor:user?.email||user?.name||'User',action:'access_denied',target:String(targetScreen),detail:message}));
  if(user?.cloud)recordCloudAuditLog({actorId:user.id,actorLabel:user.email||user.name,action:'access_denied',target:String(targetScreen),detail:message}).catch(()=>{});
}
function go(s){
  setMenu(false);setPreview(null);setReview(null);
  if(s==='admin'&&!canManageAccounts){denyAccess('Administrator access is required to manage accounts and policies.',s);return}
  if(s==='approvals'&&!canApproveQuizzes&&!canManageAccounts){denyAccess('Quiz approval permission is required to review quizzes.',s);return}
  if(s==='moderator'&&!canModerateSessions){denyAccess('Session moderation is not enabled for your role.',s);return}
  if(['hostType','libraryHostType','host','saved','bank','lobby','setup','edgeHost'].includes(s)&&!canHostGames){denyAccess(user?.role==='admin'?'Administrator accounts cannot host multiplayer games.':'Hosting multiplayer games is not enabled for your role.',s);return}
  if(['libraryCreateType','manual','ai','soloCreate','soloManual','soloAI','soloMaterial','soloFlashcards','soloBank'].includes(s)&&!canCreateQuizzes){denyAccess('Quiz creation is not enabled for your role.',s);return}
  if(screen==='game'&&s!=='game'){if(!confirm(mode==='solo'?'Leave this quiz? You can resume the saved attempt from Solo Mode.':'Leave this quiz? Current progress will be lost.'))return;if(mode==='solo')saveSession();setPaused(false)}
  setScreen(s);setNotice('');window.scrollTo(0,0);
}
function questionTime(q,i){const t=q.practiceOptions?.timer;if(q.practiceOptions?.style==='survival')return survivalTime(t||30,i);return t===-1?-1:t>0?t:q.questions[i][3]?.time||20}
function start(q,m='solo'){if(!q?.questions?.length)return;if(q.practiceOptions?.style==='survival')q={...q,survivalUsed:{}};if(m==='solo'&&resumeSession&&screen!=='results'&&screen!=='game'&&!confirm('Start a new attempt and replace the saved unfinished quiz?'))return;setPaused(false);setResponses([]);setPreview(null);setGame(q);setMode(m);setIdx(0);setSeconds(questionTime(q,0));setAnswer(null);setScore(0);setScreen('game');setNotice('')}
function pick(i){if(paused||answer!==null||seconds===0)return;setAnswer(i);if(correct(game.questions[idx],i))setScore(s=>s+points(game.questions[idx]))}
function useMystery(id){if(paused||answer!==null||seconds<=0||game.practiceOptions?.style!=='survival'||!game.practiceOptions.mystery||game.survivalUsed?.[idx])return;const stats=survivalStats(game.questions,responses,game.survivalUsed,correct,points);if(!stats.available||!(['life','time','skip'].includes(id))||(id==='life'&&stats.lives===3))return;setGame(g=>({...g,survivalUsed:{...g.survivalUsed,[idx]:id}}));if(id==='time')setSeconds(s=>s+10);if(id==='skip')setAnswer(-1)}
function next(){if(paused||answer===null)return;const challenge=game.practiceOptions?.style==='survival';const allAnswers=[...responses,answer];const stats=challenge?survivalStats(game.questions,allAnswers,game.survivalUsed,correct,points):null;if(idx+1<game.questions.length&&(!challenge||stats.lives>0)){setResponses(a=>[...a,answer]);setIdx(i=>i+1);setAnswer(null);setSeconds(questionTime(game,idx+1))}else{let r={id:uniqueId(),quizId:game.id,title:game.title,subject:game.subject||"General",score,maxPoints:totalPoints(game),correctCount:game.questions.filter((q,j)=>correct(q,[...responses,answer][j])).length,total:game.questions.length,mode,date:new Date().toISOString(),questions:game.questions,answers:[...responses,answer]};if(challenge){r.questions=game.questions.slice(0,allAnswers.length);r.total=r.questions.length;r.maxPoints=totalPoints(r);r.gameplayStyle="survival";r.survivalScore=stats.score;r.longestStreak=stats.longest;r.lives=stats.lives;r.survivalUsed={...game.survivalUsed};}setResult(r);setHistory(h=>[r,...h]);if(user?.cloud&&isUuid(game.id))syncCloudAttempt({quizId:game.id,userId:user.id,mode,score:challenge?stats.score:score,streak:challenge?stats.longest:0,lives:challenge?stats.lives:3}).catch(()=>{});if(mode==='solo')discardResume();setScreen('results')}}
function toggleSoloFavorite(ids){setFavorites(old=>ids.some(id=>old.includes(id))?old.filter(id=>!ids.includes(id)):[...new Set([...old,...ids])])}
function deleteSoloQuiz(ids,title){const removable=ids.filter(id=>id!=='starter');if(!removable.length)return;if(!confirm(`Delete ${removable.length===1?'the saved quiz':removable.length+' identical saved quiz copies'} “${title}”? This removes it from all Solo modes and the Library. Completed attempt history is kept. The starter quiz cannot be deleted.`))return;setQuizzes(old=>old.filter(q=>!removable.includes(q.id)));setFavorites(old=>old.filter(id=>!removable.includes(id)));setPreview(null);if(removable.includes(soloEditing)){setSoloEditing(null);setSoloDraft({title:'',questions:[blank()]})}if(removable.includes(editing)){setEditing(null);setLibraryEdit(false)}}
function host(q){
  const check=canHostQuiz(q,user,accessPolicy);
  if(!check.ok){denyAccess(check.reason,'host');return}
  setPendingQuiz(q);
  setModerators([]);
  if(q.quizType==='official'&&canHostOfficial)setHostQuizType('official');
  else if(q.quizType==='casual')setHostQuizType('casual');
  const origin=screen==='library'?'libraryHostType':screen==='manual'?'host':screen;
  setSetupOrigin(origin);
  go(screen==='library'?'libraryHostType':'setup');
}
function selectHostQuizType(type){
  if(type==='official'&&!canHostOfficial){denyAccess('Official quizzes require Host or Administrator permission.','hostType');return}
  setHostQuizType(type);
  if(screen==='libraryCreateType'){openEditor(null,type);return}
  go(screen==='libraryHostType'?'setup':'host');
}
function createLobby(rules){
  const check=canHostQuiz(pendingQuiz,user,accessPolicy,rules?.mode||null);
  if(!check.ok){denyAccess(check.reason,'edgeHost');return}
  if(isPracticeOnly(pendingQuiz)){denyAccess('Practice copies cannot be hosted.','edgeHost');return}
  if(!canHostGames){denyAccess('Hosting multiplayer games is not enabled for your role.','edgeHost');return}
  if(rules?.mode==='official'&&!canHostOfficial){denyAccess('Official quizzes require Host or Administrator permission.','edgeHost');return}
  setRoom({quiz:pendingQuiz,host:true,moderators,rules});setScreen('edgeHost');setNotice('');
}
async function saveQuiz(requestedStatus=null){
  if(!canCreateQuizzes){denyAccess('Quiz creation is not enabled for your role.','manual');return}
  if(!draft.title.trim()||draft.questions.some(q=>!valid(q))){setNotice('Enter a title and complete all questions.');return}
  const existing=editing?quizzes.find(quiz=>quiz.id===editing):null;
  const nextStatus=requestedStatus||'published';
  let q={
    ...draft,
    questions:withSharedQuestionTime(draft.questions),
    id:editing||Date.now().toString(),
    quizType:draft.quizType||hostQuizType||'casual',
    allowPracticeCopy:draft.allowPracticeCopy!==false,
    status:nextStatus,
    createdBy:existing?.createdBy||user?.email||user?.name||'Author',
    ...(nextStatus==='published'?{version:(existing?.version||0)+1,publishedAt:new Date().toISOString(),publishedBy:user?.email||user?.name||'Author'}:{}),
    ...(isPracticeOnly(existing)?{practiceOnly:true}:{}),
  };
  if(user?.cloud&&!q.practiceOnly){
    try{
      const savedId=await saveCloudQuiz({...q,status:nextStatus},user.id);
      if(savedId){
        q={...q,id:savedId,cloud:true};
        if(nextStatus==='published'){
          await reviewCloudQuiz(savedId,'published').catch(()=>null);
        }
      }
    }catch(err){
      setNotice(`Saved locally; Supabase sync error: ${err.message}`);
    }
  }
  setQuizzes(a=>editing?a.map(x=>x.id===editing?q:x):[...a,q]);
  if(nextStatus==='pending_approval'||nextStatus==='published'){
    setAuditLog(prev=>appendAuditEntry(prev,{actor:user?.email||user?.name||'Author',action:nextStatus==='published'?'quiz_published':'quiz_submitted',target:q.title,detail:`Saved as ${QUIZ_STATUS_LABELS[nextStatus]}`}));
  }
  setDraft({title:'',questions:[blank()]});setEditing(null);
  if(libraryEdit){
    setLibraryEdit(false);
    go('library');
  }else host(q);
}
function openEditor(q=null,chosenType=null){
  if(!canCreateQuizzes){denyAccess('Quiz creation is not enabled for your role.','manual');return}
  if(draft.title.trim()||draft.questions.some(q=>q[0].trim()||q[1].some(a=>a.trim()))){if(!confirm('Replace the current unfinished draft?'))return;}
  setEditing(q?.id||null);setLibraryEdit(true);
  if(q)setDraft({title:q.title,coverImage:q.coverImage||null,quizType:q.quizType||'casual',allowPracticeCopy:q.allowPracticeCopy!==false,status:q.status||'draft',reviewNote:q.reviewNote||'',questions:q.questions.map(x=>[x[0],[...x[1]],...x.slice(2)])});
  else setDraft({title:'',quizType:chosenType||hostQuizType||'casual',allowPracticeCopy:true,status:'draft',questions:[blank()]});
  go('manual');
}
function editQ(i,fn){setDraft(d=>({...d,questions:d.questions.map((q,j)=>j===i?fn(q):q)}))}
const icon=(n)=>img(`${dark?'icons-dark':'icons'}/${n}`), unlocked=(b)=>({ 'first-win':history.some(r=>r.score>0),streak:streak>=3,'perfect-score':history.some(r=>accuracy(r)===1),explorer:history.length>0,'quiz-master':history.length>=10,'team-player':history.some(r=>r.mode==='multiplayer'),speedster:false,champion:false}[b]);
const themeSelect=<label>Theme <select value={theme} onChange={e=>setTheme(e.target.value)}><option value="light">Light</option><option value="dark">Dark</option><option value="system">System</option></select></label>;
if(!ready)return <div className="loading">Loading Quiz Arena…</div>;
if(!user)return <ArcadeEntry dark={dark} onEnter={entered=>{
  setAccounts(normalizeAccounts(rawRead(ACCOUNTS_STORAGE_KEY,[])));
  setAccessPolicy(normalizePolicy(rawRead(POLICY_STORAGE_KEY,null)));
  const refreshedAudit=rawRead(AUDIT_STORAGE_KEY,[]);
  if(Array.isArray(refreshedAudit))setAuditLog(refreshedAudit);
  setUser(entered);
  if(entered?.cloud)syncCloudState(entered);
  setScreen(joinFromLink?'join':'dashboard');
}}/>;
const adminItems=[...(canManageAccounts?[['admin','Admin & Access','admin']]:[])];
const visibleNavGroups=adminItems.length?[...navGroups,['ADMIN',adminItems]]:navGroups;
const visibleNav=[...nav,...adminItems];
const editingQuiz = screen === 'manual' || screen === 'soloManual';
const focusedHostRoom = screen === 'edgeHost' && Boolean(room);
const focusedJoinRoom = screen === 'join' && joinedLiveRoom;
const hostPhase = {
  hostType: 'type', libraryHostType: 'type', host: 'quiz', ai: 'quiz', bank: 'quiz',
  saved: 'quiz', setup: 'setup', lobby: room?.host ? 'lobby' : undefined,
}[screen];
return <div className={'shell '+(editingQuiz?' qa-editor-shell ':'')+(collapsed&&!editingQuiz?'collapsed':'')+(screen==='game'?' playing':'')+(screen==='game'&&mode==='solo'?' qa-focus-shell':'')+(screen==='dashboard'?' hub-dashboard':'')+(screen==='setup'?' qa-host-setup':'')+(focusedHostRoom?' qa-host-lobby-shell':'')}>{!editingQuiz&&!focusedHostRoom&&<aside><div className="brand"><img src={img('brand/'+(collapsed?'app-icon':dark?'logo-dark':'logo'))} alt="Quiz Arena"/><button title={collapsed?"Expand sidebar":"Collapse sidebar"} aria-label={collapsed?"Expand sidebar":"Collapse sidebar"} aria-expanded={!collapsed} onClick={()=>setCollapsed(!collapsed)}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 5h16v14H4z M9 5v14"/><path d={collapsed?"m12 9 3 3-3 3":"m15 9-3 3 3 3"}/></svg></button></div><nav className="hub-nav">{visibleNavGroups.map(([group,items])=><div className="hub-nav-group" key={group}><small>{group}</small>{items.map(([id,label,i])=><button key={id} title={label} aria-label={label} aria-current={(screen===id||id==='solo'&&['soloCreate','soloManual','soloAI','soloBank','soloSetup','soloMaterial','soloFlashcards','soloProgress','soloReview','study'].includes(screen)||id==='multiplayer'&&['join','hostType','libraryHostType','host','manual','ai','bank','saved','lobby','setup','moderator','edgeHost'].includes(screen))?'page':undefined} className={(screen===id||id==='solo'&&['soloCreate','soloManual','soloAI','soloBank','soloSetup','soloMaterial','soloFlashcards','soloProgress','soloReview','study'].includes(screen)||id==='multiplayer'&&['join','hostType','libraryHostType','host','manual','ai','bank','saved','lobby','setup','moderator','edgeHost'].includes(screen))?'active':''} onClick={()=>go(id)}><ArenaIcon name={i}/><span>{label}</span></button>)}</div>)}</nav></aside>}<main className={screen==='game'?'game-main':screen==='dashboard'?'dashboard-main':''}>{!editingQuiz&&!focusedHostRoom&&!focusedJoinRoom&&<header className="qa-global-page-header"><div className="qa-page-heading"><div id="qa-page-back-slot" className="qa-page-back-slot"/><h1>{visibleNav.find(n=>n[0]===screen)?.[1]||({soloCreate:'Create Quiz',soloSetup:'Practice Setup',soloMaterial:'Learning Materials',soloFlashcards:'Flashcard Builder',soloProgress:'Progress & Rewards',soloReview:'Attempt Review',soloManual:'Quiz editor',soloAI:'AI-Assisted',soloBank:'Question Bank',hostType:'Host Game',libraryHostType:'Host Game',libraryCreateType:'Create Quiz',host:'Host Game',join:'Join Game',manual:'Quiz editor',ai:'AI-Assisted',saved:'Saved Quizzes',lobby:'Game lobby',edgeHost:'Game lobby',bank:'Question Bank',study:'Study Deck',setup:'Game Setup',moderator:'Session Control',admin:'Admin & Access',approvals:'Quiz Approvals',game:'Quiz in progress',results:'Results'}[screen])}{screen==='host'&&<span className="mp-host-mode">{hostQuizType==='official'?'Official Quiz':'Casual Quiz'}</span>}</h1></div><div className="header-tools account-wrap qa-account" ref={accountRef}><button className="player-chip qa-account-trigger" type="button" aria-expanded={menu} aria-controls="account-dropdown" onClick={()=>setMenu(v=>!v)}><Avatar chosen={chosen} small/><span>{user.name}</span><svg className="qa-chevron" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M4 6l4 4 4-4"/></svg></button>{menu&&<div className="account-dropdown qa-account-menu" id="account-dropdown" aria-label="Account options"><small>{ROLE_LABELS[user.role]||'ACCOUNT'}</small><button type="button" onClick={()=>go('profile')}><ArenaIcon name="profile"/><span>My Profile</span></button><button type="button" onClick={()=>go('settings')}><ArenaIcon name="settings"/><span>Settings</span></button>{canManageAccounts&&<button type="button" onClick={()=>go('admin')}><ArenaIcon name="admin"/><span>Admin &amp; Access</span></button>}<div className="qa-menu-divider"/><button type="button" className="qa-signout" onClick={()=>{if(confirm('Sign out of this profile?')){if(user?.cloud)signOutSupabase();setMenu(false);setUser(null);setName('');setHostQuizType('casual');setPendingQuiz(null);setRoom(null);setScreen('dashboard');setNotice('')}}}><ArenaIcon name="logout"/><span>Sign out</span></button></div>}</div></header>}
{screen === 'dashboard' && <>
  <section className="dashboard-welcome" aria-labelledby="dashboard-welcome-title">
    <img className="dashboard-welcome-art" src="/assets/illustrations/dashboard-welcome.webp"
      width="699" height="468" alt="" fetchPriority="high"/>
    <div className="dashboard-welcome-copy">
      <h2 id="dashboard-welcome-title" aria-label="Welcome to Quiz Arena">
        <span className="dashboard-welcome-kicker" aria-hidden="true"><Pixel text="WELCOME TO"/></span>
        <span className="dashboard-welcome-mark" aria-hidden="true"><Pixel text="QUIZ ARENA!"/></span>
      </h2>
      <p>Good to see you, {user.name}. Ready to play?</p>
    </div>
  </section>

  <section className="dashboard-stats" aria-label="Quiz activity summary">
    {[
      ['flame', 'Daily streak', streak + ' day' + (streak === 1 ? '' : 's'), 'Consecutive days active'],
      ['trophy', 'Completed quizzes', history.length,
        history.length ? Math.round(history.reduce((sum, result) => sum + accuracy(result), 0) * 100 / history.length) + '% avg accuracy' : 'Your attempts so far'],
      ['book', 'Saved quizzes', quizzes.length, 'In your Study Library'],
    ].map(([iconName, label, value, detail]) => (
      <article className={'dashboard-stat dashboard-stat-' + iconName} key={iconName}>
        <ArenaIcon name={iconName}/>
        <div><h3>{label}</h3><p>{detail}</p></div>
        <strong>{value}</strong>
      </article>
    ))}
  </section>

  <section className="dashboard-modes" aria-label="Choose your arena">
    {dashboardModes.map(({ destination, tag, icon, title, description, action, artWidth, artHeight }) => (
      <article className={'dashboard-mode dashboard-mode-' + destination} key={destination}>
        <div className="dashboard-mode-copy">
          <span className="dashboard-mode-tag"><ArenaIcon name={icon}/>{tag}</span>
          <h3>{title}</h3>
          <p>{description}</p>
        </div>
        <div className="dashboard-mode-action">
          <img src={'/assets/illustrations/dashboard-' + destination + '.webp'} width={artWidth} height={artHeight} alt=""/>
          <button type="button" onClick={() => go(destination)}>
            {action} <span aria-hidden="true">→</span>
          </button>
        </div>
      </article>
    ))}
  </section>

  <section className="dashboard-progress" aria-label="Player progress">
    <article className="dashboard-panel">
      <div className="dashboard-panel-heading">
        <h3>Achievements</h3>
        <span>{badgeNames.filter(unlocked).length} / {badgeNames.length} unlocked</span>
      </div>
      <progress className="dashboard-meter" max={badgeNames.length} value={badgeNames.filter(unlocked).length} aria-label="Achievements unlocked"/>
      <div className="dashboard-badges">
        {badgeNames.slice(0, 4).map(badge => {
          const earned = unlocked(badge);
          const label = badge.replaceAll('-', ' ');
          return <div key={badge} className={earned ? 'earned' : undefined}>
            <img src={img('badges/' + badge + (earned ? '' : '-locked'))} alt={label + (earned ? ', earned' : ', locked')}/>
            {earned && <span aria-hidden="true">{label}</span>}
          </div>;
        })}
      </div>
      <button type="button" onClick={() => go('achievements')}>View badges <span aria-hidden="true">→</span></button>
    </article>
    <article className="dashboard-panel">
      <div className="dashboard-panel-heading">
        <h3>Daily streak</h3>
        <span>{streak} consecutive day{streak === 1 ? '' : 's'}</span>
      </div>
      <progress className="dashboard-meter" max="7" value={Math.min(streak, 7)} aria-label="Seven-day streak progress"/>
      <div className="dashboard-days" aria-hidden="true">
        {Array.from({length: 7}, (_, index) => (
          <span key={index} className={index < streak ? 'earned' : undefined}>{index + 1}</span>
        ))}
      </div>
    </article>
    <article className="dashboard-panel">
      <h3>Recent activity</h3>
      {history.length ? (
        <div className="dashboard-activity">
          {history.slice(0, 2).map((result, index) => {
            const date = Date.parse(result.date);
            return <div key={result.id || index}>
              <span>{result.title}</span><b>{scoreText(result)}</b>
              {Number.isFinite(date) && <time dateTime={new Date(date).toISOString()}>{dashboardDate.format(date)}</time>}
            </div>;
          })}
        </div>
      ) : (
        <div className="dashboard-empty">
          <img src={img('illustrations/empty-activity')} alt=""/>
          <p>No recent quizzes</p>
        </div>
      )}
      <button type="button" onClick={() => go('learning')}>
        View full history <span aria-hidden="true">→</span>
      </button>
    </article>
  </section>
</>}
{screen==='multiplayer'&&<MultiplayerChoices onChoose={go} canHost={canHostGames} isAdmin={user?.role==='admin'}/>}
{screen==='join'&&<EdgeJoin onPractice={openPractice} onSavePractice={savePracticeCopy} getSavedPractice={id=>quizzes.find(q=>q.id===id)} canSavePractice={canCopyForPractice} onActiveChange={setJoinedLiveRoom} user={user} Avatar={Avatar} chosen={chosen} Pixel={Pixel} dark={dark} initialCode={joinFromLink} onResult={r=>setHistory(h=>[r,...h])} onBack={()=>{setJoinedLiveRoom(false);setJoinFromLink('');if(location.search)window.history.replaceState({},'',location.pathname);go('multiplayer')}}/>}
{hostPhase&&<HostProgress phase={hostPhase}/>}
{(screen==='hostType'||screen==='libraryHostType'||screen==='libraryCreateType')&&<QuizTypePicker quiz={screen==='libraryHostType'?pendingQuiz:null} backLabel={screen==='libraryCreateType'?'Library':undefined} canOfficial={canHostOfficial} onSelect={selectHostQuizType} onBack={()=>go(screen==='libraryHostType'||screen==='libraryCreateType'?'library':'multiplayer')}/>}
{screen==='host'&&<HostQuizChoices onBack={()=>go('hostType')} onChoose={route=>{
  if(route!=='bank'){setEditing(null);setLibraryEdit(false)}
  go(route);
}}/>}
{screen==='manual'&&<QuizEditor dark={dark} draft={draft} setDraft={setDraft} editQ={editQ} blank={blank} libraryEdit={libraryEdit} quizType={hostQuizType} canApprove={canApproveQuizzes} canPublish={canPublishQuizzes} hostProgress={libraryEdit?null:<HostProgress phase="quiz"/>} onBack={()=>go(libraryEdit?'library':'host')} onSave={()=>saveQuiz()} onSubmitApproval={()=>saveQuiz('pending_approval')} onPublish={()=>saveQuiz('published')}/>}
{screen==='bank'&&<QuestionBank quizzes={quizzes} onBack={()=>go('host')} onUse={questions=>{if(!confirm('Replace current draft with selected questions?'))return;setEditing(null);setLibraryEdit(false);setDraft({title:'',quizType:hostQuizType,allowPracticeCopy:true,status:'draft',questions});go('manual')}}/>}
{screen==='study'&&studyQuiz&&<StudyDeck key={studyQuiz.id} quiz={studyQuiz} initialMode={studyMode} initialDueOnly={studyDueOnly} onStudyRate={recordStudy} preferences={soloPrefs} favorite={favorites.includes(studyQuiz.id)} onFavorite={()=>toggleSoloFavorite([studyQuiz.id])} onBack={()=>go('solo')}/>}
 {screen==='setup'&&pendingQuiz&&<GameSetup quiz={pendingQuiz} quizType={hostQuizType} canOfficial={canHostOfficial} onQuizTypeChange={type=>{if(type==='official'&&!canHostOfficial){denyAccess('Official quizzes require Host or Administrator permission.','setup');return}setHostQuizType(type)}} moderators={moderators} setModerators={setModerators} backLabel={setupOrigin==='lobby'?'Lobby':setupOrigin==='saved'?'Saved Quizzes':setupOrigin==='libraryHostType'?'Quiz type':'Host Game'} onBack={()=>go(setupOrigin)} onCreate={createLobby}/>}
 {screen==='edgeHost'&&room&&<EdgeHost rules={room.rules} quiz={room.quiz} user={user} Avatar={Avatar} dark={dark} hostProgress={<HostProgress phase="lobby"/>} onBack={()=>go(setupOrigin==='libraryHostType'?'library':'host')}/>}
{screen==='moderator'&&room?.host&&canModerateSessions&&<ModeratorPreview room={room} onBack={()=>go('lobby')}/>}
{screen==='ai'&&<AIQuizDraft onBack={()=>go('host')} backLabel="Host Game" topic={topic} setTopic={setTopic} onDraft={q=>{if(!confirm('Replace the current draft with generated questions?'))return;setEditing(null);setLibraryEdit(false);setDraft({...q,quizType:hostQuizType,allowPracticeCopy:true,status:'draft'});go('manual')}} onManual={()=>{setEditing(null);setLibraryEdit(false);setDraft({title:'',quizType:hostQuizType,allowPracticeCopy:true,status:'draft',questions:[blank()]});go('manual')}}/>}
{screen==='soloSetup'&&practiceQuiz&&<PracticeSetup character={<Avatar chosen={chosen} transparent/>} quiz={practiceQuiz} bookmarks={bookmarks} onStart={q=>start(q)} onBack={()=>go('solo')}/>}
{screen==='soloMaterial'&&<MaterialBuilder onBack={()=>go('soloAI')} onDraft={q=>{if(replaceSoloDraft()){setSoloDraft(q);go('soloManual')}}}/> }
{screen==='soloFlashcards'&&<FlashcardBuilder onBack={()=>go('soloCreate')} onSave={q=>{if(!canCreateQuizzes){denyAccess('Quiz creation is not enabled for your role.','soloFlashcards');return}setQuizzes(old=>[...old,q]);setSoloMode('cards');go('solo')}}/>}
{screen==='soloProgress'&&<><SoloProgress studyLog={studyLog} history={history} quizzes={quizzes} preferences={soloPrefs} setPreferences={setSoloPrefs} onBack={()=>go('solo')} onRetry={retryMissed} onReview={r=>{setSoloReview(r);go('soloReview')}}/><RewardsPanel xp={soloXP(history,studyLog)} equipped={chosen.soloReward} onEquip={equipSoloReward}/></>}
{screen==='soloReview'&&soloReview&&<section className="card stack qa-solo-tools"><NavIconButton inHeader label="Back to Progress & Rewards" onClick={()=>go('soloProgress')}/><h2>{soloReview.title}</h2>{soloReview.questions?.map((q,i)=><div className="hub-review" key={i}><b>{i+1}. {q[0]}</b><p>Your answer: {answerText(q,soloReview.answers?.[i])}</p><p>Correct answer: {solution(q)}</p>{q[3]?.explanation&&<p>Explanation: {q[3].explanation}</p>}</div>)}{!soloReview.questions&&<p>Older attempt has no recorded questions.</p>}<button disabled={!soloReview.questions?.some((q,j)=>!correct(q,soloReview.answers?.[j]))} onClick={()=>retryMissed(soloReview)}>Retry missed questions</button></section>}
{screen==='soloCreate'&&<SoloCreate character={<Avatar chosen={chosen} transparent/>} onFlashcards={()=>go('soloFlashcards')} onMaterials={()=>go('soloMaterial')} onBack={()=>go('solo')} hasDraft={hasSoloDraft} onManual={()=>go('soloManual')} onAI={()=>go('soloAI')} onBank={()=>go('soloBank')}/>}
{screen==='soloManual'&&<QuizEditor solo dark={dark} draft={soloDraft} setDraft={setSoloDraft} editQ={(i,fn)=>setSoloDraft(d=>({...d,questions:d.questions.map((q,j)=>j===i?fn(q):q)}))} blank={blank} libraryEdit backLabel="Solo Mode" onBack={()=>go('solo')} onSave={()=>saveSoloQuiz()} onPractice={()=>saveSoloQuiz(true)}/>}
{screen==='soloAI'&&<AIQuizDraft onBack={()=>go('soloCreate')} backLabel="Create Quiz" onMaterials={()=>go('soloMaterial')} topic={topic} setTopic={setTopic} onDraft={q=>{if(!replaceSoloDraft())return;setSoloDraft(q);go('soloManual')}} onManual={()=>go('soloManual')}/>}
{screen==='soloBank'&&<QuestionBank quizzes={quizzes} backLabel="Create Quiz" onBack={()=>go('soloCreate')} onUse={questions=>{if(!replaceSoloDraft())return;setSoloDraft({title:'',questions});go('soloManual')}}/>}
{screen==='solo'&&<SoloHub studyLog={studyLog} preferences={soloPrefs} onSettings={()=>go('settings')} scheduleVersion={scheduleVersion} onBackup={backupSolo} onRestore={restoreSolo} onOffline={()=>{try{downloadOffline(quizzes)}catch(e){setNotice(e.message)}}} onCreate={()=>go('soloCreate')} onProgress={()=>go('soloProgress')} resumeSession={resumeSession} onResume={resumePractice} onDiscard={discardResume} onImport={importSolo} onDuplicate={duplicateQuiz} onMetadata={patchSoloMetadata} onEdit={q=>{if(replaceSoloDraft(q))go('soloManual')}} quizzes={quizzes} history={history} favorites={favorites} onFavorite={toggleSoloFavorite} onDelete={deleteSoloQuiz} mode={soloMode} setMode={setSoloMode} onPlay={openPractice} onStudy={(q,m,due)=>{setStudyQuiz(q);setStudyMode(m);setStudyDueOnly(!!due);setSoloMode(m);go('study')}}/>}
{screen==='saved'&&<><BackButton onClick={()=>go('host')} label="Host Game"/>
  <SavedHostQuizzes quizzes={quizzes} onHost={host} onDelete={id=>setQuizzes(items=>items.filter(quiz=>quiz.id!==id))}/>
</>}
{screen==='lobby'&&room&&<section className="mp-arcade mp-lobby mp-unified"><BackButton onClick={()=>{if(confirm('Leave this lobby?')){setRoom(null);go(room.host?'host':'join')}}} label={room.host?'Host Game':'Join Game'}/><article className="mp-cabinet mp-purple mp-lobby-console"><div className="mp-marquee mp-lit"><Pixel text="GET READY"/><p className="qa-lobby-subtitle">Share the room code and wait for players to join.</p></div><div className="mp-lobby-top"><div className="mp-room-label">ROOM CODE</div><div className="mp-lobby-code" aria-label={'Room code '+room.code}>{String(room.code).split('').map((d,i)=><span key={i}>{d}</span>)}</div><button type="button" className="mp-copy" onClick={async()=>{try{await navigator.clipboard.writeText(room.code);setNotice('Room code copied.')}catch{setNotice('Copy the code manually.')}}}>Copy code</button></div><div className="mp-lobby-panels"><div className="mp-info-panel mp-player-panel"><span className="mp-role">{room.host?'HOST':'PLAYER'}</span><div className="mp-lobby-avatar"><Avatar chosen={chosen} transparent/></div><strong>{user.name}</strong></div><div className="mp-info-panel"><h3>Players</h3><div className="mp-player-number">1</div><small>Local player</small></div><div className="mp-info-panel"><h3>Quiz information</h3><strong>{room.quiz.title}</strong><div className="mp-lobby-meta"><span>{room.quiz.questions.length} questions</span><span>Individual question timers</span></div></div></div>{room.host&&<div className="qe-lobby-mods"><strong>Moderators ({room.moderators?.length||0})</strong>{room.moderators?.map(m=><span key={m.id}>{m.name} · Moderator</span>)}<button onClick={()=>{setPendingQuiz(room.quiz);setModerators(room.moderators||[]);setSetupOrigin('lobby');go('setup')}}>Manage moderators</button><button onClick={()=>go('moderator')}>Session control preview</button></div>}<p className="mp-local-note">Local session · Only this device is connected.</p><div className="mp-controls mp-lobby-actions"><button type="button" className="mp-start" onClick={()=>start(room.quiz,'multiplayer')}>Start practice game <ArrowIcon direction="right" size={18}/></button><button type="button" className="qa-lobby-return" onClick={()=>{if(confirm('Leave this lobby?')){setRoom(null);go('multiplayer')}}}>Return to Multiplayer</button></div></article></section>}
{screen==='game'&&game&&mode==='solo'&&<PracticeArcade game={game} idx={idx} seconds={seconds} answer={answer} score={score} responses={responses} chosen={chosen} user={user} pick={pick} next={next} exit={()=>go('solo')} paused={paused} togglePause={()=>setPaused(x=>!x)} onBookmark={toggleBookmark} bookmarked={!!bookmarks[game.questions[idx]?.[3]?.bookmarkKey||bookmarkKey(game,game.questions[idx])]} preferences={soloPrefs} onMystery={useMystery}/>}
{screen==='game'&&game&&mode!=='solo'&&<section className={"game-stage arcade-play"+(mode==='solo'?' la-practice-session':'')}><div className="play-top"><NavIconButton exit label="Exit quiz" onClick={()=>go(mode==='solo'?'solo':'multiplayer')}/><div className="play-title"><Pixel text={mode==='solo'?'SOLO MODE':'MULTIPLAYER'}/><small>{game.title}</small></div><div className="game-player"><Avatar chosen={chosen} small/><b>{user.name}</b></div></div><div className="play-hud">{[['trophy','SCORE',score+' / '+totalPoints(game),'gold'],['book','QUESTION',(idx+1)+' / '+game.questions.length,'blue'],['help','TIME LEFT',String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0'),'mint']].map(([icon,label,value,color])=><div key={label} className={'play-meter '+color+(label==='TIME LEFT'&&seconds<=5?' urgent':'')}><ArenaIcon name={icon}/><div><small>{label}</small><div className="play-checks"/></div><strong>{value}</strong></div>)}</div><progress aria-label="Time remaining" value={seconds} max={game.questions[idx][3]?.time||20}/><div className="play-cabinet"><div className="play-ribbon">QUESTION {idx+1} · {points(game.questions[idx])} pts</div><article className="question-board"><div className="play-mascot"><Avatar chosen={chosen} transparent/></div><h2>{game.questions[idx][0]}</h2><Photo id={game.questions[idx][3]?.image}/><QuizAudio key={idx} id={game.questions[idx][3]?.audio}/></article><TypedAnswers key={`answers-${idx}`} q={game.questions[idx]} answer={answer} pick={pick}/></div><div className="play-bottom"><div className="play-progress"><small>QUIZ PROGRESS · {idx+(answer!==null?1:0)} / {game.questions.length}</small><div className="question-track" aria-label="Quiz progress">{game.questions.map((_,i)=><span key={i} className={i<idx||i===idx&&answer!==null?'past':i===idx?'current':''}/>)}</div></div><div className="game-feedback"><p role="status">{answer!==null?<><b>{correct(game.questions[idx],answer)?'Correct!':answer===-1?'Time is up!':'Not quite.'}</b> {correct(game.questions[idx],answer)?` +${points(game.questions[idx])} pts. `:" "}Correct answer: {solution(game.questions[idx])}</>:'Submit your answer before time runs out.'}</p><button className="yellow" disabled={answer===null} onClick={next}>{idx+1===game.questions.length?'View results':<>Next question <ArrowIcon direction="right" size={18}/></>}</button></div></div></section>}
{screen==='results'&&result&&<article className="card stack narrow result"><img className="feature-art" src={img('illustrations/trophy')} alt="Trophy"/>{result.gameplayStyle==='survival'?<><Pixel text={result.lives===0?'GAME OVER':'CHALLENGE COMPLETE'}/><h2>{result.survivalScore} challenge points</h2><p>{result.survivalScore>=Math.max(0,...history.filter(r=>r.id!==result.id&&r.quizId===result.quizId&&r.gameplayStyle==='survival').map(r=>r.survivalScore||0))?'Personal best matched or beaten':'Challenge finished'}</p><div className="qa-solo-metrics qa-challenge-results">{[['Accuracy',Math.round(accuracy(result)*100)+'%'],['Longest streak',result.longestStreak],['Lives remaining',result.lives]].map(([label,value])=><div key={label}><small>{label}</small><strong>{value}</strong></div>)}</div></>:<><Pixel text="GAME COMPLETE"/><h2>{scoreText(result)} points</h2><p>{Math.round(accuracy(result)*100)}% accuracy</p></>}<button className="yellow" onClick={()=>start(game,mode)}>Practice again</button>{mode==='solo'&&<><button disabled={!result.questions?.some((q,j)=>!correct(q,result.answers?.[j]))} onClick={()=>retryMissed(result)}>Retry missed questions</button><button onClick={()=>{setSoloReview(result);go('soloReview')}}>Review answers</button><button onClick={()=>go('soloProgress')}>Progress &amp; Rewards</button></>}<NavIconButton inHeader label={mode==='solo'?'Back to Solo Mode':'Back to dashboard'} onClick={()=>go(mode==='solo'?'solo':'dashboard')}/></article>}
{screen==='characters'&&<div className="qa-studio-layout"><article className="card stack qa-studio-preview"><h2>Your character</h2><Avatar chosen={chosen}/><div className="controls"><button className="yellow" onClick={()=>setChosen(Object.fromEntries(M.layerOrder.map(k=>[k,M.layers[k][Math.floor(Math.random()*M.layers[k].length)].id])))}>Randomize</button><button onClick={()=>setChosen(defaults)}>Reset</button><button className="green" onClick={()=>setNotice(write('character',chosen)?'Character saved locally.':'Storage unavailable.')}>Save character</button></div></article><CharacterPicker chosen={chosen} setChosen={setChosen}/></div>}
{screen==='achievements'&&<div className="grid three">{badgeNames.map(b=><article className="card badge-card" key={b}><img src={img('badges/'+b+(unlocked(b)?'':'-locked'))} alt=""/><h3>{b.replaceAll('-',' ')}</h3><small>{unlocked(b)?'Unlocked': ['speedster','champion'].includes(b)?'Requires future game integration':'Locked'}</small></article>)}</div>}
{screen==='learning'&&<section className="hub-learning stack"><div className="hub-feature learning-feature"><div><small>MY LEARNING</small><h2>Build your high score.</h2><p>Review your attempts and practice what you missed.</p></div><ArenaIcon name="learning"/></div><div className="arcade-score-row">{[['trophy','Quizzes taken',history.length],['book','Average accuracy',history.length?Math.round(history.reduce((sum,r)=>sum+accuracy(r),0)/history.length*100)+'%':'—'],['flame','Best accuracy',history.length?Math.round(Math.max(...history.map(r=>accuracy(r)))*100)+'%':'—']].map(([i,n,v])=><article className={'arcade-score-tile arcade-score-'+i} key={n}><span className="arcade-score-icon"><ArenaIcon name={i}/></span><span className="arcade-score-label">{n}</span><strong className="arcade-score-value">{v}</strong></article>)}</div><div className="grid two"><article className="card stack"><h2>Quiz performance</h2>{history.length?Array.from(new Set(history.map(r=>r.title))).map(title=>{const list=history.filter(r=>r.title===title),pct=Math.round(list.reduce((a,r)=>a+accuracy(r),0)/list.length*100);return <div key={title} className="hub-performance"><div><b>{title}</b><strong>{pct}%</strong></div><progress max={100} value={pct}/><small>{list.length} attempt{list.length===1?'':'s'}</small></div>}):<p className="muted">Complete a quiz to see your performance.</p>}</article><article className="card stack"><h2>Learning history</h2>{history.length?history.map((r,i)=><div className="hub-history" key={i}><div><b>{r.title}</b><small>{r.mode} · {new Date(r.date).toLocaleDateString()}</small></div><strong>{scoreText(r)}</strong><button onClick={()=>setReview(r)}>Review</button></div>):<><p>No attempts yet.</p><button className="blue" onClick={()=>go('solo')}>Start practice</button></>}</article></div>{review&&<article className="card stack"><div className="controls"><h2>{review.title} — review</h2><button onClick={()=>setReview(null)}>Close</button></div>{review.questions?review.questions.map((q,i)=><div className="hub-review" key={i}><b>{i+1}. {q[0]}</b><Photo id={q[3]?.image}/><QuizAudio id={q[3]?.audio}/><p>Your answer: {answerText(q,review.answers?.[i])}</p><p>Correct answer: {solution(q)}</p><p>Points: {correct(q,review.answers?.[i])?points(q):0} / {points(q)}</p></div>):<p>Answer details were not recorded for this older attempt.</p>}{(review.questions||quizzes.some(q=>q.id===review.quizId||q.title===review.title))&&<button className="yellow" onClick={()=>start(review.questions?{id:review.quizId,title:review.title,questions:review.questions}:quizzes.find(q=>q.id===review.quizId||q.title===review.title))}>Practice again</button>}</article>}</section>}
{screen==='library'&&<section className="hub-library stack"><div className="hub-feature library-feature"><div><small>QUIZ COLLECTION</small><h2>Your arcade library</h2><p>Find, organize and play your quizzes.</p></div>{canCreateQuizzes&&<button className="yellow" onClick={()=>go('libraryCreateType')}>+ Create quiz</button>}</div><div className="hub-library-tools"><input aria-label="Search quizzes" placeholder="Search quizzes…" value={search} onChange={e=>setSearch(e.target.value)}/><select aria-label="Sort quizzes" value={sort} onChange={e=>setSort(e.target.value)}><option value="recent">Recently added</option><option value="title">Title A–Z</option><option value="count">Question count</option></select></div><div className="hub-tabs">{[['all','All quizzes'],['mine','My quizzes'],['favorites','Favorites'],['drafts','Drafts']].map(([id,label])=><button key={id} aria-pressed={filter===id} className={filter===id?'yellow':''} onClick={()=>setFilter(id)}>{label}</button>)}</div>{filter==='drafts'?<article className="card stack"><h2>{draft.title||'Untitled draft'}</h2><p>{draft.questions.length} question(s) · saved locally</p>{canCreateQuizzes&&<button onClick={()=>{setLibraryEdit(true);go('manual')}}>Continue editing</button>}</article>:<div className="grid three hub-library-grid">{quizzes.filter(q=>q.title.toLowerCase().includes(search.toLowerCase())&&(filter!=='mine'||q.id!=='starter')&&(filter!=='favorites'||favorites.includes(q.id))).sort((a,b)=>sort==='title'?a.title.localeCompare(b.title):sort==='count'?b.questions.length-a.questions.length:quizzes.indexOf(b)-quizzes.indexOf(a)).map(q=>{const st=quizStatus(q);return <article className="card hub-quiz" key={q.id}><div className="hub-quiz-art">{q.coverImage?<Photo id={q.coverImage} alt="Quiz cover"/>:<img src={img('illustrations/solo')} alt=""/>}<button aria-label={favorites.includes(q.id)?'Remove favorite':'Add favorite'} aria-pressed={favorites.includes(q.id)} onClick={()=>setFavorites(a=>a.includes(q.id)?a.filter(x=>x!==q.id):[...a,q.id])}>{favorites.includes(q.id)?'★':'☆'}</button></div><h2>{q.title}</h2><small>{q.questions.length} questions{isPracticeOnly(q)?' · Practice only':` · ${QUIZ_STATUS_LABELS[st]}${q.quizType?` · ${q.quizType==='official'?'Official':'Casual'}`:''}`}</small>{q.reviewNote&&st==='rejected'&&<small>Note: {q.reviewNote}</small>}<div className="controls"><button className="blue" onClick={()=>start(q)}>Practice</button>{!isPracticeOnly(q)&&canHostGames&&<button onClick={()=>host(q)}>Host</button>}<button onClick={()=>setPreview(q)}>Preview</button>{q.id!=='starter'&&canCreateQuizzes&&<button onClick={()=>openEditor(q)}>Edit</button>}{(isPracticeOnly(q)?canCopyForPractice:canCreateQuizzes)&&<button onClick={()=>duplicateQuiz(q)}>Duplicate</button>}{q.id!=='starter'&&canCreateQuizzes&&<button onClick={()=>{if(confirm('Delete this quiz?')){if(user?.cloud&&isUuid(q.id))deleteCloudQuiz(q.id);setQuizzes(a=>a.filter(x=>x.id!==q.id));setFavorites(a=>a.filter(x=>x!==q.id));setPreview(null)}}}>Delete</button>}</div></article>})}</div>}{filter!=='drafts'&&!quizzes.some(q=>q.title.toLowerCase().includes(search.toLowerCase())&&(filter!=='mine'||q.id!=='starter')&&(filter!=='favorites'||favorites.includes(q.id)))&&<article className="card">No matching quizzes.</article>}{preview&&<article className="card stack"><div className="controls"><h2>{preview.title} — preview</h2><button onClick={()=>setPreview(null)}>Close</button></div>{preview.questions.map((q,i)=><div className="hub-review" key={i}><b>{i+1}. {q[0]}</b><Photo id={q[3]?.image}/><QuizAudio id={q[3]?.audio}/>{q[1].map((a,j)=><div key={j}>{a}<Photo id={q[3]?.options?.[j]}/></div>)}<small>Correct: {solution(q)}</small></div>)}</article>}</section>}
{screen==='profile'&&<div className="grid two"><article className="card stack"><Avatar chosen={chosen}/><h2>{user.name}</h2><small>Role: <strong>{ROLE_LABELS[user.role]||'Player'}</strong>{user.email?` · ${user.email}`:''} · {user.cloud?'Supabase Cloud':'Local profile'}</small><button onClick={()=>go('characters')}>Customize character</button>{canManageAccounts&&<button className="yellow" onClick={()=>go('admin')}>Open Admin &amp; Access</button>}<label>Display name<input maxLength={30} value={user.name} onChange={e=>{const nextName=e.target.value;setUser(u=>({...u,name:nextName}));if(user.id)setAccounts(prev=>prev.map(a=>a.id===user.id?{...a,name:nextName.trim()||a.name}:a))}}/></label><div className="stack"><h3>Access permissions</h3>{(()=>{const perms=resolvePermissions(user,accessPolicy);return PERMISSIONS.map(p=><small key={p.key}>{perms[p.key]?'✓':'✕'} {p.label}</small>)})()}</div></article><article className="card stack"><h2>Quiz history</h2>{history.length?history.map((r,i)=><div className="activity" key={i}><b>{r.title}</b><p>{scoreText(r)} · {r.mode}</p><small>{new Date(r.date).toLocaleDateString()}</small></div>):<p>No completed quizzes yet.</p>}</article></div>}
{screen==='admin'&&canManageAccounts&&<AdminAccess currentUser={user} accounts={accounts} setAccounts={setAccounts} policy={accessPolicy} setPolicy={setAccessPolicy} auditLog={auditLog} setAuditLog={setAuditLog} quizzes={quizzes} setQuizzes={setQuizzes} onSyncSession={updated=>setUser(sessionUserFromAccount(updated))}/>}
{screen==='approvals'&&(canApproveQuizzes||canManageAccounts)&&<QuizApprovalsPanel currentUser={user} policy={accessPolicy} quizzes={quizzes} setQuizzes={setQuizzes} onLog={(action,target,detail)=>setAuditLog(prev=>appendAuditEntry(prev,{actor:user?.email||user?.name||'Reviewer',action,target,detail}))}/>}
{screen==='settings'&&<><SoloPreferences preferences={soloPrefs} setPreferences={setSoloPrefs}/><SyncPanel preferences={soloPrefs} setPreferences={setSoloPrefs} status={syncStatus} onSync={()=>setSyncPulse(p=>p+1)}/></>}
{screen==='settings'&&<article className="card stack narrow"><h2>Appearance</h2>{themeSelect}<p>Arcade Club / Arcade After Dark</p><small>Preferences and progress are stored in this browser only.</small></article>}
{screen==='help'&&<HowToPlay/>}
{soloReminder&&<div className="qa-solo-reminder" role="status">Time for your daily study practice. <button onClick={()=>{setSoloReminder(false);go('solo')}}>Open Solo</button><button onClick={()=>setSoloReminder(false)}>Dismiss</button></div>}
{notice&&<p className="notice" role="status">{notice}</p>}</main></div>}

function MultiplayerChoices({onChoose, canHost = true, isAdmin = false}) {
  const choices = [
    {id: 'join', route: 'join', label: 'Join', hint: 'Enter a room code or scan a QR code.'},
    {id: 'host', route: 'hostType', label: 'Host Game', hint: canHost ? 'Create a quiz or choose one from your library.' : isAdmin ? 'Administrator accounts cannot host multiplayer games.' : 'Hosting is disabled for your role.'},
  ];

  return <section className="mp-choices" aria-label="Multiplayer options">
    {choices.map(({id, route, label, hint}) => (
      <MultiplayerCard key={id} id={id} label={label} hint={hint}
        illustration={'multiplayer-' + id} width={1711} height={919} onClick={() => onChoose(route)}/>
    ))}
  </section>;
}

function MultiplayerCard({id, label, hint, illustration, width, height, onClick}) {
  return <button type="button" className="mp-choice" data-option={id}
    aria-labelledby={'mp-choice-' + id} aria-describedby={'mp-choice-hint-' + id} onClick={onClick}>
    <img className="mp-choice-art" src={'/assets/illustrations/' + illustration + '.webp'}
      width={width} height={height} alt=""/>
    <span className="mp-choice-content">
      <span className="mp-choice-copy">
        <strong id={'mp-choice-' + id}>{label}</strong>
        <span id={'mp-choice-hint-' + id}>{hint}</span>
      </span>
      <span className="mp-choice-arrow" aria-hidden="true">
        <ArrowIcon direction="right" size={22}/>
      </span>
    </span>
  </button>;
}

function QuizTypePicker({quiz, backLabel, onSelect, onBack, canOfficial = true}) {
  const heading = useRef(null);
  useEffect(() => {heading.current?.focus();}, []);

  return <section className="mp-mode-picker" aria-labelledby="quiz-type-heading">
    <BackButton label={backLabel || (quiz ? 'Library' : 'Multiplayer')} onClick={onBack}/>
    <h2 id="quiz-type-heading" tabIndex={-1} ref={heading}>Choose quiz type</h2>
    {quiz && <p>{quiz.title}</p>}
    <div className="mp-choices">
      <MultiplayerCard id="casual" label="Casual Quiz" illustration="quiz-type-casual" width={1556} height={1011}
        hint="Score for accuracy and speed. Add a leaderboard or arcade bonuses." onClick={() => onSelect('casual')}/>
      <MultiplayerCard id="official" label="Official Quiz" illustration="quiz-type-official" width={1557} height={1010}
        hint={canOfficial ? 'Use fixed points, review submissions, and release scores privately.' : 'Requires Host or Administrator permission.'}
        onClick={() => onSelect('official')}/>
    </div>
  </section>;
}

function HostQuizChoices({onChoose, onBack}) {
  return <section className="mp-host-choices" aria-label="Quiz preparation options">
    <BackButton label="Quiz type" onClick={onBack}/>
    <div className="mp-choices">
      <MultiplayerCard id="manual" label="Create manually" hint="Write your own questions."
        illustration="host-quiz-manual" width={1556} height={1011} onClick={() => onChoose('manual')}/>
      <MultiplayerCard id="ai" label="AI-assisted" hint="Turn lesson notes into a quiz draft."
        illustration="host-quiz-ai" width={1556} height={1011} onClick={() => onChoose('ai')}/>
    </div>
    <div className="mp-host-shortcuts" role="group" aria-label="Reuse quiz content">
      <button type="button" onClick={() => onChoose('saved')}>
        <svg viewBox="0 0 48 48" fill="none" stroke="#201d19" strokeWidth="2.5" aria-hidden="true" focusable="false">
          <path fill="#f65b45" d="M8 12h9v27H8z"/>
          <path fill="#4564ce" d="M17 7h10v32H17z"/>
          <path fill="#28ad83" d="M27 14h8v25h-8z"/>
          <path fill="#ffc83d" d="M29 22h7l3 4h4v13H29zM5 39h39v5H5z"/>
        </svg>
        <span>Saved quizzes</span>
        <ArrowIcon direction="right" size={20} className="mp-host-arrow"/>
      </button>
      <button type="button" onClick={() => onChoose('bank')}>
        <svg viewBox="0 0 48 48" fill="none" stroke="#201d19" strokeWidth="2.5" aria-hidden="true" focusable="false">
          <rect x="14" y="7" width="29" height="22" rx="2" fill="#4564ce"/>
          <rect x="9" y="13" width="29" height="22" rx="2" fill="#fcdfa1"/>
          <rect x="4" y="19" width="29" height="22" rx="2" fill="#fff5e1"/>
          <path d="M10 26h17m-17 6h12"/>
        </svg>
        <span>Question bank</span>
        <ArrowIcon direction="right" size={20} className="mp-host-arrow"/>
      </button>
    </div>
  </section>;
}

function BackButton({onClick,label}){return <NavIconButton inHeader label={"Back to "+label} onClick={onClick}/> }
