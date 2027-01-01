import {createServer} from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID,generateKeyPairSync,createPrivateKey,createPublicKey,sign} from 'node:crypto';
import {existsSync,readFileSync,writeFileSync} from 'node:fs';

const {PLATFORM,ORIGIN,DOMAIN}=process.env;
if(!DOMAIN||!PLATFORM||!ORIGIN)throw Error('Missing Chora instance settings');
const dir=process.env.STATE_DIR||'/data';
const pem=dir+'/identity.pem';
if(!existsSync(pem))writeFileSync(pem,generateKeyPairSync('ed25519').privateKey.export({format:'pem',type:'pkcs8'}),{mode:0o600,flag:'wx'});
const privateKey=createPrivateKey(readFileSync(pem));
writeFileSync(dir+'/identity.pub',createPublicKey(privateKey).export({type:'spki',format:'der'}).toString('base64'));
const db=new DatabaseSync(dir+'/grants.db');
db.exec('CREATE TABLE IF NOT EXISTS grants (id TEXT PRIMARY KEY, domain TEXT, owner TEXT, path TEXT, kind TEXT, target TEXT, label TEXT, version INTEGER, body TEXT, UNIQUE(domain, owner, path, kind, target))');
db.exec('CREATE TABLE IF NOT EXISTS members (domain TEXT, id TEXT, login TEXT, roles TEXT, PRIMARY KEY(domain,id))');
const check=ok=>{if(!ok)throw Error('denied')};
function application(){
  const binding=JSON.parse(readFileSync(dir+'/binding.json'));
  check(binding.domain===DOMAIN&&binding.origin===ORIGIN&&/^app-[a-z0-9-]+$/.test(binding.appId));
  return binding.appId;
}
async function session(tk){
  const APPLICATION=application();
  check(typeof tk==='string'&&tk.length>0);
  async function get(path){
    const response=await fetch(PLATFORM+'/api/'+path,{headers:{tk},signal:AbortSignal.timeout(10000),redirect:'error'});
    check(response.ok);
    return response.json();
  }
  const {data:u}=await get('data-query/user/getCur');
  check(String(u?.domainId)===DOMAIN&&u.id&&u.loginCode&&Array.isArray(u.roles));
  await get('application-files/'+APPLICATION+'?use=workbench&limit=1');
  const domain=String(u.domainId),id=String(u.id);
  db.prepare('INSERT OR REPLACE INTO members VALUES (?,?,?,?)').run(domain,id,u.loginCode,JSON.stringify(u.roles));
  return {get,domain,id,roles:u.roles,APPLICATION};
}
async function execute(a,p){
  const {domain,id,roles,APPLICATION}=a;
  const rows=()=>db.prepare('SELECT id,owner,path,kind,target,label,version FROM grants WHERE domain=?').all(domain);
  const entitled=g=>g.kind==='user'?g.target===id:roles.includes(g.target);
  if(p.action==='list'){
    const members=db.prepare('SELECT id,login,roles FROM members WHERE domain=?').all(domain);
    return {users:members.filter(m=>m.id!==id).map(m=>[m.id,m.login]),roles:[...new Set(members.flatMap(m=>JSON.parse(m.roles)))],
      grants:rows().filter(g=>g.owner===id),inbox:rows().filter(g=>g.owner!==id&&entitled(g)).map(({id,label,version})=>({id,label,version}))};
  }
  if(p.action==='read'){
    const record=db.prepare('SELECT * FROM grants WHERE domain=? AND id=?').get(domain,p.id);
    check(record&&entitled(record));
    return JSON.parse(record.body);
  }
  if(p.action==='revoke'){
    check(db.prepare('DELETE FROM grants WHERE domain=? AND owner=? AND id=?').run(domain,id,p.id).changes===1);
    return {ok:true};
  }
  check(p.action==='grant'&&/^chora-scenes-v2\/[a-f0-9]{32}\.json$/.test(p.path)&&Number.isSafeInteger(p.index));
  const entry=await a.get('application-files/'+APPLICATION+'/files/'+p.path+'?use=workbench');
  check(entry.owner?.id===id&&entry.owner.domainId===domain&&entry.version===2);
  const v=entry.versions[p.index];
  check(v?.binding&&v?.config);
  const targets=await execute(a,{action:'list'});
  check(p.kind==='user'?targets.users.some(([uid])=>uid===p.target):p.kind==='role'&&targets.roles.includes(p.target));
  db.prepare('INSERT OR REPLACE INTO grants VALUES (?,?,?,?,?,?,?,?,?)').run(randomUUID(),domain,id,p.path,p.kind,p.target,v.config.title,p.index+1,JSON.stringify({binding:v.binding,config:v.config,extra:v.extra}));
  return {ok:true};
}
createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  res.setHeader('Content-Type','application/json');
  try{
    check(req.headers.origin===ORIGIN&&req.url==='/scenes');
    res.setHeader('Access-Control-Allow-Origin',ORIGIN);
    res.setHeader('Access-Control-Allow-Headers','tk,content-type');
    res.setHeader('Access-Control-Allow-Methods','POST');
    if(req.method==='OPTIONS'){res.writeHead(204).end();return}
    check(req.method==='POST'&&req.headers['content-type']==='application/json');
    let body='';
    for await(const chunk of req){body+=chunk;check(body.length<=4096)}
    const p=JSON.parse(body);
    if(p.action==='verify'){
      check(/^[a-f0-9-]{36}$/.test(p.challenge));
      res.end(JSON.stringify({proof:sign(null,Buffer.from('chora:'+p.challenge),privateKey).toString('base64')}));return;
    }
    res.end(JSON.stringify(await execute(await session(req.headers.tk),p)));
  }catch{res.writeHead(403).end('{"error":"ACCESS_DENIED"}')}
}).listen(8080,process.env.LISTEN||'127.0.0.1');
