import {computed,defineComponent,h,provide,ref} from 'vue';
import {inspectionCards} from './inspection-info.mjs';
import {Ranking} from './inspection-charts.mjs';
import {details,header} from './inspection-dashboard.mjs';
import {inspectionStyle} from './inspection-style.mjs';
import {DevicePoints} from '../../src/point-component.mjs';

import {readBoundaries,regionCounts} from '../../src/region-analysis.mjs';
import zones from '../../examples/pump-zones.geojson' with {type:'json'};

const boundaries=readBoundaries(zones);
for(const f of boundaries.features)f.properties.zone=f.id;
const bindings={
  DevicePoints:{device:'id',longitude:'longitude',latitude:'latitude'},
  InspectionReports:{report:'id',device:'pump_id',time:'created_at',note:'note',order:'order_id',orderType:'orderType'}
};


export const Regional=defineComponent({props:['plan','devices','reports'],setup(props){
  const selected=ref(null),picked=ref(null);
  function select(id){selected.value=id;picked.value=null}
  const groups=computed(()=>{
    const devices=new Map(props.devices.map(d=>[d.id,d]));
    const rows=props.devices.map(device=>({device}));
    for(const inspection of new Map(props.reports.map(r=>[r.id,r])).values()){
      const device=devices.get(inspection.pump_id);
      if(device)rows.push({device,inspection});
    }
    return boundaries.features.map(feature=>{
      const {areas,matched}=regionCounts(rows,{features:[feature]});
      return {...areas[0],matched};
    });
  });
  const metrics=computed(()=>{
    const devices=new Map(),reports=new Map(),counts=new Map();
    for(const g of groups.value){
      if(selected.value!==null&&selected.value!==g.region)continue;
      for(const {device,inspection} of g.matched){
        devices.set(device.id,device);
        if(inspection)reports.set(inspection.id,inspection);
      }
    }
    for(const r of reports.values())counts.set(r.pump_id,(counts.get(r.pump_id)??0)+1);
    const matches=id=>!picked.value||id===picked.value;
    return {context:[...devices.values()],inScope:[...reports.values()],points:[...devices.values()].filter(d=>matches(d.id)),
      counts:new Map([...devices.keys()].map(id=>[id,counts.get(id)??0])),
      rows:[...reports.values()].filter(r=>matches(r.pump_id)).map(r=>({...r,orderType:'pump_demo_order'}))};
  });
  function pick(id){picked.value=picked.value===id?null:id}
  provide('inspectionLabels',computed(()=>new Map([...metrics.value.counts].map(([id,n])=>[id,id+' · '+n+' 条上报']))));
  provide('inspectionRegions',{boundaries,select,selected});
  const config=bindings.DevicePoints;
  const metric=computed(()=>({status:'ready',value:{columns:['id','name','longitude','latitude','alarm_state']
    .map((key,i)=>({key,label:['设备编号','设备名称','经度','纬度','告警状态'][i]})),rows:metrics.value.context}}));
  const cards=computed(()=>inspectionCards(metric.value.value,config,metrics.value.inScope,bindings.InspectionReports,true));
  provide('choraInfo',{config,cards,active:picked,choose:id=>{picked.value=id}});
  provide('metricMember',{inputs:ref({}),projection:{config},data:{use:()=>metric}});
  const Table=details(bindings.InspectionReports,computed(()=>metrics.value.rows));
  return ()=>h('section',{class:'ix','aria-label':'园区分区统计',style:{'--accent':'#126e67'}},[
    h('style',inspectionStyle),header(props.plan.title,metrics.value.points,metrics.value.rows,bindings.InspectionReports,picked.value,()=>select(null)),
    h('div',{class:'ix-grid'},[
      h('div',{class:'ix-card ix-map'},[
        h('div',{class:'ix-tools'},[
          h('button',{onClick:()=>select(null),'aria-pressed':selected.value===null},'全部分区'),
          ...groups.value.map(g=>h('button',{'data-region':g.region,'aria-pressed':selected.value===g.region,onClick:()=>select(g.region)},g.name+' · '+g.devices+' 台设备 · '+g.reports+' 条上报'))
        ]),h(DevicePoints,{mapOnly:true}),
        h('div',{class:'ix-foot'},[h('i',{class:'ix-dot'}),'点击分区查看设备，点选设备查看上报'])
      ]),
      h(Ranking,{counts:metrics.value.counts,picked:picked.value,pick,palette:'Safe'}),h(Table)
    ])
  ]);
}});
