// Local disposable vault only. No destructive mode, online origin or supplied identities.
import '../m15/domain-viewer.mjs';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,renameSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {domain,lab} from '../m15/local.mjs';
import {verify} from '../m110/verify.mjs';
import {inventory,install,readMarketArchive,readMarketPackage} from '../m15/install.mjs';
import {identity} from '../../../chora/portable/current-user.mjs';
import {definitions} from '../../../chora/geo-agent/agent-path.mjs';
import {validate,select,matches} from '../../../chora/plugin/plan.mjs';
import {checkInventory,probeRemoval,removeProduct,switchSkill,detached} from '../../../chora/plugin/retention.mjs';
import {members,verifyMember,restoreMembers} from './members.mjs';
import {capture,park,restoreData,digest,mapId} from './data.mjs';

const mode=process.argv[2];
assert(['probe','seed','backup','uninstall','restore','verify'].includes(mode));
const dir=join(lab,'m112');
const kit=readFileSync(join(lab,'vault.kit'),'utf8');
const key=readFileSync(join(kit,'map.key'),'utf8');
assert(/^[a-f0-9]{32}$/.test(key));
const ids=join(kit,'installed.json');
const snapshot=join(dir,'snapshot.json');
const read=file=>JSON.parse(readFileSync(file));
const {api,domainId}=await domain('vault');
const actor=await identity(api);
assert.equal(actor.domainId,domainId);
const catalog=await api('/api/market/bundles/catalog.json');
validate(catalog,domainId);
assert.equal(catalog.length,1);
const [release]=catalog;
assert.equal(release.version,'1.2.1');
assert.equal(release.publisher,'ontomato-ai');
const archive=readFileSync(join(dir,'base',release.file));
assert.equal(digest(archive),release.sha256);
const files=readMarketArchive(archive);
for(const p of release.products){
 const bytes=files.get(p.file);
 assert.equal(digest(bytes),p.sha256);
 const {manifest}=readMarketPackage(bytes);
 assert(matches(manifest,p));
}
const agent=id=>api(definitions+'/'+id);
const hash=obj=>digest(JSON.stringify(obj));
async function backup(seed){
 const ctx=await verify(release.version,false,'vault');
 const current=await agent(ctx.agentId);
 const detachedAgent=detached(current,domainId);
 const list=await members(ctx,key,seed);
 const rights=[];
 for(const f of list)rights.push(await verifyMember(f,key));
 const data=await capture(ctx,key);
 assert.deepEqual(data.owner,actor);
 return {...read(ids),...data,key,rights,skills:current.skills,agentHash:hash(current),
   offHash:hash(detachedAgent),releaseHash:release.sha256};
}
async function uninstall(b){
 await probeRemoval(api,release,b.instances);
 assert.deepEqual(await backup(false),b,'测试数据变化，请重新核实');
 let instances=b.instances;
 const original=await agent(b.agentId);
 assert.equal(hash(original),b.agentHash);
 const drop=async i=>{
   instances=await removeProduct(api,release,instances,i);
   console.log('removed',release.products[i].file,'remaining',instances.filter(Boolean).length);
 };
 await drop(0);
 await switchSkill(api,domainId,b.agentId,original,false);
 await drop(4);
 await park(api,b);
 for(const i of [3,2,1])await drop(i);
 assert.equal((await inventory(api)).length,0);
 assert.equal(hash(await agent(b.agentId)),b.offHash);
 console.log('zero inventory, original agent retained');
}
async function reinstall(b){
 const {agentId}=b;
 let rows=select(await inventory(api),release);
 const instances=rows.map(r=>r?.instanceId??null);
 checkInventory(await inventory(api),release,instances);
 const progress=join(dir,'restoring.json');
 const liveAgent=await agent(agentId);
 assert([b.agentHash,b.offHash].includes(hash(liveAgent)),'恢复前智能体配置已变化');
 const known=existsSync(progress)?read(progress):b.instances;
 const save=()=>{
   writeFileSync(progress+'.tmp',JSON.stringify(instances),{mode:0o600});
   renameSync(progress+'.tmp',progress);
 };
 for(let i=0;i<5;i++)if(rows[i])assert.equal(rows[i].instanceId,known[i],'未知实例，停止恢复');
 for(const i of [1,2,3,4,0]){
   if(i===0){
     const current=await agent(agentId);
     if(hash(current)!==b.agentHash){
       assert.equal(hash(current),b.offHash,'智能体存在额外修改');
       await switchSkill(api,domainId,agentId,{...current,skills:b.skills},true);
     }
     assert.equal(hash(await agent(agentId)),b.agentHash);
   }
   if(rows[i])continue;
   const p=release.products[i];
   checkInventory(await inventory(api),release,instances);
   const row=await install(api,files.get(p.file),domainId,i===0?agentId:undefined);
   assert(!b.instances.includes(row.instanceId));
   instances[i]=row.instanceId;
   save();
   rows=checkInventory(await inventory(api),release,instances);
 }
 const appId=rows[0].products.find(p=>p.kind==='APPLICATION').id;
 assert.notEqual(b.appId,appId);
 const ctx={api,kit,domainId,appId,agentId,instances};
 await restoreData(ctx,b);
 await restoreMembers(ctx,b);
 const previous=read(ids);
 assert(previous.domainId===domainId&&previous.agentId===agentId&&[b.appId,appId].includes(previous.appId));
 writeFileSync(ids+'.tmp',JSON.stringify({domainId,appId,agentId,instances}),{mode:0o600});
 renameSync(ids+'.tmp',ids);
 await verify(release.version,false,'vault');
}
async function check(b){
 const now=await backup(false);
 assert.equal(now.agentId,b.agentId);
 assert.equal(now.agentHash,b.agentHash);
 assert(now.instances.every(i=>!b.instances.includes(i)));
 assert.deepEqual(now.history,b.history);
 assert.deepEqual(now.sessions,b.sessions);
 for(const [i,map] of now.maps.entries()){
   const old=structuredClone(b.maps[i]);
   if(map.id===mapId(key,'analysis'))old.body.description='地理 Chora 共享专用 · '+now.appId;
   assert.deepEqual(map.body,old.body);
 }
 for(const [i,r] of now.rights.entries()){
   const prior=b.rights[i];
   assert.deepEqual({...r,objects:prior.objects},prior);
 }
 const other=await domain('clean');
 for(const id of [mapId(key,'edit'),mapId(key,'live')])
   await assert.rejects(other.api('/api/product-projections/'+id),e=>[403,404].includes(e.status));
 console.log('all five replaced, data, grants, agent and cross-domain denial verified');
}
if(mode==='seed'||mode==='backup'||(mode==='uninstall'&&!existsSync(snapshot))){
 assert(!existsSync(snapshot));
 const data=await backup(mode==='seed');
 writeFileSync(snapshot,JSON.stringify(data),{flag:'wx',mode:0o600});
 assert.deepEqual(read(snapshot),data);
 console.log('snapshot verified');
}
if(mode==='probe')await probeRemoval(api,release,read(ids).instances);
if(!['probe','seed','backup'].includes(mode)){
 const b=read(snapshot);
 assert.deepEqual(b.owner,actor);
 assert(b.domainId===domainId&&b.key===key&&b.releaseHash===release.sha256);
 if(mode==='uninstall')await uninstall(b);
 if(mode==='restore')await reinstall(b);
 if(mode==='verify')await check(b);
}
