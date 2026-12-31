import assert from 'node:assert/strict';
import {join} from 'node:path';
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {domain,lab} from '../m15/local.mjs';
import {inventory} from '../m15/install.mjs';
import {snapshot} from '../m16/transition.mjs';
import {state,select,validate} from '../../../chora/plugin/plan.mjs';
import {bindMarketAgent} from '../../../chora/applications/chora/market-agent.mjs';

const [stage]=process.argv.slice(2);
assert(['prepare','install','upgrade','rollback'].includes(stage));
const dir=join(lab,'m18'),kit=readFileSync(join(dir,'kit'),'utf8').trim();
const {api,domainId}=await domain('shop');
const catalog=JSON.parse(readFileSync(join(dir,'packages/catalog.json')));
validate(catalog,domainId);
const rows=await inventory(api);
const release=state(catalog,rows);
assert.equal(release.version,stage==='upgrade'?'1.0.1':'1.0.0');
const products=select(rows,release);
assert.equal(new Set(products.map(p=>p.instanceId)).size,5);
const app=products[0];
const appId=app.products.find(p=>p.kind==='APPLICATION').id;
const agentId=Object.values(app.inputs).find(i=>i.inputType==='AGENT').id;
const ctx={domainId,appId,agentId};
assert.deepEqual(await bindMarketAgent(api,release,appId,agentId),{status:'ready',changed:false});
if(stage==='prepare'){
 for(const [file,value] of [[join(lab,'shop.kit'),kit],[join(kit,'installed.json'),JSON.stringify(ctx)]]){
   if(existsSync(file))assert.equal(readFileSync(file,'utf8'),value);
   else writeFileSync(file,value,{flag:'wx',mode:0o600});
 }
}else{
 assert(existsSync(join(kit,'map.key')));
 const before=join(dir,'snapshot.json');
 const data=await snapshot({...ctx,kit,api});
 if(stage==='install'&&!existsSync(before))writeFileSync(before,JSON.stringify(data),{flag:'wx',mode:0o600});
 assert.deepEqual(data,JSON.parse(readFileSync(before)),'安装记录、授权、绑定或地图变化');
 console.log(stage,'five instances, grants, agent, draft and live map verified');
}
