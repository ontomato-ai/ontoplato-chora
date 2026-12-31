import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {install} from '../geo-agent/install.mjs';

const read=file=>readFile(new URL(file,import.meta.url),'utf8');
const title='地理Chora',legacy='地理空间分析智能体';
const domain='example',analyst='analyst',path='/api/assistant/agent-definitions';
const dir=fileURLToPath(new URL('../',import.meta.url));

test('每个 Chora 组件都有唯一的中文显示名并使用 Chora 标识',async()=>{
 const items=JSON.parse(await read('../package/components.json'));
 const labels=items.map(c=>c.meaning.split('。')[0]);
 assert.equal(new Set(labels).size,items.length);
 for(const label of labels)assert.match(label,/^Chora · [^。]*[\p{Script=Han}]/u);
 for(const item of items)assert.equal(item.componentId,'chora:'+item.exportName);
});

test('智能体改名只改变自称，保留空间处理规则和原技能标识',async()=>{
 const [old,current]=await Promise.all([read('../geo-agent/prompt-v1.md'),read('../geo-agent/prompt-v2.md')]);
 assert(current.startsWith('你是'+title+'，'));
 assert.equal(current,old.replace(legacy,title));
});

test('改名拒绝同名冲突和未知配置，检查模式不写入',async()=>{
 const writes=[];
 let agents=[{id:'geo',name:legacy}];
 const api=async (url,options)=>{
  if(options)writes.push(url);
  if(url.endsWith('/getCur'))return {data:{domainId:domain}};
  if(url===path+'?limit=100')return {agents:[...agents,{id:analyst,enabled:true}]};
  if(url===path+'/geo')return {...agents[0],systemPrompt:'custom'};
  throw Error('意外请求 '+url);
 };
 const apply=()=>install(api,dir,{domain,analyst,apply:true});
 await assert.rejects(install(api,dir,{domain,analyst}),/原位改名/);
 await assert.rejects(apply(),/停止更新/);
 agents=[...agents,{id:'other',name:title}];
 await assert.rejects(apply(),/命中多个/);
 assert.deepEqual(writes,[]);
});

import {choraComponent,choraPlan,choraComposition,choraProjection} from '../package/dist/chora.mjs';

test('旧地图、快照与实时草稿只转换声明，保留实例、来源和业务字段',()=>{
 const old='local-carto-lab:CartoPie';
 const plan={version:'carto-map-v1',title:old,nodes:[{id:'ui_CartoPie',component:old,config:{column:old}}],
   controls:[{component:'CartoMapLegend'}],panels:[{component:'CartoDockPanel'}],datasets:{rows:[{component:old}]}};
 const expected=structuredClone(plan);
 const map=choraPlan(plan);
 assert.deepEqual(plan,expected);
 assert.equal(map.version,'chora-map-v1');
 assert.deepEqual(map.nodes,[{id:'ui_CartoPie',component:'chora:ChoraPie',config:{column:old}}]);
 assert.equal(map.controls[0].component,'ChoraMapLegend');
 assert.equal(map.panels[0].component,'ChoraDockPanel');
 assert.equal(map.datasets,plan.datasets);
 assert.equal(choraPlan(map),map);
 for(const [version,key] of [['analysis-v1','map'],['analysis-live-v1','view'],['analysis-live-v2','view']]){
   const source={digest:old};
   const snapshot={version,source,[key]:plan};
   assert.deepEqual(choraComposition(snapshot),{version,source,[key]:map});
   const slot=key==='map'?'definition':'liveAnalysis';
   const value={id:old,componentId:'local-analysis-page:AnalysisPage',config:{[slot]:JSON.stringify(snapshot)}};
   const next=choraProjection(value);
   assert.equal(next.id,old);
   assert.deepEqual(JSON.parse(next.config[slot]),choraComposition(snapshot));
   assert.equal(choraProjection(next),next);
 }
 assert.equal(choraComponent('local-carto-operations:InspectionMap'),'chora-operations:ChoraInspectionMap');
 assert.equal(choraComponent('third-party:CartoPie'),'third-party:CartoPie');
 const other={componentId:'third-party:CartoMap',config:{definition:old}};
 assert.equal(choraProjection(other),other);
});

test('地理Chora 的 v3 只更换技能包名',async()=>{
 const [before,current]=await Promise.all([read('../geo-agent/prompt-v2.md'),read('../geo-agent/prompt-v3.md')]);
 assert.equal(current,before.replace('carto-spatial','chora-spatial'));
});

import {createHash} from 'node:crypto';
import {legacyDraft} from './compatibility/draft-key.mjs';
import {emptyPlan} from './multi/model.mjs';
import {save} from '../geo-agent/assets.mjs';

test('同一声明再次保存时找到旧编号，已被修改的草稿不覆盖',async()=>{
 const plan=emptyPlan('CartoMap');
 const old={...plan,version:'carto-map-v1'};
 assert.deepEqual(legacyDraft(plan),old);
 const id='saved-multimap-'+createHash('sha256').update(JSON.stringify(old)).digest('hex').slice(0,16);
 const route='/api/product-projections/'+id;
 let stored=plan;
 const api=async (url,options)=>{
   assert(!options?.method,'不应写入或另建草稿');
   if(url===route)return {projection:{componentId:'chora:ChoraMap',config:{definition:JSON.stringify(stored)},data:{},revision:2}};
   if(url.startsWith('/api/product-projections/'))return null;
   if(url.startsWith('/api/workspaces?'))return {items:[{name:plan.title+' · '+id.slice(-16),id:'old',headCommit:'first'}]};
   if(url==='/api/workspaces/old/tree?commit=first')return {files:[{path:'panel.json'}]};
   if(url.startsWith('/api/workspaces/old/files/content?')){
     const files={'panel.html':'<div id="app"><projection slot="analysis"></projection></div>',
       'panel.mjs':'import { mountPanel } from "@ontomato/sdk/panel"; await mountPanel({});',
       'panel.json':JSON.stringify({manifest:{state:{},members:{analysis:{target:{projectionId:id},inputs:{}}}}})};
     return files[new URL(url,'http://localhost').searchParams.get('path')];
   }
   throw Error('意外请求');
 };
 const result=await save(api,plan);
 assert.equal(result.projectionId,id);
 assert.equal(result.href,'/#/app-builder/old/panel-preview/first/multimap');
 stored={...plan,title:'编辑后的标题'};
 await assert.rejects(save(api,plan),/已有新版本/);
});
