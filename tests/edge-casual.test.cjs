/* Runs a disposable four-process cluster; never touches your actual game data. */
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto'),{spawn}=require('node:child_process'),net=require('node:net');
const root=path.resolve(__dirname,'../edge-server'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'qa-live-test-')),secret=crypto.randomBytes(32).toString('hex');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function freePort(){return new Promise((resolve,reject)=>{const s=net.createServer();s.once('error',reject);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>resolve(p))})})}
async function req(url,body){const r=await fetch(url,{method:body===undefined?'GET':'POST',headers:{'content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(10000)});const data=await r.json();return {status:r.status,data}}
async function ok(url,body){const {status,data}=await req(url,body);assert.equal(status,200,JSON.stringify(data));return data}
async function until(fn,timeout=15000){const end=Date.now()+timeout;let last;while(Date.now()<end){try{const x=await fn();if(x)return x}catch(e){last=e}await wait(120)}throw Error('Timed out: '+(last?.message||''))}
const player=()=>crypto.randomBytes(32).toString('hex');
test('casual rules, leaderboard privacy and survival', {timeout:90000},async t=>{
 const ports=[];while(ports.length<4){const p=await freePort();if(!ports.includes(p))ports.push(p)}const base=`http://127.0.0.1:${ports[0]}`,nodes=['A','B','C'].map((id,i)=>({id,url:`http://127.0.0.1:${ports[i+1]}`}));const processes=new Map();const env={...process.env,NODES:JSON.stringify(nodes),CENTRAL_URL:base,EDGE_SECRET:secret,LIVE_DATA_DIR:dir,BIND_HOST:'127.0.0.1'};
 function start(i){const c=spawn(process.execPath,['live-server.cjs',i?'edge':'central',i?nodes[i-1].id:'central'],{cwd:root,env:{...env,PORT:String(ports[i])},stdio:['ignore','ignore','pipe']});c.stderr.on('data',d=>{if(!String(d).includes('ExperimentalWarning')&&!String(d).includes('trace-warnings'))process.stderr.write(d)});processes.set(i,c);return c}
 async function stop(i){const c=processes.get(i);if(!c||c.exitCode!==null||c.signalCode!==null)return;await new Promise(r=>{c.once('exit',r);c.kill()});processes.delete(i)}
 t.after(async()=>{await Promise.all([...processes.keys()].map(stop));fs.rmSync(dir,{recursive:true,force:true})});for(let i=0;i<4;i++)start(i);await Promise.all([base,...nodes.map(n=>n.url)].map(url=>until(()=>ok(url+'/health'))));
 const q=['Choose A',['A','B','C','D'],0,{type:'mc',time:5,points:10}];
 const [casual,survival]=await Promise.all([ok(base+'/rooms',{quiz:{title:'Casual',questions:[q,q,q,q]},rules:{mode:'casual',leaderboard:false,multiplier:true,mystery:true}}),ok(base+'/rooms',{quiz:{title:'Survival',questions:[q,q,q,q]},rules:{mode:'casual',survival:true}})]);
 const ca=await ok(base+'/join',{code:casual.code,player:player(),node:'A'}),sa=await ok(base+'/join',{code:survival.code,player:player(),node:'C'});
 for(let stage=0;stage<4;stage++){const starts=await Promise.all([casual,survival].map(r=>ok(base+'/host/advance',{code:r.code,hostToken:r.hostToken})));await wait(Math.max(...starts.map(s=>s.start))-Date.now()+100);
 const cv=await ok(ca.url+'/player/answer',{token:ca.token,stage,answer:0});assert.equal(cv.streak,stage+1);if(stage===2)assert.equal(cv.card,'double');if(stage===3)assert(cv.answer.points>14&&cv.answer.points<=20);assert.deepEqual((await ok(base+'/leaderboard?room='+casual.code)).leaderboard,[]);if(stage<3){const sv=await ok(sa.url+'/player/answer',{token:sa.token,stage,answer:1});assert.equal(sv.lives,2-stage);if(stage===2)assert(sv.eliminated)}else{assert.equal((await req(sa.url+'/player/answer',{token:sa.token,stage,answer:0})).status,409)}await wait(Math.max(0,Math.max(...starts.map(s=>s.end))-Date.now()+100))}
 console.log('PASS: multiplier, mystery double card, leaderboard hidden, three-life survival elimination');

});
