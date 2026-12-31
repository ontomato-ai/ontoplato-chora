import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {domain,lab} from './local.mjs';
import {marketBinding} from '../../../chora/portable/market-binding.mjs';
import {bindMarketAgent} from '../../../chora/applications/chora/market-agent.mjs';

for(const side of ['east','west']){
 const {domainId,api}=await domain(side);
 const kit=readFileSync(join(lab,(side==='east'?'west':'east')+'.kit'),'utf8');
 const read=file=>readFileSync(join(kit,file),'utf8');
 const session=read('session.id');
 const {appId,agentId}=JSON.parse(read('installed.json'));
 const denied=e=>[403,404].includes(e.status);
 await assert.rejects(api('/api/assistant/sessions/'+session),denied);
 await assert.rejects(api('/api/product-projections/chora-map-'+read('map.key')+'-live'),denied);
 await assert.rejects(marketBinding(api,domainId,session),denied);
 await assert.rejects(bindMarketAgent(api,JSON.parse(read('binding.json')),appId,agentId),/目标域不一致/);
 console.log(side,'foreign session, live map and binding denied');
}
