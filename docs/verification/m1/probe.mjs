import assert from 'node:assert/strict';
import {installedIds} from '../../../chora/applications/chora/installation.mjs';
// Offline audit. Run from the integration repository with the target's tsx loader.
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {build} from '../../../chora/applications/chora/build.mjs';
import {editorLocation} from '../../../chora/portable/protocol.mjs';
const owner = name => import(pathToFileURL(resolve(process.argv[2],
  'packages/workbench-server/src/services/app-builder',name+'.ts')).href);
const {parseApplicationSource}=await owner('source-codec');
const {applicationInputSlots,bindApplicationInputs}=await owner('market-inputs');
const {applyPackageRelocation,packageDependencies}=await owner('application-package');
const oldAgent='11111111-1111-4111-8111-111111111111';
const newAgent=process.argv[3]??'22222222-2222-4222-8222-222222222222';
const oldApp='app-33333333-3333-4333-8333-333333333333';
const files=await build({appId:oldApp,agentId:oldAgent,market:{domainId:'audit-source'}});
const source=parseApplicationSource(files,'zh-CN');
const pack={files,source};
const slots=applicationInputSlots(pack);
const agent=slots.find(s=>s.inputType==='AGENT');
const panelBytes=Buffer.byteLength(files.find(f=>f.path.endsWith("/panel.mjs")).content);
const inventory={files:files.length,panelBytes,remainingUnderChoraLimit:256*1024-panelBytes,dependencies:packageDependencies(source).map(d=>d.kind),
  slots:slots.map(s=>[s.inputType,s.usePoints]),agentFound:!!agent};
if (!agent) throw Error('No AGENT input');
const bound=bindApplicationInputs(pack,slots,{[agent.key]:{id:newAgent}},new Map());
const parsed=parseApplicationSource(bound,'zh-CN');
const id='app-'+newAgent;
const root='/applications/'+id;
const app=parsed.application;
const use=app.panelUses[0];
const ids=(items,kind)=>Object.fromEntries(items.map(({id:src},i)=>[src,id+'-'+kind+'-'+(i+1)]));
// New installation fixture mirrors ApplicationRelocation.java, no Java or database calls.
const panelIdMap=ids(parsed.panels,'panel');
const plan={entry:{...app.entry,path:root},panelIdMap,projectionIdMap:ids(parsed.projections,'projection'),
  initialOpenEntryIds:[],panelUses:[{...use,panelId:panelIdMap[use.panelId],pageKey:id+':'+use.id,path:root+'/workbench'}],
  pathMap:{[app.entry.path]:root,[use.path]:root+'/workbench'}};
const relocated=applyPackageRelocation(parsed,id,plan);
const result=parseApplicationSource(relocated,'zh-CN');
const stale=relocated.filter(f=>f.content.includes(oldAgent)).map(f=>f.path.replace(id,'TARGET'));
const chat=result.projections.find(p=>p.input.conversationEntry);
let location;
try{
  await editorLocation(async path=>{
    if(path!=='/api/data-query/platform/applications/catalogue/'+id) throw Error('Unexpected request');
    return {data:{...result.application,id}};
  },false,id);
  location='ok';
}catch(e){if(e.message!=='地图应用入口不匹配，请核对工作区登记。')throw e;location=e.message}
const manifest=result.panels[0].input.manifest;
const idsAfter=installedIds(id,result.application.panelUses[0].panelId,manifest);
const staleAppFiles=relocated.filter(f=>f.content.includes(oldApp)).map(f=>f.path);
assert.deepEqual(stale,[]);
assert.deepEqual(staleAppFiles,[]);
assert.equal(chat.input.conversationEntry.target.id,newAgent);
assert.equal(manifest.state.agentId.default,null);
assert.equal(location,'ok');
const script=relocated.find(f=>f.path.endsWith('/panel.mjs')).content;
assert(script.includes(newAgent));
assert(script.includes(idsAfter.panel));
assert(script.includes(root+'/workbench'));
assert.equal(idsAfter.chat,plan.projectionIdMap['chora-workspace-chat']);
assert.equal(idsAfter.historyReader,plan.projectionIdMap['chora-history-reader']);
console.log(JSON.stringify({inventory,staleAgentFiles:stale,staleAppFiles,chatRebound:true,location},null,2));
const viewerId=manifest.members.publishedMap.target.projectionId;
assert.equal(viewerId,plan.projectionIdMap['chora-published-map']);
assert.equal(result.projections.find(p=>p.id===viewerId).input.componentId,'domain-package:chora-editor:ChoraPublishedMap');
