import {computed,defineComponent,h,inject,provide,reactive,ref} from 'vue';
import {DevicePoints} from '../../src/point-component.mjs';
import {InspectionReports} from '../../src/compatibility/report-replay.mjs';
import {selectionDrawing} from '../../src/device-selection.mjs';
import {mapDisplay} from '../../src/map-display.mjs';
import {mapKinds,backgrounds,styleColors,stylePreferences,effectControls} from '../../src/display-style.mjs';
import {playback} from '../../src/playback.mjs';
import {customPattern,scales as palettes} from '../../src/style-values.mjs';
import {inspectionCards} from './inspection-info.mjs';
import {inspectionStyle} from './inspection-style.mjs';
import {Ranking,Timeline,choice,hourLabel} from './inspection-charts.mjs';
import {inspectionData,scopeInspection} from './inspection-data.mjs';

export function header(title,features,rows,fields,picked,reset){
  const orders=new Set(rows.map(r=>r[fields.order]).filter(Boolean));
  const kpi=(label,value)=>h('span',{class:'ix-key'},[label,h('strong',String(value))]);
  return h('header',{class:'ix-head'},[h('h2',title),picked?h('span',{class:'ix-chip'},picked):null,
    kpi(picked?'选中设备':'地图设备',features.length),kpi('巡检上报',rows.length),kpi('关联工单',orders.size),
    h('button',{class:'ix-btn',onClick:reset},'重置筛选')]);
}

export function details(fields,rows){
  return defineComponent({setup(){
    const metric=computed(()=>({status:'ready',value:{rows:rows.value}}));
    provide('metricMember',{inputs:ref({}),projection:{config:fields},data:{use:()=>metric}});
    const order=ref(null);
    if(inject('inspectionSnapshot',false))provide('analysisOpenObject',(_type,id)=>order.value=id);
    return ()=>h('div',{class:'ix-detail ix-card'},[
      h(InspectionReports),
      !rows.value.length?h('p','当前筛选下没有巡检上报'):null,
      order.value?h('dialog',{ref:el=>{if(el&&!el.open)el.showModal()},onClose:()=>order.value=null},[
        h('h3','关联工单'),h('p',order.value),
        ...rows.value.filter(r=>r[fields.order]===order.value).map(r=>h('p',[r[fields.device],' · ',r[fields.time],' · ',r[fields.note]])),
        h('button',{class:'ix-btn',onClick:()=>order.value=null},'关闭')]):null
    ]);
  }});
}

function mapTools(controls,ring,display,custom,extras){
  const button=(key,label,extra={})=>h('button',{type:'button',ref:el=>controls[key]=el,...extra},label);
  const dropdown=(label,key,options)=>choice(label,key,options,display[key],v=>display[key]=v);
  return h('div',{class:'ix-tools'},[
    button('box','矩形圈选'),button('polygon','多边形圈选'),button('undo','撤销',{hidden:true}),button('finish','完成',{hidden:true}),
    button('clear','清除选区',{disabled:!ring}),h('span',{hidden:true,ref:el=>controls.status=el}),
    dropdown('地图图层','mapKind',mapKinds),dropdown('底图样式','background',backgrounds),
    choice('色板','palette',{...Object.fromEntries(Object.keys(palettes).map(k=>[k,k])),custom:'自定义'},customPattern.test(display.palette)?'custom':display.palette,v=>display.palette=v==='custom'?custom.value:v),
    customPattern.test(display.palette)?extras.swatches():null,...extras.sliders()
  ]);
}

export const InspectionDashboard=defineComponent({props:['plan','nodes','metrics'],emits:['pick'],setup(props,{emit,slots}){
  const data=computed(()=>inspectionData(props.nodes,props.metrics));
  const state=reactive({period:null,ring:null,picked:null});
  const {display,saveControl}=stylePreferences(inject('inspectionPanel',inject('analysisPanel',{instance:{}})),'analysis',{mapKind:'points',background:'positron',palette:'Prism',chartKind:'Category'});
  const custom=ref(customPattern.test(display.palette)?display.palette:'#007c83,#f6df99,#ab3451');
  const extras=effectControls(display,custom);
  const history=playback(computed(()=>data.value.hours),range=>state.period=range,time=>hourLabel(time)+' 北京时间');
  const accent=computed(()=>styleColors(display.palette,5)[0]);
  const scope=computed(()=>scopeInspection(data.value,state));
  const controls={};let drawing;
  function choose(id){state.picked=id;emit('pick',id)}
  function pick(id){choose(state.picked===id?null:id)}
  function reset(){history.reset();state.period=null;choose(null);drawing?.restore(null)}
  provide('metricMember',{data:{use:()=>computed(()=>({status:'ready',value:{}}))}});
  provide('choraPointResult',computed(()=>({features:scope.value.features,context:scope.value.context,invalid:data.value.invalid})));
  const config=props.nodes.map.config;
  const cards=computed(()=>inspectionCards(props.metrics[props.nodes.map.id],config,scope.value.inScope,data.value.fields));
  provide('choraInfo',{config,cards,active:computed(()=>state.picked),choose});
  provide('inspectionLabels',computed(()=>new Map([...scope.value.counts].map(([id,n])=>[id,id+' · '+n+' 条上报']))));
  provide('inspectionMagnitude',computed(()=>{
    const counts=scope.value.counts,max=Math.max(1,...counts.values());
    return new Map([...counts].map(([id,n])=>[id,Math.round(13+13*Math.sqrt(n/max))]));
  }));
  const notice=ref('');
  provide('choraDisplay',{display:computed(()=>({...display,effects:{...display.options}})),create:map=>mapDisplay(map,{
    notice:v=>notice.value=v,pick:ids=>{if(ids.length===1)pick(ids[0]);else notice.value='网格包含多台设备，请从分类图选择设备'},
    source:()=>({cfg:props.nodes.map.config,rows:props.metrics[props.nodes.map.id].rows,all:props.metrics[props.nodes.map.id].rows,counts:scope.value.counts})
  })});
  provide('inspectionDrawing',map=>{
    const position=id=>data.value.points.find(f=>f.properties.device===id)?.geometry.coordinates;
    drawing=selectionDrawing(map,controls,position,ring=>{state.ring=ring;choose(null)},{showLegend:false});
    return drawing;
  });
  const Table=details(props.nodes.table.config,computed(()=>scope.value.rows));
  return ()=>{
    const {features,rows,counts,series}=scope.value;
    const hint={points:'圆点越大，上报越多。点击查看信息卡和明细',heat:'颜色表示设备密度',grid:'网格按设备数聚合',hex:'六边形按设备数聚合',column:'柱高表示上报条数',arcs:'设备到目标的连线',regions:'按区域设备数设色'}[display.mapKind];
    return h('div',{class:'ix',style:{'--accent':accent.value}},[
      h('style',inspectionStyle),header(props.plan.title,features,rows,data.value.fields,state.picked,reset),
      data.value.partial?h('p',{role:'alert'},'仅展示指标返回的部分记录'):null,
      h('div',{class:'ix-grid'},[
        h('div',{class:'ix-card ix-map'},[mapTools(controls,state.ring,display,custom,extras),saveControl(),h(DevicePoints,{mapOnly:true}),
          h('div',{class:'ix-foot',role:'status'},[h('i',{class:'ix-dot'}),h('strong',mapKinds[display.mapKind]),
            notice.value||(features.length?hint:'当前条件没有设备点位'),state.ring?' · 已圈选':''])]),
        h(Ranking,{display,counts,picked:state.picked,pick,palette:display.palette}),
        history(),h(Timeline,{series,period:state.period,accent:accent.value,change:value=>{history.reset();state.period=value}}),
        slots.default?.(),h(Table)
      ])
    ]);
  };
}});
