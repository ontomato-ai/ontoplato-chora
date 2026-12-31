import {choraProjection} from '../package/dist/chora.mjs';
import assert from 'node:assert/strict';
import {sameConfig} from '../src/spatial-assets.mjs';
import {checkPlan} from '../src/multi/model.mjs';

export async function publishMulti(href,api,readFile,destination={}){
  const match=href.match(/^\/#\/app-builder\/([a-f\d-]+)\/panel-preview\/([a-f\d]+)\/multimap$/);
  assert(match,'Expected a saved map workspace preview');
  const [,workspace,commit]=match;
  const get=path=>readFile('/api/workspaces/'+workspace+'/files/content?'+new URLSearchParams({path,commit}));
  const {manifest}=JSON.parse(await get('panel.json'));
  const content={html:await get('panel.html'),module:await get('panel.mjs')};
  assert.equal(content.html,'<div id="app"><projection slot="analysis"></projection></div>');
  assert.equal(content.module,'import { mountPanel } from "@ontomato/sdk/panel"; await mountPanel({});');
  const sourceId=manifest.members.analysis.target.projectionId;
  assert(/^saved-multimap-[a-f0-9]+$/.test(sourceId));
  const source=choraProjection((await api('/api/product-projections/'+sourceId)).projection);
  assert.equal(source.componentId,'chora:ChoraMap');
  const plan=checkPlan(JSON.parse(source.config.definition));
  assert(!plan.datasets);
  return registerMap({workspace,commit,manifest,content,source,plan},api,destination);
}

export async function registerMap({workspace,commit,manifest,content,source,plan},api,destination){
  const panelId=destination.id;
  assert(typeof panelId==='string'&&/^[a-z][a-z0-9-]*$/.test(panelId),'Invalid application identifier');
  const appId='app-'+panelId,projectionId=panelId+'-map';
  const path='/applications/'+appId+'/map',base='/api/data-query/platform/applications/';
  const name=destination.name??plan.title,names={'zh-CN':name,en:destination.en??name};
  const existing=url=>api(url,{optional:true});
  const route='/api/product-projections/'+projectionId;
  let projection=(await existing(route))?.projection;
  if(!projection){
    const {componentId,inputs,outputs,config,operations,data}=source;
    await api(route,{method:'PUT',body:{revision:0,name,description:'多图层分析 · '+commit,
      componentId,visibility:'private',inputs,outputs,config,operations,data}});
    projection=(await api(route)).projection;
  }
  assert.equal(projection.componentId,source.componentId);
  assert(sameConfig(projection.config,source.config)&&sameConfig(projection.data,source.data),'Projection already edited');
  manifest=structuredClone(manifest);
  manifest.members.analysis.target.projectionId=projectionId;
  const panelUrl='/api/product-panels/'+panelId;
  if(!(await existing(panelUrl))?.panel)await api(panelUrl,{method:'PUT',body:{name,description:'多图层分析 · '+commit,visibility:'private',manifest,content,revision:0}});
  const panel=(await api(panelUrl)).panel;
  assert(sameConfig(panel.manifest,manifest)&&panel.content.html===content.html&&panel.content.module===content.module);
  const catalogue=base+'catalogue/'+appId;
  if(!(await existing(catalogue))?.data){
    await api(base+appId+'/panel-uses?create=true',{method:'PUT',body:{entry:{path,renderer:'panels'},
      panelUses:[{id:'map',pageKey:projectionId,path,panelId,names,inputs:{}}],
      initialOpenEntryIds:[],declaration:{names,descriptions:{},icon:'layers',groups:[]}}});
  }
  const app=(await api(catalogue)).data;
  assert(app.panelUses.some(e=>e.path===path&&e.panelId===panelId));
  return {path,workspace,commit,appId,projectionId,panelId,panelRevision:panel.revision,projectionRevision:projection.revision};
}
