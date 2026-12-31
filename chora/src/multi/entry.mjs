import {useMember} from '@ontomato/sdk/panel';
import {defineComponent,h,inject,onBeforeUnmount,ref,watch} from 'vue';
import {SharingDialog} from './sharing.mjs';
import {deviceToolsFor} from '../device-tools.mjs';
import {readProjectRows} from './project.mjs';
import {readRows} from '../read-rows.mjs';
import {emptyPlan,normalize,validId,byId,shape} from './model.mjs';
import {contextKey} from './state.mjs';
import {readSource} from './data.mjs';
import {ChoraMapView} from './integration.mjs';
export {ChoraLayerManager,ChoraLayerStyleEditor,ChoraInteractionEditor,ChoraFilterControl,ChoraLinkEditor,ChoraMapControls,ChoraMapLegend} from './editor.mjs';

export * from './filters.mjs';
export * from './panels.mjs';
export {registerLayer} from './model.mjs';
export const ChoraMap=defineComponent({name:'ChoraMap',setup(props,{slots}){
  const member=useMember();
  let plan;
  try{
    const raw=member.projection.config?.definition??member.inputs.value.composition;
    plan=raw?normalize(JSON.parse(raw)):emptyPlan();
  }catch{return ()=>h('p',{role:'alert'},'地图声明无效')}
  const bound=new Map(plan.sources.filter(s=>s.kind==='ontology').map(s=>[s.id,s.type]));
  async function reader(source,_snapshot,signal){
    if(source.kind!=='ontology'||bound.get(source.id)!==source.type){
      if(plan.spatialProject)throw Error('本体来源未绑定到应用');
      return readSource(source);
    }
    if(plan.spatialProject)return readProjectRows(source,(id,params)=>member.data.read(id,params),signal);
    const list=await readRows(async params=>{
      const reply=await member.data.read(source.id,params);
      if(reply.status==='empty')return {rows:[],total:0};
      if(reply.status!=='ready'||!Array.isArray(reply.value?.rows))throw Error('对象读取失败，请检查数据绑定和权限');
      return reply.value;
    });
    const rows=list.map(row=>({id:row.primaryKey,...row.fields,...source.validPoints?{$row:row.primaryKey}:{}}));
    return source.validPoints?rows.filter(row=>shape(row,source)):rows;
  }
  const sharing=ref(false);
  return ()=>h(ChoraMapView,{plan,member,reader},{sharing:()=>[
    h('button',{type:'button','aria-haspopup':'dialog',onClick:()=>sharing.value=true},'访问与分享')
  ],shareDialog:()=>[
    sharing.value?h(SharingDialog,{project:plan.spatialProject,onClose:()=>sharing.value=false}):null
  ],default:()=>[
    deviceToolsFor(member),slots.default?.(),slots.layers?.()
  ]});
}});
function attached(type){
  return defineComponent({name:'Chora'+type+'Layer',setup(){
    const s=inject(contextKey,null),m=useMember();
    if(!s)return ()=>h('p',{role:'alert'},'请将图层放入 Chora 多图层地图的图层插槽');
    let config;
    try{config=JSON.parse(m.projection.config.definition||'{}')}
    catch{return ()=>h('p',{role:'alert'},'图层配置格式无效')}
    const id=config.id??m.key;
    if(!validId(id)||byId([...s.p.layers,...s.p.sources,...s.p.maps,...s.p.nodes],id))return ()=>h('p','图层标识重复或无效');
    const source='source_'+id;
    const layer={map:s.p.maps[0].id,...config,id,type,source:config.source||source};
    if(!config.source){
      s.p.sources.push({id:source,kind:'member',key:config.key,x:config.x,y:config.y,geometry:config.geometry});
      const metric=m.data.use('metric');
      watch(metric,result=>{
        s.rows[source]=result.status==='ready'?result.value.rows:[];
        if(result.status==='ready'||result.status==='empty')delete s.errors[source];
        else s.errors[source]='指标尚不可用';
      },{immediate:true});
    }
    s.p.layers.push(layer);
    onBeforeUnmount(()=>{
      s.remove(id);if(!config.source){s.p.sources=s.p.sources.filter(a=>a.id!==source);delete s.rows[source]}
    });
    return ()=>null;
  }});
}
export const ChoraPointLayer=attached('Point');
export const ChoraLineLayer=attached('Line');
export const ChoraPolygonLayer=attached('Polygon');
export const ChoraHeatmapLayer=attached('Heatmap');
export const ChoraClusterLayer=attached('Cluster');
export const ChoraH3Layer=attached('H3');
export const ChoraQuadbinLayer=attached('Quadbin');
export const ChoraColumnLayer=attached('Column');
export const ChoraArcLayer=attached('Arc');
export const ChoraChoroplethLayer=attached('Choropleth');
export const ChoraVectorTileLayer=attached('VectorTile');
export const ChoraRasterTileLayer=attached('RasterTile');
