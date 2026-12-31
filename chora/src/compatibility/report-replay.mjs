import {computed,defineComponent,h,provide,ref} from 'vue';
import {useMember} from '@ontomato/sdk/panel';
import {ChoraTable} from '../official-widgets.mjs';
import {reportColumns} from './report-columns.mjs';

// Archived graph ports and captions only. ChoraTable owns rendering and navigation.
export const InspectionReports=defineComponent({name:'ReportReplay',setup(){
  const member=useMember(),metric=member.data.use('metric'),cfg=member.projection.config;
  const zh=document.documentElement.lang.toLowerCase().startsWith('zh');
  const displayColumns=reportColumns(cfg,{map:false,zh});
  const columns=[cfg.report,cfg.time,cfg.device,cfg.note,cfg.order,cfg.orderType].filter(Boolean).map(key=>({key}));
  const filtered=computed(()=>{
    if(metric.value.status!=='ready')return metric.value;
    const {selectedPeriod,selectedDevice}=member.inputs.value;
    const rows=metric.value.value.rows.filter(row=>
      (selectedPeriod==null||row[cfg.period]===selectedPeriod)&&
      (selectedDevice==null||String(row[cfg.device])===selectedDevice));
    return {status:'ready',value:{...metric.value.value,columns,rows}};
  });
  provide('metricMember',{unpaged:true,inputs:ref({}),projection:{config:{displayColumns}},data:{use:()=>filtered}});
  const title=zh?'巡检上报明细':'Inspection reports';
  return ()=>h('section',{'aria-label':title},[h('h3',title),
    filtered.value.status==='ready'?h('p',{role:'status'},(zh?'上报数 ':'Reports ')+filtered.value.value.rows.length):null,
    h(ChoraTable)]);
}});
