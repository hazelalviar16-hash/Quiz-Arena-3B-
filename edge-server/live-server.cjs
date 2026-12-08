/* Local trusted-LAN prototype. No Supabase or external API. */
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {DatabaseSync}=require('node:sqlite');
const QR=require('./vendor/QRCode'); const QRECL=require('./vendor/QRCode/QRErrorCorrectLevel');
const role=process.argv[2]||'central', id=process.argv[3]||'central';
const port=Number(process.env.PORT||(role==='central'?4100:4001+'ABC'.indexOf(id)));
const central=process.env.CENTRAL_URL||'http://127.0.0.1:4100';
const nodes=JSON.parse(process.env.NODES||JSON.stringify(['A','B','C'].map((id,i)=>({id,url:`http://127.0.0.1:${4001+i}`}))));
const secret=process.env.EDGE_SECRET;if(!secret||secret.length<24)throw Error('Set a shared EDGE_SECRET (24+ characters), or run start-live.cjs');
const dir=process.env.LIVE_DATA_DIR||path.join(__dirname,'live-data');fs.mkdirSync(dir,{recursive:true});
const db=new DatabaseSync(path.join(dir,`${role==='central'?'coordinator':id}.sqlite`));
db.exec('PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY,v TEXT NOT NULL)');
const roomCache=new Map();
const get=k=>{if(k.startsWith('room:')&&roomCache.has(k))return roomCache.get(k);const r=db.prepare('SELECT v FROM kv WHERE k=?').get(k);const v=r?JSON.parse(r.v):null;if(v&&k.startsWith('room:'))roomCache.set(k,v);return v};
const put=(k,v)=>{db.prepare('INSERT OR REPLACE INTO kv VALUES (?,?)').run(k,JSON.stringify(v));if(k.startsWith('room:'))roomCache.set(k,v)};
const list=prefix=>db.prepare('SELECT v FROM kv WHERE k LIKE ?').all(prefix+'%').map(r=>JSON.parse(r.v));
const token=()=>crypto.randomBytes(32).toString('hex');
const sign=p=>{const b=Buffer.from(JSON.stringify(p)).toString('base64url');return b+'.'+crypto.createHmac('sha256',secret).update(b).digest('base64url')};
function verify(t){if(typeof t!=='string'||t.length>2048)throw Error('Invalid player token');const [b,s]=t.split('.');if(!b||!s)throw Error('Invalid player token');const p=JSON.parse(Buffer.from(b,'base64url'));const expected=sign(p);if(expected.length!==t.length||!crypto.timingSafeEqual(Buffer.from(expected),Buffer.from(t)))throw Error('Invalid player token');return p}
const fail=(message,status=400)=>{const e=Error(message);e.status=status;throw e};
function room(code){if(!/^\d{6}$/.test(String(code)))fail('Invalid room code');const r=get('room:'+code);if(!r)fail('Room not found',404);return r}
const clean=s=>String(s??'').trim().slice(0,500);
const norm=s=>clean(s).toLowerCase().replace(/\s+/g,' ');
function media(s){if(!s)return null;if(typeof s!=='string'||s.length>7_100_000||!/^data:(image\/(png|jpeg|webp)|audio\/(mpeg|mp4|x-m4a|wav|x-wav|wave|ogg|webm));base64,[A-Za-z0-9+/=]+$/.test(s))fail('Invalid media');return s}
function quiz(raw, questionTime) {
  if(!raw||!clean(raw.title)||!Array.isArray(raw.questions)||raw.questions.length<1||raw.questions.length>50)fail('Provide 1–50 complete questions');
  const seconds = Number(questionTime ?? raw.questions[0]?.[3]?.time ?? 20);
  if (!Number.isInteger(seconds) || seconds < 5 || seconds > 300) fail('Timer must be 5–300 seconds');
  return {title:clean(raw.title).slice(0,120),coverImage:media(raw.coverImage),subject:clean(raw.subject).slice(0,100),questions:raw.questions.map(q=>{if(!Array.isArray(q)||!clean(q[0])||!Array.isArray(q[1])||q[1].length<1||q[1].length>8||q[1].some(x=>!clean(x)))fail('Incomplete question');const m=q[3]||{},type=m.type||'mc';if(!['mc','ms','tf','id','seq'].includes(type))fail('Unknown question type');const choices=q[1].map(clean);if(new Set(choices.map(norm)).size!==choices.length)fail('Duplicate choices');let correct=q[2];let options=choices.map((_,i)=>media(m.options?.[i]));if(type==='ms'){if(!Array.isArray(correct)||correct.length<2||correct.length>=choices.length||new Set(correct).size!==correct.length||correct.some(i=>!Number.isInteger(i)||i<0||i>=choices.length))fail('Invalid multiple-select answer')}else if(type==='seq'){const order=choices.map((_,i)=>i);for(let i=order.length-1;i>0;i--){const j=crypto.randomInt(i+1);[order[i],order[j]]=[order[j],order[i]]}correct=choices.map((_,i)=>order.indexOf(i));options=order.map(i=>options[i]);const shuffled=order.map(i=>choices[i]);choices.splice(0,choices.length,...shuffled)}else if(type!=='id'&&(!Number.isInteger(correct)||correct<0||correct>=choices.length))fail('Invalid correct answer');if(type==='tf'&&choices.length!==2)fail('True/false needs two choices');const points=Number(m.points??1);if(!Number.isInteger(points)||points<0||points>10000)fail('Points must be 0–10000');return {text:clean(q[0]),type,choices,correct,seconds,points,image:media(m.image),audio:media(m.audio),options,
  difficulty:['easy','medium','hard'].includes(m.difficulty)?m.difficulty:undefined,
  explanation:typeof m.explanation==='string'?m.explanation.slice(0,3000):undefined,
  hint:typeof m.hint==='string'?m.hint.slice(0,500):undefined,
  keywords:typeof m.keywords==='string'?m.keywords.slice(0,500):undefined}})}}
const rules=r=>r.rules||{mode:'casual',leaderboard:true,multiplier:false,survival:false,mystery:false,allowPracticeCopy:true};
const max=r=>r.quiz.questions.reduce((s,q)=>s+q.points,0);
const cap=r=>max(r)*(rules(r).multiplier&&rules(r).mystery?4:rules(r).multiplier||rules(r).mystery?2:1)+(rules(r).mystery?250:0);
const phase=r=>r.paused?'paused':r.stage<0?'lobby':r.stage>=r.quiz.questions.length?'results':Date.now()<r.start?'starting':Date.now()>=r.end?'locked':'question';
function publicRoom(r){return {code:r.code,title:r.quiz.title,rules:rules(r),quizKey:r.quizKey||null,paused:!!r.paused,pauseAt:r.pauseAt||null,sharedResults:!!r.sharedResults,maximum:cap(r),stage:r.stage,total:r.quiz.questions.length,start:r.start,end:r.end,phase:phase(r),nodes:r.nodes,webUrl:process.env.WEB_URL||null,serverNow:Date.now()}}
function playerView(r,p,knownStage){const q=r.quiz.questions[r.stage],ph=phase(r),a=p.answers[String(r.stage)],reveal=rules(r).mode!=='official'&&q&&(!!a||ph==='locked');return {...publicRoom(r),node:id,score:rules(r).mode==='official'?null:p.score,correctCount:rules(r).mode==='official'?null:Object.values(p.answers).filter(a=>a.correct).length,lives:rules(r).mode==='official'?null:p.lives??3,streak:rules(r).mode==='official'?null:p.streak??0,card:p.card||null,mysteryPending:!!p.mysteryPending,freezeMs:p.freezeStage===r.stage?(p.freezeMs||0):0,cardNotice:p.cardNotice||null,eliminated:rules(r).survival&&p.lives===0,answered:!!a,answer:a?(rules(r).mode==='official'?{submitted:true,choice:a.submitted}:a):null,solution:reveal?(q.type==='id'?q.choices[0]:q.correct):null,question:q&&ph!=='starting'&&knownStage!==r.stage?{text:q.text,type:q.type,choices:q.type==='id'?[]:q.choices,options:q.type==='id'?[]:q.options,points:q.points,seconds:q.seconds,image:q.image,audio:q.audio}:null,questionUnchanged:!!q&&ph!=='starting'&&knownStage===r.stage}}
function correct(q,a){if(q.type==='id')return typeof a==='string'&&q.choices.some(x=>norm(x)===norm(a));if(q.type==='ms')return Array.isArray(a)&&a.length===q.correct.length&&new Set(a).size===a.length&&q.correct.every(x=>a.includes(x));if(q.type==='seq')return Array.isArray(a)&&a.length===q.correct.length&&q.correct.every((x,i)=>x===a[i]);return Number.isInteger(a)&&a===q.correct}
function answerValid(q,a){if(q.type==='id')return typeof a==='string'&&a.trim().length>0&&a.length<=500;if(['seq','ms'].includes(q.type))return Array.isArray(a)&&a.length>0&&a.length<=q.choices.length&&new Set(a).size===a.length&&a.every(i=>Number.isInteger(i)&&i>=0&&i<q.choices.length)&&(q.type!=='seq'||a.length===q.choices.length);return Number.isInteger(a)&&a>=0&&a<q.choices.length}
const rate=new Map();function limit(key,cap,window){const now=Date.now(),x=rate.get(key);if(!x||now-x.t>=window){rate.set(key,{t:now,n:1});return}if(++x.n>cap)fail('Too many requests. Retry shortly.',429)}setInterval(()=>{for(const [k,v] of rate)if(Date.now()-v.t>60000)rate.delete(k)},60000).unref();
async function call(url,route,body,internal=false){const r=await fetch(url+route,{method:body===undefined?'GET':'POST',headers:{'content-type':'application/json',...(internal?{'x-edge-secret':secret}:{})},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(7000)});const data=await r.json();if(!r.ok)throw Error(data.error||'Node request failed');return data}
function internal(req){if(req.headers['x-edge-secret']!==secret)fail('Forbidden',403)}
const send=(res,status,b)=>{res.writeHead(status,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify(b))};
const busy=new Set();async function exclusive(key,fn){if(busy.has(key))fail('Operation in progress; retry shortly',409);busy.add(key);try{return await fn()}finally{busy.delete(key)}}
async function distribute(r,route,body){const targets=nodes.filter(n=>r.nodes.includes(n.id));return Promise.allSettled(targets.map(n=>call(n.url,route,body,true)))}

const advanceTimers = new Map();
const canAutoAdvance = r => r.stage >= 0 && r.stage + 1 < r.quiz.questions.length && !r.paused && !r.pendingPause;

function scheduleAdvance(r, retryDelay = 0) {
  const {code, stage, end} = r;
  clearTimeout(advanceTimers.get(code));
  advanceTimers.delete(code);
  if (!canAutoAdvance(r)) return;

  const key = 'room:' + code;
  const timer = setTimeout(async () => {
    if (advanceTimers.get(code) !== timer) return;
    advanceTimers.delete(code);
    const current = get(key);
    if (!current || current.stage !== stage || !canAutoAdvance(current)) return;
    try {
      await exclusive(key, () => advanceRoom(current));
    } catch {
      if (current.stage === stage) scheduleAdvance(current, 1000);
    }
  }, Math.max(retryDelay, end - Date.now()));
  advanceTimers.set(code, timer.unref());
}

async function advanceRoom(r) {
  if (r.stage >= r.quiz.questions.length) return;
  if (r.paused || r.pendingPause) fail('Resume the quiz before advancing', 409);
  if (r.stage >= 0 && Date.now() < r.end) fail('Wait until the question timer ends', 409);

  const key = 'room:' + r.code;
  if (!r.pendingStage) {
    const targets = nodes.filter(n => r.nodes.includes(n.id));
    const ready = await Promise.allSettled(targets.map(n => call(n.url, '/health?room=' + r.code)));
    if (ready.some(x => x.status === 'rejected' || !x.value.ready)) {
      fail('An edge node is unreachable. Reconnect it before advancing.', 503);
    }
    const stage = r.stage + 1;
    const question = r.quiz.questions[stage];
    const start = question ? Date.now() + 2500 : null;
    const end = question ? start + question.seconds * 1000 : null;
    r.pendingStage = {code:r.code, stage, start, end};
    put(key, r);
  }
  const command = r.pendingStage;
  const result = await distribute(r, '/internal/stage', command);
  if (result.some(x => x.status === 'rejected')) {
    fail('An assigned node is unreachable. Retry this same transition after it reconnects.', 503);
  }
  Object.assign(r, command, {paused:false, pausedTotal:0, pauseAt:null});
  delete r.pendingStage;
  put(key, r);
  scheduleAdvance(r);
}

if (role === 'central') {
  for (const r of list('room:')) scheduleAdvance(r);
}
let syncing=false;async function sync(){if(role!=='edge'||syncing)return;syncing=true;try{const pending=list('player:').filter(p=>p.pending);for(let i=0;i<pending.length;i+=10){const results=await Promise.allSettled(pending.slice(i,i+10).map(async p=>{const version=p.version;await call(central,'/internal/sync',{code:p.code,player:p.player,node:id,name:p.name,score:p.score,answers:p.answers,version},true);const current=get('player:'+p.code+':'+p.player);if(current&&current.version===version){current.pending=false;put('player:'+p.code+':'+p.player,current);monitor.event('Player record synchronized')}}));if(results.every(r=>r.status==='rejected'))break}}finally{syncing=false}}if(role==='edge')setInterval(sync,1500).unref();
function gradedScore(r,p){const overrides=get('grade:'+r.code+':'+p.player)||{};return Math.round(r.quiz.questions.reduce((sum,q,i)=>sum+(overrides[i]??p.answers?.[i]?.points??0),0)*100)/100}
function handoutId(r) {
  return r.handoutId || (r.released && r.practice ? 'official-' + r.code : null);
}
function practiceQuiz(r, id) {
  return {
    id,
    title: r.quiz.title,
    subject: r.quiz.subject,
    coverImage: r.quiz.coverImage,
    practiceOnly: true,
    questions: r.quiz.questions.map(q => {
      const order = q.type === 'seq' ? q.correct : q.choices.map((_, index) => index);
      return [q.text, order.map(index => q.choices[index]), q.type === 'seq' ? 0 : q.correct, {
        type: q.type, time: q.seconds, points: q.points, difficulty: q.difficulty,
        explanation: q.explanation, hint: q.hint, keywords: q.keywords,
        image: q.image, audio: q.audio, options: order.map(index => q.options?.[index] || null),
      }];
    }),
  };
}
function playerSubmission(playerToken) {
  let assignment;
  try { assignment = verify(playerToken); }
  catch { fail('Player access required', 403); }
  const r = room(assignment.code);
  const p = get('summary:' + assignment.code + ':' + assignment.player);
  if (!p || p.node !== assignment.node) fail('Invalid assignment', 403);
  return {r, p};
}
function sanitizeAvatar(raw){
  if(!raw||typeof raw!=='object'||Array.isArray(raw))return null;
  const out={};
  for(const [k,v] of Object.entries(raw)){
    if(Object.keys(out).length>=12)break;
    if(typeof k==='string'&&typeof v==='string'&&k.length<=32&&v.length<=64)out[k]=v;
  }
  return Object.keys(out).length?out:null;
}
function rankings(code){return list('summary:'+code+':').map(p=>({player:p.player,name:p.name,node:p.node,avatar:p.avatar||null,score:rules(room(code)).mode==='official'?gradedScore(room(code),p):p.score,correctCount:Object.values(p.answers).filter(a=>a.correct).length,answered:Object.keys(p.answers||{}).length})).sort((a,b)=>b.score-a.score)}
const monitor=require('./monitor.cjs')({role,id,port,central,nodes,db,phase,rules,secret});
http.createServer(async(req,res)=>{res.setHeader('Access-Control-Allow-Origin','*');res.setHeader('Access-Control-Allow-Headers','content-type,x-edge-secret');res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS');if(req.method==='OPTIONS'){res.writeHead(204);return res.end()}try{const u=new URL(req.url,'http://localhost'),route=u.pathname;let b={};if(req.method==='POST'){let chunks=[],size=0;for await(const c of req){size+=c.length;if(size>32*1024*1024)fail('Quiz media exceeds 32 MB',413);chunks.push(c)}b=JSON.parse(Buffer.concat(chunks).toString()||'{}')}
if(await monitor.handle(req,res,route))return;
if(route==='/health'){const code=u.searchParams.get('room');return send(res,200,{role,node:id,ready:code?!!get('room:'+code):true,serverNow:Date.now()})}
if(role==='central'){
 if(route==='/rooms'&&req.method==='POST'){limit('create:'+req.socket.remoteAddress,10,60000);if(b.quiz?.practiceOnly===true||/^(official-\d{6}|handout-[a-f0-9]{64})$/.test(b.quiz?.id||''))fail('Practice copies cannot be hosted',403);const q=quiz(b.quiz,b.rules?.questionTime);const mode=b.rules?.mode==='official'?'official':'casual';const settings={mode,leaderboard:mode==='casual'&&b.rules?.leaderboard!==false,multiplier:mode==='casual'&&b.rules?.multiplier===true,survival:mode==='casual'&&b.rules?.survival===true,mystery:mode==='casual'&&b.rules?.mystery===true,allowPracticeCopy:b.rules?.allowPracticeCopy!==false,questionTime:q.questions[0].seconds};const quizKey=crypto.createHash('sha256').update(JSON.stringify({quiz:b.quiz,rules:settings})).digest('hex');const hostToken=token();let code;do{code=String(crypto.randomInt(100000,1000000))}while(get('room:'+code));const r={code,quiz:q,quizKey,rules:settings,hostToken,host:clean(b.host).slice(0,40)||'Host',stage:-1,start:null,end:null,nodes:nodes.map(n=>n.id)};const outcomes=await distribute(r,'/internal/cache',{code,quiz:q,quizKey,rules:settings});r.nodes=r.nodes.filter((_,i)=>outcomes[i].status==='fulfilled');if(!r.nodes.length)fail('No edge node accepted the quiz',503);put('room:'+code,r);return send(res,200,{...publicRoom(r),hostToken})}
 if(route==='/nodes'){const r=room(u.searchParams.get('room'));return send(res,200,{...publicRoom(r),nodes:nodes.filter(n=>r.nodes.includes(n.id))})}
 if(route==='/join'&&req.method==='POST'){const r=room(b.code);if(!/^[a-f0-9]{64}$/.test(b.player||''))fail('Invalid player key');const k='assignment:'+r.code+':'+b.player;return await exclusive(k,async()=>{let a=get(k);if(!a){if(r.stage!==-1||r.pendingStage)fail('Room is closed to new players',409);limit('join:'+req.socket.remoteAddress,120,60000);const n=nodes.find(n=>n.id===b.node&&r.nodes.includes(n.id));if(!n)fail('Node not eligible');const h=await call(n.url,'/health?room='+r.code);if(!h.ready||h.node!==n.id)fail('Node not ready');if(room(r.code).stage!==-1||room(r.code).pendingStage)fail('Room already started');a={code:r.code,player:b.player,node:n.id,name:clean(b.name).slice(0,40)||'Player',avatar:sanitizeAvatar(b.avatar)};put(k,a);monitor.event('Player assigned');put('summary:'+r.code+':'+b.player,{...a,score:0,answers:{},version:0})}const n=nodes.find(n=>n.id===a.node);return send(res,200,{...a,url:n.url,token:sign(a)})})}
 if(route==='/host/state'&&req.method==='POST'){const r=room(b.code);if(b.hostToken!==r.hostToken)fail('Host access required',403);return send(res,200,{...publicRoom(r),leaderboard:rankings(r.code),released:!!r.released,handoutId:handoutId(r),challenges:list('challenge:'+r.code+':'),submissions:list('summary:'+r.code+':').map(p=>({player:p.player,name:p.name,node:p.node,answers:p.answers,score:rules(r).mode==='official'?gradedScore(r,p):p.score,overrides:get('grade:'+r.code+':'+p.player)||{}})),questions:r.quiz.questions.map(q=>({text:q.text,choices:q.choices,correct:q.correct,type:q.type,points:q.points}))})}
 if(route==='/host/advance'&&req.method==='POST'){
   const r = room(b.code);
   if (b.hostToken !== r.hostToken) fail('Host access required', 403);
   if (b.stage !== undefined && b.stage !== r.stage) return send(res, 200, publicRoom(r));
   return await exclusive('room:' + r.code, async () => {
     await advanceRoom(r);
     return send(res, 200, publicRoom(r));
   });
 }
 if(route==='/host/pause'&&req.method==='POST'){return await exclusive('room:'+b.code,async()=>{const r=room(b.code);if(b.hostToken!==r.hostToken)fail('Host access required',403);if(r.pendingStage)fail('Complete pending question transition',409);if(!r.pendingPause){const now=Date.now();if(!r.paused&&phase(r)!=='question')fail('Only live questions can be paused',409);const resume=r.paused;const delta=resume?now-r.pauseAt:0;r.pendingPause={code:r.code,stage:r.stage,revision:(r.pauseRevision||0)+1,paused:!resume,pauseAt:resume?null:now,end:r.end+delta,pausedTotal:(r.pausedTotal||0)+delta};put('room:'+r.code,r);scheduleAdvance(r)}const cmd=r.pendingPause;const results=await distribute(r,'/internal/pause',cmd);if(results.some(x=>x.status==='rejected'))fail('Pause transition incomplete. Retry the same control after nodes reconnect.',503);Object.assign(r,{pauseRevision:cmd.revision,paused:cmd.paused,pauseAt:cmd.pauseAt,end:cmd.end,pausedTotal:cmd.pausedTotal});delete r.pendingPause;put('room:'+r.code,r);scheduleAdvance(r);return send(res,200,publicRoom(r))})}
 if(route==='/internal/sync'&&req.method==='POST'){internal(req);const r=room(b.code),a=get('assignment:'+r.code+':'+b.player);if(!a||a.node!==b.node||!Number.isFinite(b.score)||b.score<0||b.score>cap(r)||!Number.isInteger(b.version))fail('Invalid score sync');const k='summary:'+r.code+':'+b.player,old=get(k);if(!old||b.version>old.version){put(k,{...a,score:b.score,answers:b.answers||{},version:b.version});monitor.event('Result record received')}return send(res,200,{ok:true})}
 if(route==='/leaderboard'){const r=room(u.searchParams.get('room')),cfg=rules(r),visible=cfg.leaderboard||!!r.sharedResults;return send(res,200,{...publicRoom(r),leaderboard:visible?rankings(r.code):[],opponents:cfg.mode==='casual'&&cfg.mystery?list('summary:'+r.code+':').map(p=>({player:p.player,name:p.name,node:p.node,score:visible?p.score:null})):[]})}
 if(route==='/player/mystery'&&req.method==='POST'){const a=verify(b.token),r=room(a.code),cfg=rules(r);if(cfg.mode!=='casual'||!cfg.mystery)fail('Mystery cards are not enabled in this room',409);if(!['double','shield','steal','freeze'].includes(b.card))fail('Choose a valid mystery card');const srcNode=nodes.find(n=>n.id===a.node);if(!srcNode)fail('Assigned node not found',404);if((b.card==='steal'||b.card==='freeze')&&(!b.target||b.target===a.player))fail('Select another player to target');let targetNode=null,targetSummary=null;if(b.card==='steal'||b.card==='freeze'){targetSummary=get('summary:'+r.code+':'+b.target);if(!targetSummary)fail('Target player not found',404);targetNode=nodes.find(n=>n.id===targetSummary.node);if(!targetNode)fail('Target node unreachable',503)}const claimed=await call(srcNode.url,'/internal/mystery-claim',{code:r.code,player:a.player,card:b.card},true);if(b.card==='double'||b.card==='shield')return send(res,200,{ok:true,card:b.card,view:claimed.view});if(b.card==='steal'){const resEffect=await call(targetNode.url,'/internal/mystery-effect',{code:r.code,player:targetSummary.player,effect:'steal-target',attackerName:claimed.name},true);if(resEffect.blocked){const ack=await call(srcNode.url,'/internal/mystery-effect',{code:r.code,player:a.player,effect:'notice',notice:targetSummary.name+' blocked your Score Steal with Shield!'},true);return send(res,200,{ok:true,blocked:true,card:b.card,view:ack.view})}const ts='summary:'+r.code+':'+targetSummary.player,oldT=get(ts);if(oldT&&resEffect.version>oldT.version)put(ts,{...oldT,score:resEffect.score,version:resEffect.version});const ack=await call(srcNode.url,'/internal/mystery-effect',{code:r.code,player:a.player,effect:'steal-award',amount:resEffect.stolen,targetName:targetSummary.name},true);const as='summary:'+r.code+':'+a.player,oldA=get(as);if(oldA&&ack.version>oldA.version)put(as,{...oldA,score:ack.score,version:ack.version});return send(res,200,{ok:true,stolen:resEffect.stolen,card:b.card,view:ack.view})}const freezeStage=phase(r)==='question'&&!r.paused?r.stage:r.stage+1;const resFreeze=await call(targetNode.url,'/internal/mystery-effect',{code:r.code,player:targetSummary.player,effect:'freeze-target',freezeStage,attackerName:claimed.name},true);const ack=await call(srcNode.url,'/internal/mystery-effect',{code:r.code,player:a.player,effect:'notice',notice:resFreeze.blocked?targetSummary.name+' blocked your Time Freeze with Shield!':'Time Freeze (-5s) sent to '+targetSummary.name+'!'},true);return send(res,200,{ok:true,blocked:!!resFreeze.blocked,card:b.card,view:ack.view})}
 if(route==='/host/share-casual'&&req.method==='POST'){return await exclusive('room:'+b.code,async()=>{const r=room(b.code);if(b.hostToken!==r.hostToken)fail('Host access required',403);if(rules(r).mode!=='casual'||phase(r)!=='results')fail('Finish casual quiz first',409);r.sharedResults=true;put('room:'+b.code,r);await distribute(r,'/internal/share-casual',{code:r.code});return send(res,200,{ok:true,sharedResults:true,leaderboard:rankings(r.code)})})}
 if(route==='/player/challenge'&&req.method==='POST'){const a=verify(b.token),r=room(a.code),p=get('summary:'+a.code+':'+a.player);if(!p||p.node!==a.node||phase(r)!=='results'||r.released||r.sharedResults||busy.has('room:'+r.code))fail('Challenge window is closed',409);if(!Number.isInteger(b.stage)||!r.quiz.questions[b.stage]||!clean(b.reason))fail('Select a question and enter a reason');limit('challenge:'+a.player,10,60000);const k='challenge:'+r.code+':'+a.player+':'+b.stage;if(get(k))fail('Challenge already submitted for this question',409);put(k,{id:k,player:a.player,name:a.name,stage:b.stage,reason:clean(b.reason),status:'pending'});return send(res,200,{ok:true})}
 if(route==='/host/challenge'&&req.method==='POST'){const r=room(b.code);if(b.hostToken!==r.hostToken)fail('Host access required',403);if(r.released||r.sharedResults||busy.has('room:'+r.code))fail('Review closed',409);if(typeof b.challenge!=='string'||!b.challenge.startsWith('challenge:'+r.code+':'))fail('Invalid challenge');const c=get(b.challenge);if(!c||c.status!=='pending'||!['accepted','rejected'].includes(b.decision))fail('Invalid review');c.status=b.decision;c.note=clean(b.note);put(c.id,c);return send(res,200,{ok:true})}
 if(route==='/player/challenges'&&req.method==='POST'){const a=verify(b.token);room(a.code);return send(res,200,{challenges:list('challenge:'+a.code+':'+a.player+':')})}
 if(route==='/host/grade'&&req.method==='POST'){const r=room(b.code);if(b.hostToken!==r.hostToken)fail('Host access required',403);const isOfficial=rules(r).mode==='official';const acceptedChallenge=!isOfficial&&get('challenge:'+r.code+':'+b.player+':'+b.stage)?.status==='accepted';if(busy.has('room:'+r.code)||(!isOfficial&&!acceptedChallenge)||phase(r)!=='results'||r.released||r.sharedResults)fail('Grades can only be changed before release',409);const p=get('summary:'+r.code+':'+b.player),q=r.quiz.questions[b.stage];if(!p||!q||!Number.isFinite(b.points)||b.points<0||b.points>q.points)fail('Invalid grade');if(isOfficial){const k='grade:'+r.code+':'+p.player,overrides=get(k)||{};overrides[b.stage]=Math.round(b.points*100)/100;put(k,overrides)}else{const prevPts=p.answers?.[b.stage]?.points??0;const nextPts=Math.round(b.points*100)/100;p.score=Math.max(0,Math.round((p.score-prevPts+nextPts)*100)/100);if(p.answers?.[b.stage])p.answers[b.stage].points=nextPts;put('summary:'+r.code+':'+p.player,p)}return send(res,200,{ok:true})}
 if (route === '/host/handout' && req.method === 'POST') {
  const r = room(b.code);
  if (b.hostToken !== r.hostToken) fail('Host access required', 403);
  if (rules(r).allowPracticeCopy === false) fail('Practice copy sharing is disabled for this quiz', 403);
  if (phase(r) !== 'results') fail('Finish the quiz before sharing a practice copy', 409);
  if (!handoutId(r)) {
    r.handoutId = 'handout-' + token();
    put('room:' + b.code, r);
  }
  return send(res, 200, {id: handoutId(r)});
 }
 if (route === '/player/handout' && req.method === 'POST') {
  const {r} = playerSubmission(b.token);
  const id = phase(r) === 'results' ? handoutId(r) : null;
  return send(res, 200, {id, quiz: id && b.includeQuiz === true ? practiceQuiz(r, id) : null});
 }
 if(route==='/host/release'&&req.method==='POST'){return await exclusive('room:'+b.code,async()=>{const r=room(b.code);if(b.hostToken!==r.hostToken)fail('Host access required',403);if(r.released)fail('Scores already released',409);if(phase(r)!=='results'||rules(r).mode!=='official')fail('Finish official quiz first',409);if(list('challenge:'+r.code+':').some(c=>c.status==='pending'))fail('Resolve pending challenges first',409);const flushed=await distribute(r,'/internal/flush',{code:r.code});if(flushed.some(x=>x.status!=='fulfilled'||x.value.pending))fail('Wait for every edge node to synchronize before release',409);r.released=true;put('room:'+r.code,r);return send(res,200,{ok:true})})}
 if (route === '/player/grade' && req.method === 'POST') {
  const {r,p} = playerSubmission(b.token);
  return send(res, 200, {
    released: !!r.released, score: r.released ? gradedScore(r, p) : null,
    maximum: max(r), answered: r.released ? Object.keys(p.answers || {}).length : null,
  });
 }
 if(route==='/qr'){const code=u.searchParams.get('room');room(code);const link=new URL(u.searchParams.get('web'));if(!['http:','https:'].includes(link.protocol)||link.username||link.password)fail('Invalid web URL');link.search='';link.hash='';link.searchParams.set('room',code);const value=link.toString();if(value.length>220)fail('QR URL too long');const qr=new QR(-1,QRECL.M);qr.addData(value);qr.make();const n=qr.getModuleCount();let d='';for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(qr.isDark(y,x))d+=`M${x+4} ${y+4}h1v1h-1z`;res.writeHead(200,{'content-type':'image/svg+xml','cache-control':'no-store'});return res.end(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n+8} ${n+8}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="white"/><path d="${d}" fill="black"/></svg>`)}
}else{
 if(route==='/internal/cache'&&req.method==='POST'){internal(req);if(!get('room:'+b.code)){put('room:'+b.code,{code:b.code,quiz:b.quiz,quizKey:b.quizKey,rules:b.rules,stage:-1,start:null,end:null,nodes:[id]});monitor.event('Quiz cached locally')}return send(res,200,{ok:true})}
 if(route==='/internal/stage'&&req.method==='POST'){internal(req);const r=room(b.code);if(b.stage===r.stage)return send(res,200,{ok:true});if(b.stage!==r.stage+1)fail('Out-of-order transition',409);r.stage=b.stage;r.start=b.start;r.end=b.end;r.paused=false;r.pausedTotal=0;r.pauseAt=null;put('room:'+r.code,r);return send(res,200,{ok:true})}
 if(route==='/internal/pause'&&req.method==='POST'){internal(req);const r=room(b.code);if(b.stage!==r.stage)fail('Pause stage mismatch',409);if(b.revision<=(r.pauseRevision||0))return send(res,200,{ok:true});Object.assign(r,{pauseRevision:b.revision,paused:b.paused,pauseAt:b.pauseAt,end:b.end,pausedTotal:b.pausedTotal});put('room:'+r.code,r);return send(res,200,{ok:true})}
 if(route==='/internal/flush'&&req.method==='POST'){internal(req);await sync();return send(res,200,{pending:list('player:'+b.code+':').filter(p=>p.pending).length})}
 if(route==='/internal/share-casual'&&req.method==='POST'){internal(req);const r=room(b.code);r.sharedResults=true;put('room:'+r.code,r);return send(res,200,{ok:true})}
 if(route==='/internal/mystery-claim'&&req.method==='POST'){internal(req);const r=room(b.code),k='player:'+r.code+':'+b.player,p=get(k);if(!p||!p.mysteryPending)fail('No mystery card available to claim',409);p.mysteryPending=false;if(b.card==='double'||b.card==='shield'){p.card=b.card;p.cardNotice=b.card==='double'?'Double Strike armed for your next answer!':'Shield armed (protects life & blocks 1 attack)!'}put(k,p);return send(res,200,{ok:true,name:p.name,view:playerView(r,p,null)})}
 if(route==='/internal/mystery-effect'&&req.method==='POST'){internal(req);const r=room(b.code),k='player:'+r.code+':'+b.player,p=get(k);if(!p)fail('Player not found on node',404);if(b.effect==='steal-target'){if(p.card==='shield'){p.card=null;p.cardNotice='Shield blocked '+clean(b.attackerName)+'’s Score Steal!';put(k,p);return send(res,200,{blocked:true,stolen:0})}const stolen=Math.min(p.score||0,Math.min(25,Math.max(5,Math.round((p.score||0)*0.1))));p.score=Math.max(0,Math.round(((p.score||0)-stolen)*100)/100);p.cardNotice=clean(b.attackerName)+' stole '+stolen+' pts!';p.version++;p.pending=true;put(k,p);return send(res,200,{blocked:false,stolen,score:p.score,version:p.version})}if(b.effect==='steal-award'){p.score=Math.round(((p.score||0)+(b.amount||0))*100)/100;p.cardNotice='Score Steal took +'+(b.amount||0)+' pts from '+clean(b.targetName)+'!';p.version++;p.pending=true;put(k,p);return send(res,200,{ok:true,score:p.score,version:p.version,view:playerView(r,p,null)})}if(b.effect==='freeze-target'){if(p.card==='shield'){p.card=null;p.cardNotice='Shield blocked '+clean(b.attackerName)+'’s Time Freeze!';put(k,p);return send(res,200,{blocked:true})}const targetHasAnswered=!!p.answers?.[String(r.stage)];const applyStage=(phase(r)==='question'&&!r.paused&&!targetHasAnswered)?r.stage:r.stage+1;p.freezeStage=applyStage;p.freezeMs=5000;p.cardNotice=clean(b.attackerName)+' froze your timer (-5s)!';put(k,p);return send(res,200,{blocked:false,freezeStage:applyStage})}if(b.effect==='notice'){p.cardNotice=clean(b.notice);put(k,p);return send(res,200,{ok:true,view:playerView(r,p,null)})}fail('Unknown effect',400)}
 if(['/player/state','/player/answer'].includes(route)&&req.method==='POST'){const a=verify(b.token);if(a.node!==id)fail('This session is locked to another node',403);const r=room(a.code),k='player:'+r.code+':'+a.player;let p=get(k);if(!p){p={...a,score:0,answers:{},version:0,pending:false};put(k,p)}if(route==='/player/answer'){limit('answer:'+a.code+':'+a.player,8,1000);const received=Date.now(),q=r.quiz.questions[b.stage],effectiveEnd=r.end-(p.freezeStage===r.stage?(p.freezeMs||0):0);if(p.answers[String(b.stage)])return send(res,200,playerView(r,p,b.knownStage));if(r.paused||b.stage!==r.stage||!q||received<r.start||received>=effectiveEnd)fail('Question is not accepting answers',409);if(!answerValid(q,b.answer))fail('Invalid answer');if(rules(r).survival&&p.lives===0)fail('Survival run ended',409);const elapsed=Math.max(0,received-r.start-(r.pausedTotal||0)),ok=correct(q,b.answer),cfg=rules(r);let award=ok?(cfg.mode==='official'?q.points:Math.round(q.points*(0.7+0.3*(1-elapsed/(q.seconds*1000)))*100)/100):0;if(ok&&cfg.mode==='casual'){if(cfg.multiplier&&(p.streak||0)>=3)award*=2;if(p.card==='double')award*=2;award=Math.round(award*100)/100}if(cfg.survival&&!ok&&p.card!=='shield')p.lives=Math.max(0,(p.lives??3)-1);const shieldedWrong=!ok&&p.card==='shield';p.card=null;p.cardNotice=null;if(p.freezeStage===r.stage){p.freezeStage=null;p.freezeMs=0}p.streak=ok?(p.streak||0)+1:shieldedWrong?(p.streak||0):0;if(cfg.mode==='casual'&&cfg.mystery&&ok&&p.streak%3===0)p.mysteryPending=true;p.score=Math.round((p.score+award)*100)/100;p.answers[String(r.stage)]={points:award,correct:ok,receivedAt:received,responseMs:elapsed,submitted:b.answer};p.version++;p.pending=true;put(k,p);monitor.event('Answer processed locally')}return send(res,200,playerView(r,p,b.knownStage))}
 if(route==='/local-leaderboard'){const r=room(u.searchParams.get('room'));return send(res,200,((rules(r).leaderboard||r.sharedResults)?list('player:'+r.code+':'):[]).map(p=>({player:p.player,name:p.name,node:id,avatar:p.avatar||null,score:p.score})).sort((a,b)=>b.score-a.score))}
}
return send(res,404,{error:'Not found'})}catch(e){return send(res,e.status||400,{error:e.message})}}).listen(port,process.env.BIND_HOST||'0.0.0.0',()=>console.log(`${role} ${id} :${port}`));
