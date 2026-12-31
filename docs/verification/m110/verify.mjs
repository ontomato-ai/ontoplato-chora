import assert from 'node:assert/strict';
import {join} from 'node:path';
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {domain,lab} from '../m15/local.mjs';
import {state,select,validate} from '../../../chora/plugin/plan.mjs';
import {bindMarketAgent} from '../../../chora/applications/chora/market-agent.mjs';
import {pathToFileURL} from 'node:url';

export async function verify(version,init=false,side='blank'){
 assert(['blank','clean','retain','vault'].includes(side));
 const kit=readFileSync(join(lab,side+'.kit'),'utf8');
 const {api,domainId}=await domain(side);
 const catalog=await api('/api/market/bundles/catalog.json');
 validate(catalog,domainId);
 const rows=(await api('/api/market/installations')).installations;
 const release=state(catalog,rows);
 assert.equal(release?.version,version);
 assert.equal(rows.length,5);
 const products=select(rows,release);
 const instances=products.map(p=>p.instanceId);
 assert.equal(new Set(instances).size,5);
 const [app]=products;
 const appId=app.products.find(p=>p.kind==='APPLICATION').id;
 const agents=Object.values(app.inputs).filter(i=>i.inputType==='AGENT');
 assert.equal(agents.length,1);
 assert.equal(agents[0].scope.domainId,domainId);
 const agentId=agents[0].id;
 assert.deepEqual(await bindMarketAgent(api,release,appId,agentId),{status:'ready',changed:false});
 const ids={domainId,appId,agentId,instances};
 const file=join(kit,'installed.json');
 if(init&&!existsSync(file))writeFileSync(file,JSON.stringify(ids),{flag:'wx',mode:0o600});
 assert.deepEqual(JSON.parse(readFileSync(file)),ids,'实例或绑定发生变化');
 console.log(version,'five instances, agent and Skill verified');
 return {...ids,api,kit};
}
if(import.meta.url===pathToFileURL(process.argv[1]).href)await verify(process.argv[2]==='vault'?'1.2.1':process.argv[2]==='retain'?'1.2.0':'1.1.0',true,process.argv[2]);
