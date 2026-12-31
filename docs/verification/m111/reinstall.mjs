// Disposable retain domain only. Never delete the other four installed products.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {verify} from '../m110/verify.mjs';
import {lab} from '../m15/local.mjs';
import {install,inventory,readMarketPackage,readMarketArchive} from '../m15/install.mjs';
import {exercise} from '../m15/access.mjs';
import {snapshot,content} from '../m16/snapshot.mjs';
import {expected} from '../../../chora/applications/chora/sharing.mjs';
import {accessPlan,inspect,restore} from './rights.mjs';
const dir=join(lab,'m111');
const ctx=await verify('1.2.0',false,'retain');
const {api,appId,agentId,domainId,instances,kit}=ctx;
const key=readFileSync(join(kit,'map.key'),'utf8');
assert(/^[a-f0-9]{32}$/.test(key));
const release=JSON.parse(readFileSync(join(dir,'base/catalog.json')))[0];
assert.equal(release.domainId,domainId);
const bytes=readFileSync(join(dir,'base/chora-1.2.0.zip'));
assert.equal(createHash('sha256').update(bytes).digest('hex'),release.sha256);
const pkg=readMarketArchive(bytes).get('application.zip');
const {manifest}=readMarketPackage(pkg);
const row=(await inventory(api)).find(r=>r.instanceId===instances[0]);
assert.equal(row.id,'ontomato-ai:application:chora');
assert.equal(manifest.id,row.id);
assert.equal(manifest.checksum,row.checksum);
const file=join(kit,'installed.json');
const backup=join(dir,'before-'+instances[0]+'.json');
const journal=id=>'/api/application-files/'+id+'/files/chora-edit-history-v1/chora-edit-'+key+'.json?use=workbench';
const stable=({entry,[row.id]:app,...rest})=>rest;
const plan=await accessPlan(ctx,key);
const path='/api/market/installations/'+encodeURIComponent(row.instanceId);
async function remove(before){
 const gate=await api(path+'/uninstall-preflight',{method:'POST'});
 assert.equal(gate.installation.instanceId,row.instanceId);
 assert.equal(gate.issues.length,0);
 assert.equal(gate.impacts?.length??0,0);
 assert.deepEqual(await snapshot(ctx),before);
 await api(path,{method:'DELETE'});
 const remaining=await inventory(api);
 assert.deepEqual(remaining.map(r=>r.instanceId).sort(),instances.slice(1).sort());
 console.log('application removed, four dependencies retained');
}
async function reinstall(){
 await install(api,pkg,domainId,agentId,{preview:true});
 const app=await install(api,pkg,domainId,agentId);
 const id=app.products.find(p=>p.kind==='APPLICATION').id;
 assert.notEqual(id,appId);
 assert.notEqual(app.instanceId,instances[0]);
 const ids={domainId,agentId,appId:id,instances:[app.instanceId,...instances.slice(1)]};
 assert.equal(JSON.parse(readFileSync(file)).appId,appId);
 writeFileSync(file,JSON.stringify(ids));
 return verify('1.2.0',false,'retain');
}
assert(!existsSync(backup),'已有验收快照，禁止二次删除');
await exercise(async fixture=>{
 const rights=await inspect(fixture,plan);
 assert.deepEqual(rights.objects,expected(plan.values));
 const history=await api(journal(appId));
 assert(history.items.length);
 const before=await snapshot(ctx);
 const maps=await content(ctx);
 console.log('backup checked',Object.keys(maps).length,history.items.length,rights.objects.length);
 if(process.argv[2]!=='--retain-only')return;
 writeFileSync(backup,JSON.stringify({appId,agentId,domainId,instances,before,history,rights}),{flag:'wx',mode:0o600});
 await remove(before);
 let during,next;
 try{during=await content(ctx)}finally{next=await reinstall()}
 assert.deepEqual(during,maps);
 assert.deepEqual(stable(await snapshot(next)),stable(before));
 const original=await api(journal(next.appId),{optional:true});
 console.log('native edit journal available',!!original);
 if(!original)await api(journal(next.appId),{method:'PUT',body:history,createFile:true});
 assert.deepEqual(await api(journal(next.appId)),history);
 await assert.rejects(fixture.member('/api/product-projections/chora-edit-'+key),e=>[403,404].includes(e.status));
 await restore(fixture,plan,await accessPlan(next,key),rights);
 console.log('restored history, permissions, maps, session, agent and dependencies verified');
},'retain');
