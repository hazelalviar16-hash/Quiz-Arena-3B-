/* Runs a disposable four-process cluster; never touches your actual game data. */
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto'),{spawn}=require('node:child_process'),net=require('node:net');
const root=path.resolve(__dirname,'../edge-server'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'qa-live-test-')),secret=crypto.randomBytes(32).toString('hex');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function freePort(){return new Promise((resolve,reject)=>{const s=net.createServer();s.once('error',reject);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>resolve(p))})})}
async function req(url,body){const r=await fetch(url,{method:body===undefined?'GET':'POST',headers:{'content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(10000)});const data=await r.json();return {status:r.status,data}}
async function ok(url,body){const {status,data}=await req(url,body);assert.equal(status,200,JSON.stringify(data));return data}
async function until(fn,timeout=15000){const end=Date.now()+timeout;let last;while(Date.now()<end){try{const x=await fn();if(x)return x}catch(e){last=e}await wait(120)}throw Error('Timed out: '+(last?.message||''))}
const player=()=>crypto.randomBytes(32).toString('hex');
test('distributed room, all question types, affinity, timing, cache, recovery and sync', {timeout:90000},async t=>{
 const ports=[];while(ports.length<4){const p=await freePort();if(!ports.includes(p))ports.push(p)}const base=`http://127.0.0.1:${ports[0]}`,nodes=['A','B','C'].map((id,i)=>({id,url:`http://127.0.0.1:${ports[i+1]}`}));const processes=new Map();const env={...process.env,NODES:JSON.stringify(nodes),CENTRAL_URL:base,EDGE_SECRET:secret,LIVE_DATA_DIR:dir,BIND_HOST:'127.0.0.1'};
 function start(i){const c=spawn(process.execPath,['live-server.cjs',i?'edge':'central',i?nodes[i-1].id:'central'],{cwd:root,env:{...env,PORT:String(ports[i])},stdio:['ignore','ignore','pipe']});c.stderr.on('data',d=>{if(!String(d).includes('ExperimentalWarning')&&!String(d).includes('trace-warnings'))process.stderr.write(d)});processes.set(i,c);return c}
 async function stop(i){const c=processes.get(i);if(!c||c.exitCode!==null||c.signalCode!==null)return;await new Promise(r=>{c.once('exit',r);c.kill()});processes.delete(i)}
 t.after(async()=>{await Promise.all([...processes.keys()].map(stop));fs.rmSync(dir,{recursive:true,force:true})});for(let i=0;i<4;i++)start(i);await Promise.all([base,...nodes.map(n=>n.url)].map(url=>until(()=>ok(url+'/health'))));
 const question=(type,choices,answer,text)=>[text,choices,answer,{type,time:8,points:10}];
 const timedQuiz = {
   title: 'Automatic advance',
   questions: [
     ['First question', ['A', 'B'], 0, {time:10}],
     ['Final question', ['A', 'B'], 0, {time:20}],
   ],
 };
 const timingRoom = await ok(base + '/rooms', {quiz:timedQuiz, rules:{questionTime:5}});
 assert.equal(timingRoom.rules.questionTime, 5);
 const timingHost = {code:timingRoom.code, hostToken:timingRoom.hostToken};
 const timingPlayer = await ok(base + '/join', {code:timingRoom.code, player:player(), name:'Timer player', node:'A'});
 const playerState = () => ok(timingPlayer.url + '/player/state', {token:timingPlayer.token});
 const firstRound = await ok(base + '/host/advance', {...timingHost, stage:-1});
 assert.equal(firstRound.end - firstRound.start, 5000);
 await wait(firstRound.start - Date.now() + 100);
 assert.equal((await playerState()).question.seconds, 5);
 await ok(base + '/host/pause', timingHost);
 await wait(firstRound.end - Date.now() + 100);
 const held = await playerState();
 assert.equal(held.stage, 0);
 assert.equal(held.phase, 'paused');
 const resumedRound = await ok(base + '/host/pause', timingHost);
 await stop(0);
 await stop(2);
 await wait(resumedRound.end - Date.now() + 100);
 start(0);
 await until(() => ok(base + '/health'));
 assert.equal((await ok(base + '/host/state', timingHost)).phase, 'locked');
 start(2);
 const finalRound = await until(async () => {
   const state = await playerState();
   return state.stage === 1 && state.phase === 'question' && state;
 });
 assert.equal(finalRound.question.text, 'Final question');
 assert.equal(finalRound.question.seconds, 5);
 assert.equal(finalRound.end - finalRound.start, 5000);
 assert.equal((await ok(base + '/host/advance', {...timingHost, stage:0})).stage, 1);
 await wait(finalRound.end - Date.now() + 150);
 assert.equal((await playerState()).phase, 'locked');
 assert.equal((await ok(base + '/host/advance', {...timingHost, stage:1})).phase, 'results');
 console.log('PASS: automatic advance honors pause, recovers on restart, and leaves final completion to the host');

 const tests=[{q:question('mc',['A','B','C','D'],1,'Choose B'),a:1},{q:question('ms',['A','B','C','D'],[0,2],'Choose A and C'),a:[0,2]},{q:question('tf',['True','False'],0,'True statement'),a:0},{q:question('id',['Manila','City of Manila'],0,'Capital of the Philippines'),a:'  MANILA '},{q:question('seq',['First','Second','Third','Fourth'],0,'Arrange in order'),a:null}];
 const cover='data:image/png;base64,AA==', questionImage='data:image/webp;base64,AQ==',
   answerImage='data:image/jpeg;base64,Ag==', audio='data:audio/wav;base64,Aw==';
 tests[4].q[3]={...tests[4].q[3],image:questionImage,audio,options:{0:answerImage},hint:'Read from the start',difficulty:'hard'};
 const rooms=await Promise.all(tests.map(async (x,i)=>({...x,...await ok(base+'/rooms',{host:'Host',quiz:{title:'Test '+i,subject:i===4?'Sequencing':undefined,coverImage:i===4?cover:undefined,questions:[x.q]}})})));assert(rooms.every(r=>r.nodes.length===3));console.log('PASS: host quiz packages cached on all three nodes');
 const qr=await fetch(base+'/qr?room='+rooms[0].code+'&web='+encodeURIComponent('http://192.168.1.10:3001/'));assert.equal(qr.status,200);assert.match(await qr.text(),/<svg.*<path d="M/s);console.log('PASS: generated real QR SVG');
 for(let i=0;i<rooms.length;i++){const r=rooms[i];r.player=player();r.a1=await ok(base+'/join',{code:r.code,player:r.player,name:'Player '+i,node:nodes[i%3].id});r.a2=await ok(base+'/join',{code:r.code,player:r.player,name:'Other name',node:nodes[(i+1)%3].id});assert.equal(r.a1.node,r.a2.node);assert.equal(r.a1.token,r.a2.token);assert.equal((await req(nodes[(i+1)%3].url+'/player/state',{token:r.a1.token})).status,403)}console.log('PASS: original-node assignment remains locked; wrong node rejects token');
 const r0=rooms[0];const extra=await ok(base+'/join',{code:r0.code,player:player(),name:'Offline player',node:'A'});const latePlayer=await ok(base+'/join',{code:r0.code,player:player(),name:'Late player',node:'B'});
 assert.equal((await req(base+'/host/advance',{code:r0.code,hostToken:'invalid'})).status,403);
 const starts=await Promise.all(rooms.map(r=>ok(base+'/host/advance',{code:r.code,hostToken:r.hostToken})));await wait(Math.max(...starts.map(s=>s.start))-Date.now()+150);assert.equal((await req(base+'/join',{code:r0.code,player:player(),node:'A'})).status,409);
 for(const r of rooms){const v=await ok(r.a1.url+'/player/state',{token:r.a1.token});assert.equal(v.phase,'question');assert(!('correct' in v.question));if(r.q[3].type==='id')assert.equal(v.question.choices.length,0);if(r.q[3].type==='seq')r.a=r.q[1].map(x=>v.question.choices.indexOf(x));const s=await ok(r.a1.url+'/player/answer',{token:r.a1.token,stage:0,answer:r.a});assert(s.answered);assert(s.answer.correct);assert(s.score>7&&s.score<=10);assert.equal(typeof s.answer.receivedAt,'number');const d=await ok(r.a1.url+'/player/answer',{token:r.a1.token,stage:0,answer:r.a});assert.equal(d.score,s.score);r.score=s.score;const light=await ok(r.a1.url+'/player/state',{token:r.a1.token,knownStage:0});assert(light.questionUnchanged&&!light.question)}console.log('PASS: five answer types, timed correctness/speed points, server timestamps, no duplicate points, lightweight cache polling');
 let limited=false;for(let i=0;i<12;i++){const x=await req(r0.a1.url+'/player/answer',{token:r0.a1.token,stage:0,answer:1});if(x.status===429){limited=true;break}}assert(limited);console.log('PASS: answer rate limiting');
 await stop(0);const offline=await ok(extra.url+'/player/answer',{token:extra.token,stage:0,answer:1});assert(offline.answer.correct);await stop(1);start(1);await until(()=>ok(nodes[0].url+'/health'));const restored=await ok(extra.url+'/player/state',{token:extra.token});assert.equal(restored.score,offline.score);assert.equal(restored.node,'A');start(0);await until(()=>ok(base+'/health'));await until(async()=>{const v=await ok(base+'/leaderboard?room='+r0.code);return v.leaderboard.some(x=>x.name==='Offline player'&&x.score===offline.score)});console.log('PASS: cached gameplay without coordinator; same-node restart recovery and durable synchronization');
 await wait(Math.max(0,Math.max(...starts.map(s=>s.end))-Date.now()+100));const late=await req(latePlayer.url+'/player/answer',{token:latePlayer.token,stage:0,answer:1});assert.equal(late.status,409);for(const r of rooms){const end=await ok(base+'/host/advance',{code:r.code,hostToken:r.hostToken});assert.equal(end.phase,'results');const v=await ok(r.a1.url+'/player/state',{token:r.a1.token});assert.equal(v.phase,'results');assert.equal(v.score,r.score)}console.log('PASS: closed question rejects invalid/late answer and results preserved');
 const casual=rooms[4], casualHost={code:casual.code,hostToken:casual.hostToken}, casualPlayer={token:casual.a1.token};
 assert.equal((await req(base+'/host/handout',{...casualHost,hostToken:'wrong'})).status,403);
 assert.equal((await req(base+'/player/handout',{token:'wrong',includeQuiz:true})).status,403);
 assert.deepEqual(await ok(base+'/player/handout',{...casualPlayer,includeQuiz:true}),{id:null,quiz:null});
 const sharedCasual=await ok(base+'/host/handout',casualHost);
 assert.deepEqual(await ok(base+'/host/handout',casualHost),sharedCasual);
 assert.deepEqual(await ok(base+'/player/handout',casualPlayer),{id:sharedCasual.id,quiz:null});
 const {quiz:casualCopy}=await ok(base+'/player/handout',{...casualPlayer,includeQuiz:true});
 assert.equal(casualCopy.id,sharedCasual.id);
 assert.equal(casualCopy.practiceOnly,true);
 assert.equal(casualCopy.coverImage,cover);
 assert.equal(casualCopy.subject,'Sequencing');
 assert.deepEqual(casualCopy.questions[0],['Arrange in order',['First','Second','Third','Fourth'],0,
   {type:'seq',time:8,points:10,difficulty:'hard',hint:'Read from the start',image:questionImage,audio,options:[answerImage,null,null,null]}]);
 assert.equal((await req(base+'/rooms',{quiz:casualCopy})).status,403);
 assert.equal((await req(base+'/rooms',{quiz:{...casualCopy,id:'copied-id'}})).status,403);
 assert.equal((await req(base+'/rooms',{quiz:{...casualCopy,practiceOnly:false}})).status,403);
 const official=await ok(base+'/rooms',{quiz:{title:'Official',questions:[question('mc',['A','B','C','D'],0,'Pick A').map((value,index)=>index===3?{...value,image:questionImage}:value)]},rules:{mode:'official',multiplier:true,mystery:true,survival:true,leaderboard:true}});assert.equal(official.rules.multiplier,false);assert.equal(official.rules.leaderboard,false);const oa=await ok(base+'/join',{code:official.code,player:player(),name:'Official player',node:'B'});
 const officialHost={code:official.code,hostToken:official.hostToken}, officialPlayer={token:oa.token};
 assert.equal((await req(base+'/host/handout',officialHost)).status,409);
 assert.deepEqual(await ok(base+'/player/handout',{...officialPlayer,includeQuiz:true}),{id:null,quiz:null});
 const os=await ok(base+'/host/advance',{code:official.code,hostToken:official.hostToken});await wait(os.start-Date.now()+100);const paused=await ok(base+'/host/pause',{code:official.code,hostToken:official.hostToken});assert.equal(paused.phase,'paused');assert.equal((await req(oa.url+'/player/answer',{token:oa.token,stage:0,answer:0})).status,409);await wait(250);const resumed=await ok(base+'/host/pause',{code:official.code,hostToken:official.hostToken});assert.equal(resumed.phase,'question');assert(resumed.end>os.end);
 const ov=await ok(oa.url+'/player/answer',{token:oa.token,stage:0,answer:0});assert.equal(ov.score,null);assert.equal(ov.answer.correct,undefined);assert.equal(ov.streak,null);assert.deepEqual((await ok(base+'/leaderboard?room='+official.code)).leaderboard,[]);assert.deepEqual(await ok(oa.url+'/local-leaderboard?room='+official.code),[]);await until(async()=>{const h=await ok(base+'/host/state',{code:official.code,hostToken:official.hostToken});return h.submissions[0].score===10});assert.equal((await ok(base+'/player/grade',{token:oa.token})).score,null);
 await wait(Math.max(0,resumed.end-Date.now()+100));await ok(base+'/host/advance',{code:official.code,hostToken:official.hostToken});await ok(base+'/player/challenge',{token:oa.token,stage:0,reason:'Review answer'});assert.equal((await req(base+'/host/release',officialHost)).status,409);
 const sharedOfficial=await ok(base+'/host/handout',officialHost);
 const {quiz:officialCopy}=await ok(base+'/player/handout',{...officialPlayer,includeQuiz:true});
 assert.equal(officialCopy.id,sharedOfficial.id);
 assert.equal(officialCopy.questions[0][3].image,questionImage);
 assert.equal((await ok(base+'/player/grade',officialPlayer)).score,null);
 const hv=await ok(base+'/host/state',{code:official.code,hostToken:official.hostToken});await ok(base+'/host/challenge',{code:official.code,hostToken:official.hostToken,challenge:hv.challenges[0].id,decision:'accepted',note:'Reviewed'});await ok(base+'/host/grade',{code:official.code,hostToken:official.hostToken,player:oa.player,stage:0,points:8});await until(async()=>{const x=await req(base+'/host/release',{code:official.code,hostToken:official.hostToken});return x.status===200});const g=await ok(base+'/player/grade',{token:oa.token});assert.equal(g.score,8);assert.equal(g.practice,undefined);assert.equal((await ok(base+'/player/handout',officialPlayer)).id,sharedOfficial.id);assert.equal((await req(base+'/host/grade',{code:official.code,hostToken:official.hostToken,player:oa.player,stage:0,points:9})).status,409);console.log('PASS: official scoring, pause/resume, privacy, challenges, score release, and media handouts for both quiz modes');

});
