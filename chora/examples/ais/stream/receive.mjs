import {connect} from 'mqtt';
import {DatabaseSync} from 'node:sqlite';
import {resolve} from 'node:path';
import {decode} from './locations.mjs';

process.umask(0o077);
const store=new DatabaseSync(resolve(process.argv[2],'stream.sqlite'),{timeout:5000});
store.exec('PRAGMA journal_mode=WAL;CREATE TABLE IF NOT EXISTS live (id TEXT PRIMARY KEY, t INTEGER NOT NULL, data TEXT NOT NULL)');
const upsert=store.prepare('INSERT INTO live VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET t=excluded.t,data=excluded.data WHERE excluded.t>live.t');
const trim=store.prepare('DELETE FROM live WHERE t < ?');
const log=(event,d={})=>console.log(JSON.stringify({at:new Date().toISOString(),event,...d}));
let socket,ending=false,retry,tick,attempt=0,last=0,count=0,rejected=0;
function start(){
  const c=socket=connect('wss://meri.digitraffic.fi:443/mqtt',{protocolVersion:4,reconnectPeriod:0,
    connectTimeout:15000,keepalive:30,wsOptions:{headers:{'Digitraffic-User':'Chora/AIS-map 1.0'}}});
  last=Date.now();
  c.on('error',e=>log('connection-error',{type:e.name}));
  c.once('close',()=>{
    if(ending)return;
    const delay=Math.min(60000,2000*2**attempt++);
    log('disconnected',{delay});
    if(attempt>6){log('restart-needed');stop(1);return}
    retry=setTimeout(start,delay);
  });
  c.once('connect',()=>c.subscribe('vessels-v2/+/location',(e,g)=>{
    if(e||g[0]?.qos!==0){log('subscription-denied');c.end(true);return}
    log('listening');
  }));
  c.on('message',(topic,body)=>{
    if(ending)return;
    const point=decode(topic,body);
    if(!point||point.reported>Date.now()){rejected++;return}
    upsert.run(point.mmsi,point.reported,JSON.stringify(point));
    last=Date.now();attempt=0;count++;
  });
}
function stop(code){
  ending=true;clearTimeout(retry);clearInterval(tick);socket?.end(true);store.close();process.exitCode=code;
}
for(const s of ['SIGINT','SIGTERM'])process.once(s,()=>stop(0));
tick=setInterval(()=>{
  const now=Date.now(),idleMs=now-last;
  trim.run(now-86400000);log('health',{count,rejected,idleMs});count=0;rejected=0;
  if(socket?.connected&&idleMs>90000){log('idle');socket.end(true)}
},60000);
start();
