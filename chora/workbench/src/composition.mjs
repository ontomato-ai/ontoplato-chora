import {computed,defineComponent,h,provide,reactive,ref,shallowRef} from 'vue';
import {ChoraFeatureSelection} from '../../src/official-map-members.mjs';
import {chartSeries} from '../../src/metric-series.mjs';
import {Timeline} from './inspection-charts.mjs';
import {compositionStyle} from './composition-style.mjs';
import {kind,isMap,ordered,placement} from './composition-layout.mjs';
import {graphFor,pointMap} from './composition-data.mjs';

function timeView(node,metric,values,output){
  const series=computed(()=>chartSeries(metric.value.value,node.config,true));
  function change(range){
    output(node.id,'range',range);
    const exact=range&&range[0]===range.at(-1);
    const key=exact?series.value.series.find(r=>r.instant===range[0])?.key:null;
    output(node.id,'selection',kind(node)==='TimeDistribution'?key:range&&JSON.stringify(range));
    output(node.id,'selectedKey',key);
  }
  return ()=>series.value.error?h('p',{role:'alert'},'检查时间和数值列，确保每个时间桶只有一行'):h(Timeline,{
    series:series.value.series.map(r=>({name:r.instant,value:r.value})),period:values.get(node.id+'.range'),
    change,accent:'#08685e',title:node.title||'时间趋势',unit:'',step:node.config.stepSize??'hour'
  });
}

function member(node,ctx){
  const {components,graph,values,panel,floats}=ctx;
  return defineComponent({setup(){
    const inputs=computed(()=>graph.inputs(node,values));
    const metric=computed(()=>({status:'ready',value:graph.metric(node,values)}));
    const name=kind(node);
    const config=node.config;
    provide('metricMember',{key:node.id,scoped:false,inputs,projection:{config},data:{use:()=>metric}});
    provide('analysisPanel',panel);
    if(pointMap(node))provide('compositionMap',{floating:floats.has(node.id)});
    if(['CategoryList','CategoryShare','PieChart'].includes(name)){
      const selection=computed(()=>values.get(node.id+'.selection')??null);
      provide('inspectionDeviceSelection',selection);
    }
    // The selection adapter mounts DevicePoints and adds the same reverse
    // selection channel used by other maps, without changing the SDK contract.
    if(name==='DevicePoints')return ()=>h(ChoraFeatureSelection);
    if(name==='TimeDistribution'||name==='ChoraTimeSeries')return timeView(node,metric,values,panel.instance.output);
    if(!Object.hasOwn(components,name))return ()=>h('p',{role:'alert'},'该组件未注册，请重新选择组件');
    return ()=>h(components[name]);
  }});
}

export function composition(plan,components,style){
  const layout=plan.layout??{type:'auto'};
  const graph=graphFor(plan);
  const floats=new Map(plan.nodes.filter(n=>n.layout?.float).map(n=>[n.layout.float,n]));
  const nodes=ordered(plan);
  return defineComponent({setup(){
    const epoch=ref(0),closed=reactive(new Map()),values=reactive(new Map());
    const order=shallowRef(null);
    function output(id,port,value){
      const key=id+'.'+port;
      if(values.get(key)===value)return;
      values.set(key,value);
      if(port!=='activeId')return;
      const node=plan.nodes.find(n=>n.id===id);
      if(pointMap(node)){
        closed.delete(id);
        for(const peer of graph.peers(node)){
          if(['CategoryList','CategoryShare','PieChart'].includes(kind(peer)))values.set(peer.id+'.selection',value);
        }
      }
    }
    const panel={composition:true,instance:{output},previewKey:location.protocol!=='about:'&&window===window.top?'chora:preview:'+location.pathname+':':null};
    const context={components,graph,values,panel,floats};
    const views=new Map(plan.nodes.map(n=>[n.id,member(n,context)]));
    provide('choraPreviewMapStyle',style);
    provide('analysisOpenObject',(objectType,objectId)=>{
      if(window.parent!==window)parent.postMessage({kind:'analysis-open-object',objectType,objectId},'*');
      else order.value={objectType,objectId};
    });
    function reset(){values.clear();closed.clear();order.value=null;epoch.value++}
    function floating(node){
      const card=floats.get(node.id);
      if(!card||closed.get(node.id)||!values.get(node.id+'.activeId'))return null;
      const close=()=>closed.set(node.id,true);
      return h('aside',{class:'cp-floating','data-node':card.id,'data-side':card.layout.side??'right',onKeydown:e=>{if(e.key==='Escape')close()}},[
        h('button',{class:'cp-btn','aria-label':'关闭信息卡',onClick:close},'×'),h(views.get(card.id))]);
    }
    function article(node){
      const table=['InspectionReports','ChoraTable','DataTable'].includes(kind(node));
      const wide=table||['ChoraStyleControl','ChoraPlayback'].includes(kind(node));
      return h('article',{key:node.id,'data-node':node.id,'data-component':kind(node),'data-map':isMap(node)?'':undefined,
        class:{'cp-wide':wide,'cp-table':table},style:placement(node,layout)},[
        node.title&&!['TimeDistribution','ChoraTimeSeries'].includes(kind(node))?h('h3',{class:'cp-heading'},node.title):null,
        h(views.get(node.id)),floating(node)
      ]);
    }
    return ()=>h('div',{class:'cp'},[
      h('style',compositionStyle),
      h('header',[h('h2',plan.title),h('button',{class:'cp-btn',onClick:reset},'重置筛选')]),
      Object.values(plan.datasets).some(m=>m.truncation)?h('p',{role:'alert'},'数据已截断，仅展示本次返回的记录'):null,
      h('div',{class:'cp-grid',key:epoch.value,'data-layout':layout.type??'auto',style:{'--columns':layout.columns??12}},nodes.map(article)),
      order.value?h('dialog',{ref:el=>{if(el&&!el.open)el.showModal()},onClose:()=>order.value=null},[
        h('h3','关联对象'),h('p',String(order.value.objectId)),h('p','在工作台中可查看授权的对象详情。'),h('button',{onClick:()=>order.value=null},'关闭')]):null
    ]);
  }});
}
