import assert from 'node:assert/strict';
import {join} from 'node:path';
import {copyFileSync,readFileSync,writeFileSync} from 'node:fs';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createHash} from 'node:crypto';
import {lab} from '../m15/local.mjs';
import {exercise} from '../m15/access.mjs';
import {snapshot} from '../m16/snapshot.mjs';
import {verify} from './verify.mjs';
import {checkMaps} from './maps.mjs';
import {marketBinding} from '../../../chora/portable/market-binding.mjs';
import {bindMarketAgent} from '../../../chora/applications/chora/market-agent.mjs';

const out=join(lab,'m110');
const read=(ctx,file)=>readFileSync(join(ctx.kit,file),'utf8');
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const denied=error=>[403,404].includes(error.status);
async function run(file,...args){
 const child=spawn(process.execPath,[join(import.meta.dirname,file+'.mjs'),...args],{timeout:900000,stdio:'inherit'});
 const [code,signal]=await once(child,'close');
 assert.equal(code,0,file+' 执行未完成 '+(signal??code));
}
async function isolation({api,domainId},foreign){
 const session=read(foreign,'session.id'),key=read(foreign,'map.key');
 for(const path of ['/api/assistant/sessions/'+session,'/api/product-projections/chora-map-'+key+'-live','/api/product-projections/chora-edit-'+key]){
   await assert.rejects(api(path),denied);
 }
 await assert.rejects(marketBinding(api,domainId,session),denied);
 await assert.rejects(bindMarketAgent(api,JSON.parse(read(foreign,'binding.json')),foreign.appId,foreign.agentId),/目标域不一致/);
}
async function memberState(grants,analysis,ctx,foreign){
 const {member,check,permissions,readRows}=grants;
 await check(member,true,analysis);
 await readRows();
 const key=read(ctx,'map.key');
 await assert.rejects(member('/api/product-projections/chora-edit-'+key),denied);
 await assert.rejects(member('/api/assistant/sessions/'+read(ctx,'session.id')),denied);
 await assert.rejects(member('/api/product-projections/chora-map-'+read(foreign,'map.key')+'-live'),denied);
 await assert.rejects(member('/api/market/bundles/catalog.json'),e=>e.status===403);
 const {objectGrants,effectiveDataPermission}=await permissions();
 assert(objectGrants.length>0);
 return digest([objectGrants.map(digest).sort(),effectiveDataPermission]);
}
async function evidence(stage,analyst,viewer){
 const ctx=await verify(stage==='upgrade'?'1.1.1':'1.1.0');
 await checkMaps(ctx);
 const other=await verify('1.1.0',false,'clean');
 await isolation(ctx,other);
 await isolation(other,ctx);
 console.log(stage,'bidirectional session, draft, map and binding isolation verified');
 const data={owner:await snapshot(ctx,analyst),other:await snapshot(other),
   analyst:await memberState(analyst,true,ctx,other),viewer:await memberState(viewer,false,ctx,other)};
 assert.notEqual(data.analyst,data.viewer);
 const summary=Object.fromEntries(Object.entries(data).map(([k,v])=>[k,digest(v)]));
 writeFileSync(join(out,stage+'-digests.json'),JSON.stringify(summary,null,2),{mode:0o600});
 return data;
}
async function cycle(analyst,viewer){
 const initial=await evidence('before',analyst,viewer);
 for(const stage of ['upgrade','rollback']){
   await run('store',stage);
   const actual=await evidence(stage,analyst,viewer);
   assert.deepEqual(actual,initial,'实例、地图、会话、绑定或用户授权发生变化');
   console.log(stage,'both domains and both member snapshots unchanged');
   await run('../m15/replay','blank');
   await run('../m15/ui','blank','replay');
   copyFileSync(join(lab,'blank-replay.png'),join(out,stage+'-replay.png'));
 }
}
await exercise(analyst=>exercise(viewer=>cycle(analyst,viewer),'viewer'),'analyst');
console.log('cycle complete, both members revoked');
