'use client';
import {useState,useEffect,useRef} from 'react';
import './arcade-hub.css';
import M from './manifest.json';
import CharacterPicker from './CharacterPicker';
import ArcadeEntry from './ArcadeEntry';
import RoomLobby from './RoomLobby';
import glyphs from './glyphs';
import { supabase } from '../lib/supabase';
import { canHost, canPractice, createRoom, deleteProjectQuiz, joinRoom, listQuizzes, readProfileName, saveQuizToProject } from '../lib/arena-data';
const defaults=Object.fromEntries(M.layerOrder.map(k=>[k,M.layers[k][0].id]));
const sample={id:'starter',title:'General knowledge',questions:[['Which number is prime?',['4','7','9','12'],1],['What planet is known as the Red Planet?',['Earth','Venus','Mars','Jupiter'],2],['How many sides does a hexagon have?',['5','6','7','8'],1],['Which is a web markup language?',['HTML','SQL','Python','C'],0],['What is 8 × 7?',['54','56','64','48'],1]]};

const iconPixels={"home":[".......##.......","......####......",".....######.....","....########....","...##########...","..############..",".##############.","...##......##...","...##......##...","...##.####.##...","...##.####.##...","...##.####.##...","...##.####.##...","...####..####..."],"multiplayer":["...####..####...","..######.#####..","..######.#####..","..######.#####..","...####..####...","................","..######.#####..",".########.#####.",".########.#####.",".########.#####.",".########.#####."],"solo":[".....######.....","...##......##.##","..##........###.",".##..####..###..",".##.##..####....","##.##..###...###","##.##.###.##.###","##.##..##.##.###","##..######...###",".##..........##.",".##..........##.","..##........##..","...##########..."],"trophy":["...##########...","####........####","##.#........#.##","##.#........#.##","##.#........#.##",".###........###.","..###......###..","....##....##....",".....######.....",".......##.......",".......##.......",".......##.......","....########....","....########...."],"character":["....########....","...##########...","..###......###..","..##........##..",".###.##..##.###.",".###.##..##.###.","..##........##..","..##..####..##..","...##########...",".....######.....","...##########...","..###.####.###..","..##..####..##..","......####......"],"profile":["################","##............##","##..###.......##","##.#####.####.##","##.#####......##","##..###..####.##","##.......####.##","##.#####......##","##.#####.####.##","##............##","################"],"settings":["......####......","..##..####..##..",".##############.",".##############.","..####....####..","######....######","#####......#####","#####......#####","######....######","..####....####..",".##############.",".##############.","..##..####..##..","......####......"],"help":[".....######.....","...##......##...","..##..####..##..",".##..##..##..##.",".##......##..##.","##......##....##","##.....##.....##","##.....##.....##","##............##",".##....##....##.",".##....##....##.","..##........##..","...##......##...",".....######....."],"book":[".######..######.","##....####....##","##.....##.....##","##.###.##.###.##","##.....##.....##","##.###.##.###.##","##.....##.....##","##.###.##.###.##","##.....##.....##","##....####....##",".######..######."],"logout":[".########.......",".##....##.......",".##....##..##...",".##....##...##..",".##....##....##.",".##...##########",".##...##########",".##....##....##.",".##....##...##..",".##....##..##...",".##....##.......",".########......."],"flame":[".......##.......","......###.......","......####......",".....#####......","..##.######.....","..##########....",".###########....",".#####..#####...",".####....####...",".###..##..###...","..##..##..##....","...##....##.....","....######......"]};
function ArenaIcon({name}){const rows=iconPixels[name]||iconPixels.help;return <svg className="arena-icon" viewBox="0 0 16 16" fill="currentColor" shapeRendering="crispEdges" aria-hidden="true">{rows.flatMap((row,y)=>Array.from(row,(pixel,x)=>pixel==='#'?<rect key={`${x}-${y}`} x={x} y={y+Math.floor((16-rows.length)/2)} width="1" height="1"/>:null))}</svg>}
const navGroups=[['PLAY',[['dashboard','Dashboard','home'],['multiplayer','Multiplayer','multiplayer'],['solo','Solo Mode','solo']]],['LEARNING',[['learning','My Learning','learning'],['library','Library','book']]],['COLLECTION',[['achievements','Achievements','trophy'],['characters','Character Studio','character']]],['SUPPORT',[['help','How to play','help']]]];
const nav=[...navGroups.flatMap(g=>g[1]),['profile','Profile','profile'],['settings','Settings','settings']];
iconPixels.learning=['.......##.......','.....######.....','...##########...','.##############.','...##########...','.....######.##..','.....##..##.##..','.....######.##..','......####..##..','............##..'];
const badgeNames=['first-win','streak','speedster','champion','perfect-score','explorer','quiz-master','team-player'];
const img=(p)=>'/assets/'+p+'.png';
const read=(k,d)=>{try{return JSON.parse(localStorage.getItem('qa-retro3-'+k))??d}catch{return d}};
const write=(k,v)=>{try{localStorage.setItem('qa-retro3-'+k,JSON.stringify(v));return true}catch{return false}};
const day=()=>{let d=new Date();return `${d.getFullYear()}-${d.getMonth()+1}-${d.getDate()}`};
function Pixel({text}){let x=0,rects=[];for(const c of text){let rows=glyphs[c]?.split('/');if(!rows){x+=4;continue}rows.forEach((r,y)=>[...r].forEach((v,i)=>{if(v==='1')rects.push(<rect key={`${x+i}-${y}`} x={x+i} y={y} width="1" height="1"/>)}));x+=rows[0].length+1}return <svg className="pixel" viewBox={`0 0 ${x} 7`} role="img" aria-label={text} fill="currentColor" shapeRendering="crispEdges">{rects}</svg>}
function Avatar({chosen,small=false,transparent=false}){return <div className={'avatar '+(small?'mini':'')} role="img" aria-label="Player character">{M.layerOrder.filter(k=>!transparent||k!=='background').map(k=><img key={k} alt="" src={'/'+(M.layers[k].find(a=>a.id===chosen[k])||M.layers[k][0]).src}/>)}</div>}
function blank(){return ['', ['','','',''],0]}
export default function App(){
const [ready,setReady]=useState(false),[user,setUser]=useState(null),[screen,setScreen]=useState('dashboard'),[theme,setTheme]=useState('light'),[dark,setDark]=useState(false),[collapsed,setCollapsed]=useState(false),[chosen,setChosen]=useState(defaults),[quizzes,setQuizzes]=useState([sample]),[history,setHistory]=useState([]),[streak,setStreak]=useState(1),[notice,setNotice]=useState(''),[code,setCode]=useState(''),[room,setRoom]=useState(null),[draft,setDraft]=useState({title:'',questions:[blank()]}),[topic,setTopic]=useState(''),[game,setGame]=useState(null),[idx,setIdx]=useState(0),[seconds,setSeconds]=useState(20),[answer,setAnswer]=useState(null),[score,setScore]=useState(0),[mode,setMode]=useState('solo'),[result,setResult]=useState(null);
const [menu,setMenu]=useState(false),[search,setSearch]=useState(''),[filter,setFilter]=useState('all'),[sort,setSort]=useState('recent'),[favorites,setFavorites]=useState([]),[preview,setPreview]=useState(null),[editing,setEditing]=useState(null),[libraryEdit,setLibraryEdit]=useState(false),[responses,setResponses]=useState([]),[review,setReview]=useState(null);const accountRef=useRef(null);
const [authReady, setAuthReady] = useState(false);
const [sharedQuizzes, setSharedQuizzes] = useState([]);
const [libraryLoading, setLibraryLoading] = useState(false);
const [libraryError, setLibraryError] = useState('');
const [busy, setBusy] = useState(false);
const [libraryRevision, setLibraryRevision] = useState(0);
const accountOperation = useRef(false);
const currentUserId = user?.id;
const activeUserId = useRef(null);
const [loadedWorkspace, setLoadedWorkspace] = useState(null);
const workspaceKey = user ? (currentUserId ? `account-${currentUserId}-` : '') : null;
const availableQuizzes = currentUserId ? [sample, ...sharedQuizzes] : quizzes;
const ownQuiz = quiz => currentUserId ? quiz.creatorId === currentUserId : quiz.id !== 'starter';
const mayEdit = quiz => ownQuiz(quiz) && (!currentUserId || (quiz.editable && quiz.status === 'draft'));
const matchesLibrary = quiz => quiz.title.toLowerCase().includes(search.toLowerCase()) &&
  (filter !== 'mine' || ownQuiz(quiz)) && (filter !== 'favorites' || favorites.includes(quiz.id));

useEffect(() => {
  if (!supabase) {
    setAuthReady(true);
    return;
  }
  const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
    const account = session?.user;
    const nextId = account?.id ?? null;
    if (activeUserId.current !== nextId) {
      setSharedQuizzes([]);
      setLoadedWorkspace(null);
      setPreview(null);
      setReview(null);
      setRoom(null);
      setScreen('dashboard');
      setNotice('');
    }
    activeUserId.current = nextId;
    setUser(previous => {
      if (account) {
        const accountName = account.user_metadata?.full_name;
        return { id: account.id, accountName, name: accountName || (previous?.id === account.id && previous.name) || account.email?.split('@')[0] || 'Player' };
      }
      return previous?.id ? null : previous;
    });
    if (event === 'SIGNED_OUT') {
      setRoom(null);
      setScreen('dashboard');
      setNotice('');
    }
    setAuthReady(true);
  });
  return () => subscription.unsubscribe();
}, []);

useEffect(() => {
  if (!currentUserId || user.accountName) return;
  let active = true;
  readProfileName(currentUserId).then(name => {
    if (active && name) setUser(previous => previous?.id === currentUserId && !previous.accountName ? { ...previous, name } : previous);
  });
  return () => { active = false; };
}, [currentUserId, user?.accountName]);

useEffect(() => {
  if (workspaceKey === null) return;
  setFavorites(read(workspaceKey + 'favorites', []));
  setEditing(read(workspaceKey + 'editing', null));
  setLibraryEdit(read(workspaceKey + 'libraryEdit', false));
  setHistory(read(workspaceKey + 'history', []));
  setDraft(read(workspaceKey + 'draft', { title: '', questions: [blank()] }));
  setLoadedWorkspace(workspaceKey);
}, [workspaceKey]);

useEffect(() => {
  if (workspaceKey === null || workspaceKey !== loadedWorkspace) return;
  write(workspaceKey + 'favorites', favorites);
  write(workspaceKey + 'editing', editing);
  write(workspaceKey + 'libraryEdit', libraryEdit);
  write(workspaceKey + 'history', history);
  write(workspaceKey + 'draft', draft);
}, [workspaceKey, loadedWorkspace, favorites, editing, libraryEdit, history, draft]);

useEffect(() => {
  if (!currentUserId) {
    setSharedQuizzes([]);
    setLibraryError('');
    setLibraryLoading(false);
    return;
  }
  let active = true;
  setLibraryLoading(true);
  setLibraryError('');
  listQuizzes()
    .then(rows => { if (active) setSharedQuizzes(rows); })
    .catch(error => { if (active) setLibraryError(error.message || 'Could not load shared quizzes.'); })
    .finally(() => { if (active) setLibraryLoading(false); });
  return () => { active = false; };
}, [currentUserId, libraryRevision]);
useEffect(()=>{if(!menu)return;const outside=e=>{if(!accountRef.current?.contains(e.target))setMenu(false)};const key=e=>{if(e.key==='Escape'){setMenu(false);accountRef.current?.querySelector('button')?.focus()}};document.addEventListener('pointerdown',outside);document.addEventListener('keydown',key);return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',key)}},[menu]);
useEffect(()=>{setTheme(read('theme','light'));setCollapsed(read('collapsed',innerWidth<900));setChosen({...defaults,...read('character',{})});setQuizzes(read('quizzes',[sample]));let s=read('streak',{date:'',count:0});let yesterday=new Date();yesterday.setDate(yesterday.getDate()-1);let yd=`${yesterday.getFullYear()}-${yesterday.getMonth()+1}-${yesterday.getDate()}`;let count=s.date===day()?s.count:s.date===yd?s.count+1:1;setStreak(count);write('streak',{date:day(),count});setReady(true)},[]);
useEffect(()=>{if(!ready)return;let m=matchMedia('(prefers-color-scheme: dark)');const apply=()=>{let d=theme==='dark'||theme==='system'&&m.matches;setDark(d);document.documentElement.dataset.theme=d?'dark':'light'};apply();m.addEventListener('change',apply);write('theme',theme);return()=>m.removeEventListener('change',apply)},[theme,ready]);
useEffect(()=>{if(ready){write('collapsed',collapsed);write('quizzes',quizzes)}},[ready,collapsed,quizzes]);
useEffect(()=>{if(screen!=='game'||answer!==null)return;let t=setInterval(()=>setSeconds(s=>Math.max(0,s-1)),1000);return()=>clearInterval(t)},[screen,idx,answer]);
useEffect(()=>{if(screen==='game'&&seconds===0&&answer===null)setAnswer(-1)},[seconds,screen,answer]);
function go(s){setMenu(false);setPreview(null);setReview(null);if(screen==='game'&&s!=='game'&&!confirm('Leave this quiz? Current progress will be lost.'))return;setScreen(s);setNotice('');window.scrollTo(0,0)}
function start(q,m='solo'){setResponses([]);setPreview(null);setGame(q);setMode(m);setIdx(0);setSeconds(20);setAnswer(null);setScore(0);setScreen('game');setNotice('')}
function pick(i){if(answer!==null||seconds===0)return;setAnswer(i);if(i===game.questions[idx][2])setScore(s=>s+1)}
function next(){if(idx+1<game.questions.length){setResponses(a=>[...a,answer]);setIdx(i=>i+1);setAnswer(null);setSeconds(20)}else{let r={quizId:game.id,title:game.title,score,total:game.questions.length,mode,date:new Date().toISOString(),questions:game.questions,answers:[...responses,answer]};setResult(r);setHistory(h=>[r,...h]);setScreen('results')}}
async function withAccountOperation(operation) {
  if (accountOperation.current) return;
  accountOperation.current = true;
  setBusy(true);
  setNotice('');
  try {
    await operation();
  } catch (error) {
    if (activeUserId.current === (currentUserId ?? null)) setNotice(error.message || 'Try again.');
  } finally {
    accountOperation.current = false;
    setBusy(false);
  }
}

function openRoom(session, title) {
  if (activeUserId.current !== currentUserId) return;
  setRoom({ ...session, title });
  go('lobby');
}

function host(quiz) {
  if (!canHost(quiz, currentUserId)) {
    setNotice(currentUserId ? 'Choose one of your reviewed or published quizzes.' : 'Sign in to host a shared room.');
    return;
  }
  return withAccountOperation(async () => openRoom(await createRoom(quiz, currentUserId), quiz.title));
}

function join(event) {
  event.preventDefault();
  if (!currentUserId || !/^\d{6}$/.test(code)) return;
  return withAccountOperation(async () => {
    const session = await joinRoom(code);
    openRoom(session, sharedQuizzes.find(quiz => quiz.id === session.quiz_id)?.title);
  });
}

function finishSavingQuiz() {
  setDraft({ title: '', questions: [blank()] });
  setEditing(null);
  setLibraryEdit(false);
  go(libraryEdit ? 'library' : 'saved');
}

function saveQuiz() {
  const title = draft.title.trim();
  const questions = draft.questions.map(([text, options, correct]) => [text.trim(), options.map(option => option.trim()), correct]);
  if (!title || !questions.length || questions.some(([text, options, correct]) =>
    !text || options.some(option => !option) || new Set(options.map(option => option.toLowerCase())).size !== 4 ||
    !Number.isInteger(correct) || correct < 0 || correct >= options.length)) {
    setNotice('Enter a title, every question and four distinct answers.');
    return;
  }
  if (!currentUserId) {
    const quiz = { title, questions, id: editing || Date.now().toString() };
    setQuizzes(previous => editing ? previous.map(row => row.id === editing ? quiz : row) : [...previous, quiz]);
    finishSavingQuiz();
    return;
  }
  return withAccountOperation(async () => {
    const saved = await saveQuizToProject({ id: editing, title, questions }, currentUserId);
    if (activeUserId.current !== currentUserId) return;
    setSharedQuizzes(previous => [saved, ...previous.filter(quiz => quiz.id !== saved.id)]);
    finishSavingQuiz();
    setNotice(libraryEdit ? 'Quiz saved to the shared library.' : 'Draft saved. A host can start a room once the quiz is reviewed or published.');
  });
}

function duplicateQuiz(quiz) {
  openEditor({ ...quiz, id: null, title: quiz.title + ' (copy)' });
}

function deleteQuiz(quiz) {
  if (!ownQuiz(quiz) || !confirm('Delete this quiz?')) return;
  const removeFromLibrary = () => {
    setFavorites(previous => previous.filter(id => id !== quiz.id));
    setPreview(null);
  };
  if (!currentUserId) {
    setQuizzes(previous => previous.filter(row => row.id !== quiz.id));
    removeFromLibrary();
    return;
  }
  return withAccountOperation(async () => {
    await deleteProjectQuiz(quiz, currentUserId);
    if (activeUserId.current !== currentUserId) return;
    setSharedQuizzes(previous => previous.filter(row => row.id !== quiz.id));
    removeFromLibrary();
  });
}

function signOut() {
  if (!currentUserId) {
    setUser(null);
    go('dashboard');
    return;
  }
  return withAccountOperation(async () => {
    const { error } = await supabase.auth.signOut({ scope: 'local' });
    if (error) throw error;
    setMenu(false);
  });
}

function saveDisplayName(event) {
  event.preventDefault();
  const name = new FormData(event.currentTarget).get('displayName').trim();
  if (!name) return;
  if (!currentUserId) {
    setUser({ name });
    setNotice('Guest name updated.');
    return;
  }
  return withAccountOperation(async () => {
    const { error } = await supabase.auth.updateUser({ data: { full_name: name } });
    if (error) throw error;
    if (activeUserId.current === currentUserId) setNotice('Display name updated.');
  });
}
function openEditor(q=null){if(draft.title.trim()||draft.questions.some(q=>q[0].trim()||q[1].some(a=>a.trim()))){if(!confirm('Replace the current unfinished draft?'))return;}setEditing(q?.id||null);setLibraryEdit(true);if(q)setDraft({title:q.title,questions:q.questions.map(x=>[x[0],[...x[1]],x[2]])});else setDraft({title:'',questions:[blank()]});go('manual')}
function editQ(i,fn){setDraft(d=>({...d,questions:d.questions.map((q,j)=>j===i?fn(q):q)}))}
const icon=(n)=>img(`${dark?'icons-dark':'icons'}/${n}`), unlocked=(b)=>({ 'first-win':history.some(r=>r.score>0),streak:streak>=3,'perfect-score':history.some(r=>r.score===r.total),explorer:history.length>0,'quiz-master':history.length>=10,'team-player':history.some(r=>r.mode==='multiplayer'),speedster:false,champion:false}[b]);
const themeSelect=<label>Theme <select value={theme} onChange={e=>setTheme(e.target.value)}><option value="light">Light</option><option value="dark">Dark</option><option value="system">System</option></select></label>;
if (!ready || !authReady || (user && workspaceKey !== loadedWorkspace)) return <div className="loading" role="status">Loading Quiz Arena…</div>;
if (!user) return <ArcadeEntry onGuest={() => { setUser({ name: 'Guest' }); setScreen('dashboard'); }} />;
return <div className={'shell '+(collapsed?'collapsed':'')+(screen==='game'?' playing':'')+(screen==='dashboard'?' hub-dashboard':'')}><aside><div className="brand"><img src={img('brand/'+(collapsed?'app-icon':dark?'logo-dark':'logo'))} alt="Quiz Arena"/><button title={collapsed?"Expand sidebar":"Collapse sidebar"} aria-label={collapsed?"Expand sidebar":"Collapse sidebar"} aria-expanded={!collapsed} onClick={()=>setCollapsed(!collapsed)}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 5h16v14H4z M9 5v14"/><path d={collapsed?"m12 9 3 3-3 3":"m15 9-3 3 3 3"}/></svg></button></div><nav className="hub-nav">{navGroups.map(([group,items])=><div className="hub-nav-group" key={group}><small>{group}</small>{items.map(([id,label,i])=><button key={id} title={label} aria-label={label} aria-current={screen===id?'page':undefined} className={screen===id?'active':''} onClick={()=>go(id)}><ArenaIcon name={i}/><span>{label}</span></button>)}</div>)}</nav></aside><main className={screen==='game'?'game-main':screen==='dashboard'?'dashboard-main':''}><header><div><h1>{nav.find(n=>n[0]===screen)?.[1]||({host:'Host Game',join:'Join Game',manual:'Quiz editor',ai:'AI-Assisted',saved:'Saved Quizzes',lobby:'Game lobby',game:'Quiz in progress',results:'Results'}[screen])}</h1></div><div className="header-tools account-wrap qa-account" ref={accountRef}><button className="player-chip qa-account-trigger" type="button" aria-expanded={menu} aria-controls="account-dropdown" onClick={()=>setMenu(v=>!v)}><Avatar chosen={chosen} small/><span>{user.name}</span><svg className="qa-chevron" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M4 6l4 4 4-4"/></svg></button>{menu&&<div className="account-dropdown qa-account-menu" id="account-dropdown" aria-label="Account options"><small>MY ACCOUNT</small><button type="button" onClick={()=>go('profile')}><ArenaIcon name="profile"/><span>My Profile</span></button><button type="button" onClick={()=>go('settings')}><ArenaIcon name="settings"/><span>Settings</span></button><div className="qa-menu-divider"/><button type="button" className="qa-signout" disabled={busy} onClick={signOut}><ArenaIcon name="logout"/><span>Sign out</span></button></div>}</div></header>
{screen==='dashboard'&&<><div className="card hero"><div className="hero-copy"><h2 className="welcome-title" aria-label="Welcome to Quiz Arena"><span className="welcome-ribbon">WELCOME TO</span><span className="welcome-wordmark"><Pixel text="QUIZ ARENA"/></span></h2><p>Good to see you, {user.name}. Ready to play?</p></div><div className="hero-art"><span className="arcade-spark spark-one" aria-hidden="true"/><span className="arcade-spark spark-two" aria-hidden="true"/><img className="machine" src={img('illustrations/arcade-machine')} alt="Arcade machine"/><div className="mascot"><Avatar chosen={chosen} transparent/></div></div></div><div className="arcade-score-row">{[['flame','Daily streak',`${streak} day${streak===1?'':'s'}`],['trophy','Completed quizzes',history.length],['book','Saved quizzes',availableQuizzes.length]].map(([i,n,v])=><article className={`arcade-score-tile arcade-score-${i}`} key={i}><span className="arcade-score-icon"><ArenaIcon name={i}/></span><span className="arcade-score-label">{n}</span><strong className="arcade-score-value">{v}</strong></article>)}</div><div className="section-line"><h2>Choose your arena</h2></div><div className="grid two">{[['multi','Multiplayer','Compete','Join a room or host a quiz.','red','multiplayer'],['solo','Solo Mode','Practice','Practice at your own pace.','blue','solo']].map(([c,n,t,d,b,s])=><article className={'card mode '+c} key={s}><div><span className="mode-tag">{t}</span><h3>{n}</h3><p>{d}</p><button className={b} onClick={()=>go(s)}>{s==='solo'?'Start practice':'Play multiplayer'} →</button></div><div className="mode-art" aria-hidden="true"><Avatar chosen={chosen} transparent/>{s==='multiplayer'&&<Avatar chosen={{...defaults,outfit:M.layers.outfit[1].id,hair:M.layers.hair[8].id}} transparent/>}<img className="mode-symbol" src={img('illustrations/'+s)} alt=""/></div></article>)}</div><div className="section-line"><h2>Player progress</h2></div><div className="grid three progress-grid"><article className="card"><h3>Achievements</h3><div className="badges">{badgeNames.slice(0,4).map(b=><img key={b} src={img('badges/'+b+(unlocked(b)?'':'-locked'))} alt={b}/>)}</div><button onClick={()=>go('achievements')}>View badges →</button></article><article className="card"><h3>Daily streak</h3><div className="days">{Array.from({length:7},(_,i)=><span key={i} className={i<Math.min(streak,7)?'earned':'unearned'}>{i+1}</span>)}</div><small>{streak} consecutive day{streak===1?'':'s'}</small></article><article className="card"><h3>Recent activity</h3>{history.length?<div className="activity">{history.slice(0,2).map((r,i)=><p key={i}>{r.title} <b>{r.score}/{r.total}</b></p>)}</div>:<div className="empty"><img src={img('illustrations/empty-activity')} alt=""/><div><b>No recent quizzes</b><br/><small>Your results appear here.</small></div></div>}<button className="hub-history-link" onClick={()=>go('learning')}>View history →</button></article></div></>}
{screen==='multiplayer'&&<div className="grid two"><article className="card stack"><h2>Join Game</h2><img className="feature-art" src={img('illustrations/multiplayer')} alt=""/><p>Enter a six-digit room code.</p><button className="red" onClick={()=>currentUserId?go('join'):setNotice('Sign in to join a shared room.')}>Join Game</button></article><article className="card stack"><h2>Host Game</h2><img className="feature-art" src={img('illustrations/arcade-machine')} alt=""/><p>Open a room with a reviewed or published quiz.</p><button className="yellow" onClick={()=>currentUserId?go('host'):setNotice('Sign in to host a shared room.')}>Host Game</button></article></div>}
{screen==='join'&&(
  <form className="card stack narrow" onSubmit={join}>
    <h2>Enter room code</h2>
    <p>Ask your host for the six-digit room code.</p>
    <label>Room code<input required pattern="[0-9]{6}" maxLength={6} inputMode="numeric" value={code} onChange={event=>setCode(event.target.value.replace(/\D/g,''))}/></label>
    <button className="red" disabled={busy||code.length!==6}>Join room</button>
    <button type="button" onClick={()=>go('multiplayer')}>Back</button>
  </form>
)}
{screen==='host'&&<div className="grid three">{[['Manual','manual','Write your own questions.'],['AI-Assisted','ai','Try a local generation demonstration.'],['Saved Quizzes','saved','Use a quiz from your library.']].map(([n,s,d])=><article className="card stack" key={s}><h2>{n}</h2><p>{d}</p><button className="yellow" onClick={()=>{setEditing(null);setLibraryEdit(false);go(s)}}>Select</button></article>)}</div>}
{screen==='manual'&&<div className="stack"><article className="card stack"><label>Quiz title<input value={draft.title} onChange={e=>setDraft(d=>({...d,title:e.target.value}))}/></label><small>Draft autosaves locally.</small></article>{draft.questions.map((q,i)=><article className="card stack" key={i}><div className="controls"><h3>Question {i+1}</h3><button disabled={draft.questions.length===1} onClick={()=>setDraft(d=>({...d,questions:d.questions.filter((_,j)=>j!==i)}))}>Remove</button></div><label>Question<input value={q[0]} onChange={e=>editQ(i,a=>[e.target.value,a[1],a[2]])}/></label><div className="grid two">{q[1].map((a,j)=><label key={j}>Option {j+1}<input value={a} onChange={e=>editQ(i,q=>[q[0],q[1].map((v,k)=>k===j?e.target.value:v),q[2]])}/></label>)}</div><label>Correct option<select value={q[2]} onChange={e=>editQ(i,a=>[a[0],a[1],Number(e.target.value)])}>{[0,1,2,3].map(j=><option key={j} value={j}>{j+1}</option>)}</select></label></article>)}<div className="controls"><button onClick={()=>setDraft(d=>({...d,questions:[...d.questions,blank()]}))}>Add question</button><button className="green" disabled={busy} onClick={saveQuiz}>{busy?'Saving?':'Save to library'}</button></div></div>}
{screen==='ai'&&<article className="card stack narrow"><h2>AI-Assisted preview</h2><p>No AI service is connected. This loads editable sample questions, not generated answers.</p><label>Quiz title or topic<input value={topic} onChange={e=>setTopic(e.target.value)}/></label><button className="yellow" onClick={()=>{setDraft({title:topic.trim()||'General knowledge',questions:sample.questions.map(q=>[q[0],[...q[1]],q[2]])});go('manual')}}>Load sample draft</button></article>}
{(screen==='saved'||screen==='solo')&&(
  <>
    <p className="muted">{screen==='solo'?'Choose a quiz and practice at your own pace.':'Choose a reviewed or published quiz to host.'}</p>
    <div className="grid two">
      {availableQuizzes.filter(quiz=>screen==='solo'?canPractice(quiz):canHost(quiz,currentUserId)).map(quiz=>(
        <article className="card stack library-card" key={quiz.id}>
          <img className="library-art" src={img('illustrations/solo')} alt=""/>
          <h2>{quiz.title}</h2>
          <small>{quiz.questions.length} questions</small>
          <button className="blue" disabled={busy} onClick={()=>screen==='solo'?start(quiz):host(quiz)}>{screen==='solo'?'Start practice':'Host quiz'}</button>
        </article>
      ))}
    </div>
    {screen==='saved'&&!libraryLoading&&!availableQuizzes.some(quiz=>canHost(quiz,currentUserId))&&<p>You have no reviewed or published quizzes to host yet.</p>}
  </>
)}
{screen==='lobby'&&room&&<RoomLobby key={room.id} session={room} userId={currentUserId} onLeave={()=>{setRoom(null);go('multiplayer')}}/>}
{screen==='game'&&game&&<section className="game-stage arcade-play"><div className="play-top"><button onClick={()=>go(mode==='solo'?'solo':'multiplayer')}>← Exit quiz</button><div className="play-title"><Pixel text={mode==='solo'?'SOLO MODE':'MULTIPLAYER'}/><small>{game.title}</small></div><div className="game-player"><Avatar chosen={chosen} small/><b>{user.name}</b></div></div><div className="play-hud">{[['trophy','SCORE',score+' / '+game.questions.length,'gold'],['book','QUESTION',(idx+1)+' / '+game.questions.length,'blue'],['help','TIME LEFT','00:'+String(seconds).padStart(2,'0'),'mint']].map(([icon,label,value,color])=><div key={label} className={'play-meter '+color+(label==='TIME LEFT'&&seconds<=5?' urgent':'')}><ArenaIcon name={icon}/><div><small>{label}</small><div className="play-checks"/></div><strong>{value}</strong></div>)}</div><progress aria-label="Time remaining" value={seconds} max={20}/><div className="play-cabinet"><div className="play-ribbon">QUESTION {idx+1}</div><article className="question-board"><div className="play-mascot"><Avatar chosen={chosen} transparent/></div><h2>{game.questions[idx][0]}</h2></article><div className="options game-options">{game.questions[idx][1].map((a,i)=><button key={i} disabled={answer!==null} className={'choice choice-'+i+' '+(answer!==null?(i===game.questions[idx][2]?'correct':i===answer?'wrong':''):'')} onClick={()=>pick(i)}><span className="choice-letter">{String.fromCharCode(65+i)}</span><span>{a}</span>{answer!==null&&i===game.questions[idx][2]&&<span className="choice-mark">✓</span>}{answer===i&&i!==game.questions[idx][2]&&<span className="choice-mark">×</span>}</button>)}</div></div><div className="play-bottom"><div className="play-progress"><small>QUIZ PROGRESS · {idx+(answer!==null?1:0)} / {game.questions.length}</small><div className="question-track" aria-label="Quiz progress">{game.questions.map((_,i)=><span key={i} className={i<idx||i===idx&&answer!==null?'past':i===idx?'current':''}/>)}</div></div><div className="game-feedback"><p role="status">{answer!==null?<><b>{answer===game.questions[idx][2]?'Correct!':answer===-1?'Time is up!':'Not quite.'}</b> Correct answer: {game.questions[idx][1][game.questions[idx][2]]}</>:'Select one answer before time runs out.'}</p><button className="yellow" disabled={answer===null} onClick={next}>{idx+1===game.questions.length?'View results':'Next question →'}</button></div></div></section>}
{screen==='results'&&result&&<article className="card stack narrow result"><img className="feature-art" src={img('illustrations/trophy')} alt="Trophy"/><Pixel text="GAME COMPLETE"/><h2>{result.score} / {result.total}</h2><p>{Math.round(result.score/result.total*100)}% accuracy</p><button className="yellow" onClick={()=>start(game,mode)}>Practice again</button><button onClick={()=>go('dashboard')}>Back to dashboard</button></article>}
{screen==='characters'&&<div className="qa-studio-layout"><article className="card stack qa-studio-preview"><h2>Your character</h2><Avatar chosen={chosen}/><div className="controls"><button className="yellow" onClick={()=>setChosen(Object.fromEntries(M.layerOrder.map(k=>[k,M.layers[k][Math.floor(Math.random()*M.layers[k].length)].id])))}>Randomize</button><button onClick={()=>setChosen(defaults)}>Reset</button><button className="green" onClick={()=>setNotice(write('character',chosen)?'Character saved locally.':'Storage unavailable.')}>Save character</button></div></article><CharacterPicker chosen={chosen} setChosen={setChosen}/></div>}
{screen==='achievements'&&<div className="grid three">{badgeNames.map(b=><article className="card badge-card" key={b}><img src={img('badges/'+b+(unlocked(b)?'':'-locked'))} alt=""/><h3>{b.replaceAll('-',' ')}</h3><small>{unlocked(b)?'Unlocked': ['speedster','champion'].includes(b)?'Requires future game integration':'Locked'}</small></article>)}</div>}
{screen==='learning'&&<section className="hub-learning stack"><div className="hub-feature learning-feature"><div><small>MY LEARNING</small><h2>Build your high score.</h2><p>Review your attempts and practice what you missed.</p></div><ArenaIcon name="learning"/></div><div className="arcade-score-row">{[['trophy','Quizzes taken',history.length],['book','Average accuracy',history.length?Math.round(history.reduce((sum,r)=>sum+r.score/r.total,0)/history.length*100)+'%':'—'],['flame','Best accuracy',history.length?Math.round(Math.max(...history.map(r=>r.score/r.total))*100)+'%':'—']].map(([i,n,v])=><article className={'arcade-score-tile arcade-score-'+i} key={n}><span className="arcade-score-icon"><ArenaIcon name={i}/></span><span className="arcade-score-label">{n}</span><strong className="arcade-score-value">{v}</strong></article>)}</div><div className="grid two"><article className="card stack"><h2>Quiz performance</h2>{history.length?Array.from(new Set(history.map(r=>r.title))).map(title=>{const list=history.filter(r=>r.title===title),pct=Math.round(list.reduce((a,r)=>a+r.score/r.total,0)/list.length*100);return <div key={title} className="hub-performance"><div><b>{title}</b><strong>{pct}%</strong></div><progress max={100} value={pct}/><small>{list.length} attempt{list.length===1?'':'s'}</small></div>}):<p className="muted">Complete a quiz to see your performance.</p>}</article><article className="card stack"><h2>Learning history</h2>{history.length?history.map((r,i)=><div className="hub-history" key={i}><div><b>{r.title}</b><small>{r.mode} · {new Date(r.date).toLocaleDateString()}</small></div><strong>{r.score}/{r.total}</strong><button onClick={()=>setReview(r)}>Review</button></div>):<><p>No attempts yet.</p><button className="blue" onClick={()=>go('solo')}>Start practice</button></>}</article></div>{review&&<article className="card stack"><div className="controls"><h2>{review.title} — review</h2><button onClick={()=>setReview(null)}>Close</button></div>{review.questions?review.questions.map((q,i)=><div className="hub-review" key={i}><b>{i+1}. {q[0]}</b><p>Your answer: {q[1][review.answers?.[i]]??'No answer'}</p><p>Correct answer: {q[1][q[2]]}</p></div>):<p>Answer details were not recorded for this older attempt.</p>}{(review.questions||availableQuizzes.some(q=>q.id===review.quizId||q.title===review.title))&&<button className="yellow" onClick={()=>start(review.questions?{id:review.quizId,title:review.title,questions:review.questions}:availableQuizzes.find(q=>q.id===review.quizId||q.title===review.title))}>Practice again</button>}</article>}</section>}
{screen==='library'&&<section className="hub-library stack"><div className="hub-feature library-feature"><div><small>QUIZ COLLECTION</small><h2>Your arcade library</h2><p>Find, organize and play your quizzes.</p></div><button className="yellow" onClick={()=>openEditor()}>+ Create quiz</button></div><div className="hub-library-tools"><input aria-label="Search quizzes" placeholder="Search quizzes…" value={search} onChange={e=>setSearch(e.target.value)}/><select aria-label="Sort quizzes" value={sort} onChange={e=>setSort(e.target.value)}><option value="recent">Recently added</option><option value="title">Title A–Z</option><option value="count">Question count</option></select></div><div className="hub-tabs">{[['all','All quizzes'],['mine','My quizzes'],['favorites','Favorites'],['drafts','Drafts']].map(([id,label])=><button key={id} aria-pressed={filter===id} className={filter===id?'yellow':''} onClick={()=>setFilter(id)}>{label}</button>)}</div>{filter==='drafts'?<article className="card stack"><h2>{draft.title||'Untitled draft'}</h2><p>{draft.questions.length} question(s) · saved locally</p><button onClick={()=>{setLibraryEdit(true);go('manual')}}>Continue editing</button></article>:<div className="grid three hub-library-grid">{availableQuizzes.filter(matchesLibrary).sort((a,b)=>sort==='title'?a.title.localeCompare(b.title):sort==='count'?b.questions.length-a.questions.length:currentUserId?availableQuizzes.indexOf(a)-availableQuizzes.indexOf(b):availableQuizzes.indexOf(b)-availableQuizzes.indexOf(a)).map(q=><article className="card hub-quiz" key={q.id}><div className="hub-quiz-art"><img src={img('illustrations/solo')} alt=""/><button aria-label={favorites.includes(q.id)?'Remove favorite':'Add favorite'} aria-pressed={favorites.includes(q.id)} onClick={()=>setFavorites(a=>a.includes(q.id)?a.filter(x=>x!==q.id):[...a,q.id])}>{favorites.includes(q.id)?'★':'☆'}</button></div><h2>{q.title}</h2><small>{q.questions.length} questions{q.status&&' ? '+q.status}</small><div className="controls"><button className="blue" disabled={!canPractice(q)} onClick={()=>start(q)}>Practice</button>{canHost(q,currentUserId)&&<button disabled={busy} onClick={()=>host(q)}>Host</button>}<button onClick={()=>setPreview(q)}>Preview</button>{mayEdit(q)&&<button disabled={busy} onClick={()=>openEditor(q)}>Edit</button>}{(q.id==='starter'||q.editable||(!currentUserId&&canPractice(q)))&&<button onClick={()=>duplicateQuiz(q)}>Duplicate</button>}{ownQuiz(q)&&<button disabled={busy} onClick={()=>deleteQuiz(q)}>Delete</button>}</div></article>)}</div>}{filter!=='drafts'&&!libraryLoading&&!availableQuizzes.some(matchesLibrary)&&<article className="card">No matching quizzes.</article>}{preview&&<article className="card stack"><div className="controls"><h2>{preview.title} — preview</h2><button onClick={()=>setPreview(null)}>Close</button></div>{preview.questions.map((q,i)=><div className="hub-review" key={i}><b>{i+1}. {q[0]}</b><p>{q[1].join(' · ')}</p>{q[2]>=0&&<small>Correct: {q[1][q[2]]}</small>}</div>)}</article>}</section>}
{screen==='profile'&&<div className="grid two"><article className="card stack"><Avatar chosen={chosen}/><h2>{user.name}</h2><button onClick={()=>go('characters')}>Customize character</button><form className="stack" onSubmit={saveDisplayName}><label>Display name<input name="displayName" required maxLength={30} defaultValue={user.name}/></label><button disabled={busy}>Save display name</button></form></article><article className="card stack"><h2>Quiz history</h2>{history.length?history.map((r,i)=><div className="activity" key={i}><b>{r.title}</b><p>{r.score}/{r.total} · {r.mode}</p><small>{new Date(r.date).toLocaleDateString()}</small></div>):<p>No completed quizzes yet.</p>}</article></div>}
{screen==='settings'&&<article className="card stack narrow"><h2>Appearance</h2>{themeSelect}<p>Arcade Club / Arcade After Dark</p><small>Appearance, favorites, and practice history are stored on this device.</small></article>}
{screen==='help'&&<article className="card stack"><h2>How to play</h2><p>Solo: choose a quiz, answer before the timer ends, and review your score.</p><p>Multiplayer: sign in and enter the six-digit code from your host, or host one of your reviewed or published quizzes.</p><p>Character Studio: select layers and save your character on this device.</p></article>}
{['library','solo','saved'].includes(screen)&&libraryLoading&&<p role="status">Loading shared quizzes?</p>}
{['library','solo','saved'].includes(screen)&&libraryError&&<div className="card stack"><p role="alert">{libraryError}</p><button onClick={()=>setLibraryRevision(value=>value+1)}>Retry loading quizzes</button></div>}
{notice&&<p className="notice" role="status">{notice}</p>}</main></div>}
