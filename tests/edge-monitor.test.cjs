/* Runs a disposable four-process cluster; never touches your actual game data. */
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto'),{spawn}=require('node:child_process'),net=require('node:net');
const root=path.resolve(__dirname,'../edge-server'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'qa-live-test-')),secret=crypto.randomBytes(32).toString('hex');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function freePort(){return new Promise((resolve,reject)=>{const s=net.createServer();s.once('error',reject);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>resolve(p))})})}
async function req(url,body){const r=await fetch(url,{method:body===undefined?'GET':'POST',headers:{'content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(10000)});const data=await r.json();return {status:r.status,data}}
async function ok(url,body){const {status,data}=await req(url,body);assert.equal(status,200,JSON.stringify(data));return data}
async function until(fn,timeout=15000){const end=Date.now()+timeout;let last;while(Date.now()<end){try{const x=await fn();if(x)return x}catch(e){last=e}await wait(120)}throw Error('Timed out: '+(last?.message||''))}
const player=()=>crypto.randomBytes(32).toString('hex');
test('monitoring, privacy, scoring and node outage', {timeout:90000},async t=>{
 const ports=[];while(ports.length<4){const p=await freePort();if(!ports.includes(p))ports.push(p)}const base=`http://127.0.0.1:${ports[0]}`,nodes=['A','B','C'].map((id,i)=>({id,url:`http://127.0.0.1:${ports[i+1]}`}));const processes=new Map();const env={...process.env,NODES:JSON.stringify(nodes),CENTRAL_URL:base,EDGE_SECRET:secret,LIVE_DATA_DIR:dir,BIND_HOST:'127.0.0.1'};
 function start(i){const c=spawn(process.execPath,['live-server.cjs',i?'edge':'central',i?nodes[i-1].id:'central'],{cwd:root,env:{...env,PORT:String(ports[i])},stdio:['ignore','ignore','pipe']});c.stderr.on('data',d=>{if(!String(d).includes('ExperimentalWarning')&&!String(d).includes('trace-warnings'))process.stderr.write(d)});processes.set(i,c);return c}
 async function stop(i){const c=processes.get(i);if(!c||c.exitCode!==null||c.signalCode!==null)return;await new Promise(r=>{c.once('exit',r);c.kill()});processes.delete(i)}
 t.after(async()=>{await Promise.all([...processes.keys()].map(stop));fs.rmSync(dir,{recursive:true,force:true})});for(let i=0;i<4;i++)start(i);await Promise.all([base,...nodes.map(n=>n.url)].map(url=>until(()=>ok(url+'/health'))));
 const q=['Private question',['Private answer','Other'],0,{type:'mc',time:5,points:10}];
 const r=await ok(base+'/rooms',{quiz:{title:'Private title',questions:[q]},rules:{mode:'official'}});
 const a=await ok(base+'/join',{code:r.code,player:player(),name:'Private player',node:'A'});
 const h=await fetch(base+'/');assert.equal(h.status,200);assert.match(await h.text(),/Edge Operations/);
 for(const n of nodes){const page=await fetch(n.url+'/');assert.equal(page.status,200);assert.match(await page.text(),/Edge Operations/)}
 let network=await ok(base+'/monitor/network');assert.equal(network.peers.filter(p=>p.online).length,3);assert.equal(network.self.assigned,1);assert.equal(network.peers[0].data.cached,1);
 const st=await ok(base+'/host/advance',{code:r.code,hostToken:r.hostToken});await wait(st.start-Date.now()+100);
 await ok(a.url+'/player/answer',{token:a.token,stage:0,answer:0});
 await until(async()=>{const d=await ok(base+'/monitor/network');return d.self.answers===1&&d.peers[0].data.pending===0&&d.peers[0].data.answers===1});
 network=await ok(base+'/monitor/network');const raw=JSON.stringify(network);for(const privateValue of ['Private question','Private answer','Private title',a.token,r.hostToken,a.player])assert(!raw.includes(privateValue));assert.equal(network.self.players[0].name,'Private player');assert.equal(network.peers[0].data.players.length,0);const own=await ok(nodes[0].url+'/monitor/network');assert.equal(own.self.players[0].name,'Private player');assert.equal(own.self.players[0].node,'A');assert.equal((await ok(nodes[1].url+'/monitor/network')).self.players.length,0);assert(network.peers[0].data.events.some(e=>e.kind==='Answer processed locally'));
 const blocked=await new Promise((resolve,reject)=>require('node:http').get(base+'/monitor/data',{headers:{host:'untrusted.example'}},r=>{r.resume();resolve(r.statusCode)}).on('error',reject));assert.equal(blocked,403);
 await stop(3);network=await ok(base+'/monitor/network');assert.equal(network.peers.find(p=>p.id==='C').online,false);assert.equal(network.peers.filter(p=>p.online).length,2);
 console.log('PASS: four HTML pages, actual room/assignment/cache/answer/sync counts, private fields excluded, host restriction, offline node detection');
});
