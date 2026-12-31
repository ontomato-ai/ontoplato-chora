import {buildSync} from 'esbuild';
import {fileURLToPath} from 'node:url';
import {emptyPlan} from '../../src/multi/model.mjs';
import {projection} from '../../portable/protocol.mjs';
import {fitPanel} from './panel-size.mjs';
import {historyPackage} from './history-package.mjs';
import {readFile} from 'node:fs/promises';
import {registration} from '../../portable/registration.mjs';
import {componentId,selectionPort} from './package.mjs';
import {fixture} from './demo.mjs';

const scalar={kind:'scalar',type:'string'};
const object=objectType=>({kind:'object',objectType:'platform:'+objectType});
const privateRecord=name=>({name,description:name,visibility:'private'});
const inputs={agentTarget:object('AgentDefinition'),sessionTarget:object('AgentSession'),sessionId:scalar,draft:scalar,agentId:scalar};
const read=(id,name,params={})=>({source:{type:{kind:'PlatformObjectType',id:'platform:'+id}},read:name,params});
const operation=(id,input)=>({operation:{kind:'PlatformOperation',id},target:{input}});
const reads=['history','reply','taskSnapshot','taskProcess','runArtifacts'];
const chat={...privateRecord('Chora 空间问答'),componentId:'@ontomato/sdk:AgentChat',
  config:{showHeader:false},inputs,outputs:{...inputs,busy:{kind:'scalar',type:'boolean'}},
  data:{candidates:read('AgentDefinition','conversationCandidates'),
    ...Object.fromEntries(reads.map(name=>[name,{source:{object:{input:'sessionTarget'}},read:name,params:{}}]))},
  operations:{createSession:operation('agents.createSession','agentTarget'),
    ...Object.fromEntries(['send','answer','cancel'].map(k=>[k,operation('agentSessions.'+k,'sessionTarget')]))}};
// Read two former 20-row pages per request, with the same user/agent scope.
const historyPageSize=40;
const history={...privateRecord('Chora 分析会话'),componentId:'@ontomato/sdk:ObjectList',
  inputs:{agentId:scalar,historyTarget:inputs.sessionTarget},operations:{
    rename:operation('agentSessions.rename','historyTarget'),remove:operation('agentSessions.delete','historyTarget'),
    favorite:operation('favorites.add','historyTarget'),unfavorite:operation('favorites.remove','historyTarget')},outputs:{selected:inputs.sessionTarget},
  data:{rows:read('AgentSession','tasks',{agentId:{input:'agentId'},origins:{literal:['user']},
    limit:{literal:historyPageSize},workspaceId:{literal:'none'}})},
  config:{layout:'list',showHeader:false,showChevron:false,searchable:false,pagination:'load-more',pageSize:historyPageSize,
    emptyText:'还没有分析会话',emptyHint:'',statusField:'runningStatus'}};
const connect=(name,bindings)=>({target:{projectionId:name},...bindings});
const ports=Object.fromEntries(Object.keys(inputs).map(state=>[state,{state}]));
const names={
  'zh-CN':'地理 Chora',en:'Chora Geography','zh-TW':'地理 Chora',
  ja:'Chora 地理',fr:'Chora Géographie',de:'Chora Geografie',
  it:'Chora Geografia',ar:'جغرافيا Chora'
};
export function definition(appId){
  const path='/applications/'+appId;
  return {allowStandalone:true,declaration:{names,descriptions:{'zh-CN':'地理问答、空间分析与交互地图',en:'Spatial analysis and interactive maps'},icon:'globe',groups:[]},
    entry:{path,renderer:'panels'},initialOpenEntryIds:[],
    panelUses:[{id:'workbench',pageKey:'chora-spatial-workbench',panelId:'chora-spatial-workbench',names,
      path:path+'/workbench',inputs:{},pageComposer:'none'}]};
}
function panel(agentId,market){
  const state={...structuredClone(registration.panel.manifest.state),...Object.fromEntries(Object.entries(inputs).map(([key,type])=>[key,{type}]))};
  state.historyTarget={type:inputs.sessionTarget,default:null};
  state.sessionId.deepLink=true;
  state.closedSourceRef={type:selectionPort,default:null,deepLink:true};
  state.agentId.default=market?null:agentId;
  state.draft.default='';
  state.selectionSummary={type:selectionPort,default:null};
  state.analysisFocus={type:selectionPort,default:null};
  state.chatBusy={type:{kind:'scalar',type:'boolean'},default:false};
  const map=registration.panel.manifest.members.map;
  state.directoryRef={type:selectionPort,default:'apps'};
  // Preserve the platform's explicit state flags when merging a live definition.
  for(const field of Object.values(state)){
    field.external=false;
    field.personal=false;
    field.deepLink??=false;
  }
  const members={directory:connect('chora-workspace-map',{inputs:{sourceRef:{state:'directoryRef'}}}),map:{...map,target:{projectionId:'chora-workspace-map'},
      inputs:{...map.inputs,analysisFocus:{state:'analysisFocus'}},
      outputs:{...map.outputs,selectionSummary:{state:'selectionSummary'}}},
    chat:connect('chora-workspace-chat',{inputs:ports,outputs:{...ports,busy:{state:'chatBusy'}}}),
    historyReader:connect('chora-history-reader',{}),
    conversationMap:connect('chora-workspace-conversation-map',{}),
    history:connect('chora-workspace-history',{inputs:{agentId:{state:'agentId'},historyTarget:{state:'historyTarget'}}})};
  if(market)members.publishedMap=connect('chora-published-map',{});
  return {...privateRecord(names['zh-CN']),manifest:{state,members}};
}
export async function build({appId,agentId,editorPath='',market=false}){
  if(!/^app-[a-z0-9-]+$/.test(appId)||!/^[-a-f0-9]{36}$/.test(agentId)
    ||editorPath&&!/^\/applications\/app-[a-z0-9-]+\/map$/.test(editorPath))throw Error('请核对地图应用、智能体和可选的历史地址。');
  const dir='panels/chora-spatial-workbench/';
  const names=['panel.html','panel.css','panel.mjs','recipes.md','result.mjs','conversation-card.mjs','conversation-cache.mjs','sessions.mjs','session-sync.mjs','first-record.mjs'];
  const files=await Promise.all(names.map(name=>readFile(new URL(name,import.meta.url),'utf8').then(source=>source.replace("import {hasSessionFile} from './session-sync.mjs';\n",''))));
  const application=definition(appId);
  if(market){
    if(typeof market.domainId!=='string'||!/^[-\w]+$/.test(market.domainId))throw Error('需要安装来源域。');
    application.panelUses[0].defaultAgent={kind:'id',id:agentId};
    application.delivery={panels:[],projections:[],agents:[],packages:['domain-package:chora-editor'],
      skills:[{name:'chora-spatial',namespace:{kind:'domain',domainId:market.domainId}}]};
    if(editorPath)throw Error('市场应用不绑定旧站编辑器地址。');
    const marker='const data=instance.state.values;';
    if(files[2].split(marker).length!==2)throw Error('面板状态入口不唯一。');
    files[2]=files[2].replace(marker,marker+`
    onMounted(async()=>{
      if(!await change({agentId:'${agentId}'}))notify({kind:'error',text:'未绑定地理智能体，请核对安装设置。'});
    });`);
  }
  const first=files.pop().replaceAll('export async function','async function').replaceAll('export function','function');
  const rounds=(await readFile(new URL('./snapshot-store.mjs',import.meta.url),'utf8')).replaceAll('export async function','async function');
  const sync=files.pop().replaceAll('export async function','async function');
  const sessions=files.pop().replaceAll('export function','function');
  const cache=files.pop().replaceAll('export function','function');
  const cards=files.pop().replaceAll('export function','function');
  const commands=(await readFile(new URL('./command-rounds.mjs',import.meta.url),'utf8')).replaceAll('export ','');
  const guard=(await readFile(new URL('./reference-guard.mjs',import.meta.url),'utf8')).replaceAll('export ','');
  const title=(await readFile(new URL('../../src/metric-title.mjs',import.meta.url),'utf8')).replace('export function','function');
  const intent=(await readFile(new URL('../../portable/display-intent.mjs',import.meta.url),'utf8')).replace('export function','function');
  const legacy=buildSync({entryPoints:[fileURLToPath(new URL('./legacy-key.mjs',import.meta.url))],
    bundle:true,write:false,minify:true,format:'iife',globalName:'choraLegacy'}).outputFiles[0].text;
  const logic=files.pop().replace("import {legacyKey} from './legacy-key.mjs';",()=>legacy+'const {legacyKey}=choraLegacy;').replaceAll('export function','function')
    .replace(/^import .*display-intent\.mjs';$/m,()=>intent);
  const sources=files.map((source,i)=>[dir+names[i],source
    .replace(/^import .*command-rounds\.mjs';$/m,()=>commands)
    .replace(/^import .*reference-guard\.mjs';$/m,()=>guard)
    .replace(/^import .*metric-title\.mjs';$/m,()=>title)
    .replace(/^import .* from '\.\/result\.mjs';$/m,()=>logic)
    .replace(/^import .* from '\.\/conversation-card\.mjs';$/m,()=>cards)
    .replace(/^import .* from '\.\/conversation-cache\.mjs';$/m,()=>cache)
    .replace(/^import .* from '\.\/session-sync\.mjs';$/m,()=>sync)
    .replace(/^import .* from '\.\/snapshot-store\.mjs';$/m,()=>rounds)
    .replace(/^import .* from '\.\/first-record\.mjs';$/m,()=>first)
    .replace(/^import .* from '\.\/sessions\.mjs';$/m,()=>sessions)
    .replaceAll('__MAP_PATH__','/applications/'+appId+'/workbench')
    .replaceAll('__EDITOR_PATH__',editorPath||'/applications/'+appId+'/workbench')]);
  return [['application.json',application],[dir+'panel.json',panel(agentId,market)],
    ...market?[['projections/chora-published-map.json',{
      ...projection({...emptyPlan('地理 Chora · 正式地图'),blankDraft:true},0),
      componentId:'domain-package:chora-editor:ChoraPublishedMap'}]]:[],
    ['projections/chora-workspace-chat.json',{...chat,conversationEntry:{target:{kind:'id',id:agentId}}}],
    ['projections/chora-workspace-history.json',history],
    ['projections/chora-history-reader.json',{...privateRecord('Chora 历史读取'),componentId:historyPackage.componentId,inputs:{},outputs:{},config:{}}],
    ['projections/chora-workspace-conversation-map.json',{...privateRecord('Chora 会话地图'),componentId,inputs:{},outputs:{},config:{conversationPreview:true}}],
    ['projections/chora-workspace-map.json',{...registration.projection,componentId,
      config:{demoOrders:market?'':fixture(appId,agentId)},inputs:{...registration.projection.inputs,analysisFocus:selectionPort},
      outputs:{...registration.projection.outputs,selectionSummary:selectionPort}}],...sources]
    .map(([path,body])=>({path,content:path===dir+'panel.mjs'?fitPanel(body):typeof body==='string'?body:JSON.stringify(body),encoding:'utf8'}));
}
