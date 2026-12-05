const http=require('node:http'), fs=require('node:fs'), path=require('node:path'), crypto=require('node:crypto');
const {DatabaseSync}=require('node:sqlite');
const role=process.argv[2]||'central', id=process.argv[3]||'A';
const port=Number(process.env.PORT||(role==='central'?4100:4001 + 'ABC'.indexOf(id)));
const central=process.env.CENTRAL_URL||'http://localhost:4100';
const nodes=JSON.parse(process.env.NODES||JSON.stringify(['A','B','C'].map((id,i)=>({id,url:`http://localhost:${4001+i}`}))));
const key=process.env.EDGE_SECRET||'local-demo-only-change-before-lan';
const folder=process.env.DATA_DIR||path.join(__dirname,'data');fs.mkdirSync(folder,{recursive:true});
const db=new DatabaseSync(path.join(folder,role==='central'?'central.sqlite':`node-${id}.sqlite`));
db.exec('PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS assignments (player TEXT PRIMARY KEY,node TEXT,token TEXT); CREATE TABLE IF NOT EXISTS attempts (player TEXT PRIMARY KEY,state TEXT); CREATE TABLE IF NOT EXISTS results (player TEXT PRIMARY KEY,node TEXT,score INTEGER,maximum INTEGER);');
const quiz=JSON.parse(fs.readFileSync(path.join(__dirname,'quiz.json'))), maximum=quiz.questions.reduce((s,q)=>s+q.points,0);
const sign=p=>{const b=Buffer.from(JSON.stringify(p)).toString('base64url');return b+'.'+crypto.createHmac('sha256',key).update(b).digest('base64url')};
function verify(t){const [b,s]=String(t||'').split('.');if(!b||!s||sign(JSON.parse(Buffer.from(b,'base64url')))!==t)throw Error('Invalid token');return JSON.parse(Buffer.from(b,'base64url'))}
function save(p,s){db.prepare('INSERT OR REPLACE INTO attempts VALUES (?,?)').run(p,JSON.stringify(s))}
function state(p){let r=db.prepare('SELECT state FROM attempts WHERE player=?').get(p);return r?JSON.parse(r.state):null}
function next(s){s.index++;s.deadline=s.index<quiz.questions.length?Date.now()+quiz.questions[s.index].seconds*1000:null;s.done=s.index>=quiz.questions.length;if(s.done)s.pending=true;}
function expire(s){if(!s.done&&Date.now()>=s.deadline){s.answers.push({index:s.index,points:0,timeout:true});next(s);return true}return false}
function view(s){const q=quiz.questions[s.index];return {node:id,index:s.index,score:s.score,maximum,done:s.done,pending:s.pending,deadline:s.deadline,question:q&&!s.done?{text:q.text,choices:q.choices,points:q.points}:null,answers:s.answers}}
async function sync(){if(role!=='edge'||sync.busy)return;sync.busy=true;try{for(const r of db.prepare('SELECT * FROM attempts').all()){let s=JSON.parse(r.state);if(s.done&&s.pending){try{const x=await fetch(central+'/result',{method:'POST',headers:{'content-type':'application/json','x-edge-secret':key},body:JSON.stringify({player:r.player,node:id,score:s.score,maximum}),signal:AbortSignal.timeout(1500)});if(x.ok){s.pending=false;save(r.player,s)}}catch{}}}}finally{sync.busy=false}}
if(role==='edge')setInterval(sync,2000).unref();
function send(res,status,data){res.writeHead(status,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify(data))}
http.createServer(async(req,res)=>{res.setHeader('Access-Control-Allow-Origin','*');res.setHeader('Access-Control-Allow-Headers','content-type,x-edge-secret');res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS');if(req.method==='OPTIONS'){res.writeHead(204);return res.end()}
try{const u=new URL(req.url,'http://localhost');const route=u.pathname;let b={};if(req.method==='POST'){let raw='';for await(const c of req){raw+=c;if(raw.length>16000)throw Error('Request too large')}b=JSON.parse(raw||'{}')}
if(route==='/'&&role==='central'){res.writeHead(200,{'content-type':'text/html'});return res.end(fs.readFileSync(path.join(__dirname,'index.html')))}
if(route==='/health'){if(role==='edge'&&process.env.DELAY_MS)await new Promise(r=>setTimeout(r,Number(process.env.DELAY_MS)));return send(res,200,{node:id,room:quiz.room,version:quiz.version})}
if(role==='central'){
if(route==='/nodes')return send(res,200,{room:quiz.room,version:quiz.version,nodes});
if(route==='/join'&&req.method==='POST'){if(b.room!==quiz.room||!/^[-a-zA-Z0-9]{32,100}$/.test(b.player))throw Error('Invalid room or player key');let r=db.prepare('SELECT * FROM assignments WHERE player=?').get(b.player);if(!r){const n=nodes.find(n=>n.id===b.node);if(!n)throw Error('No eligible node');const h=await fetch(n.url+'/health',{signal:AbortSignal.timeout(2500)}).then(x=>x.json());if(h.room!==quiz.room||h.version!==quiz.version||h.node!==n.id)throw Error('Node not ready');const token=sign({player:b.player,node:n.id,room:quiz.room,version:quiz.version});db.prepare('INSERT OR IGNORE INTO assignments VALUES (?,?,?)').run(b.player,n.id,token);r=db.prepare('SELECT * FROM assignments WHERE player=?').get(b.player)}return send(res,200,{node:r.node,url:nodes.find(n=>n.id===r.node).url,token:r.token})}
if(route==='/result'&&req.method==='POST'){if(req.headers['x-edge-secret']!==key)return send(res,403,{error:'Forbidden'});const a=db.prepare('SELECT node FROM assignments WHERE player=?').get(b.player);if(!a||a.node!==b.node||!Number.isInteger(b.score)||b.score<0||b.score>maximum||b.maximum!==maximum)throw Error('Invalid result');db.prepare('INSERT OR IGNORE INTO results VALUES (?,?,?,?)').run(b.player,b.node,b.score,maximum);return send(res,200,{ok:true})}
if(route==='/leaderboard')return send(res,200,db.prepare('SELECT substr(player,1,8) AS player,node,score,maximum FROM results ORDER BY score DESC').all());
}else{
if(route==='/local-leaderboard')return send(res,200,db.prepare('SELECT player,state FROM attempts').all().map(r=>({player:r.player.slice(0,8),...JSON.parse(r.state)})).filter(s=>s.done).map(({player,score})=>({player,score})).sort((a,b)=>b.score-a.score));
if(['/attempt','/answer'].includes(route)&&req.method==='POST'){const p=verify(b.token);if(p.node!==id||p.room!==quiz.room||p.version!==quiz.version)return send(res,403,{error:'Assignment belongs to another node'});let s=state(p.player);if(!s){s={index:0,score:0,answers:[],done:false,pending:false,deadline:Date.now()+quiz.questions[0].seconds*1000};save(p.player,s)}if(expire(s))save(p.player,s);if(route==='/answer'&&!s.done&&b.index===s.index){const q=quiz.questions[s.index];if(!Number.isInteger(b.choice)||b.choice<0||b.choice>=q.choices.length)throw Error('Invalid answer');const points=b.choice===q.correct?q.points:0;s.score+=points;s.answers.push({index:s.index,points});next(s);save(p.player,s)}return send(res,200,view(s))}
}
return send(res,404,{error:'Not found'})}catch(e){return send(res,400,{error:e.message})}}).listen(port,process.env.BIND_HOST||'127.0.0.1',()=>console.log(`${role} ${id} listening on ${port}`));
