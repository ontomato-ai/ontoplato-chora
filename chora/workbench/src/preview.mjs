import {choraPlan} from '../../package/dist/chora.mjs';
import {composition} from './composition.mjs';
import {createApp,h,provide} from 'vue';
import {CategoryShare,TimeDistribution,CategoryList,PieChart} from '../../src/metric-components.mjs';
import {InspectionReports} from '../../src/compatibility/report-replay.mjs';
import {DevicePoints} from '../../src/point-component.mjs';
import {baseStyle} from '../../src/base.mjs';

import {Regional} from './regional.mjs';
import {FlowArcs} from '../../src/flow-arcs.mjs';
import {Formula,DataTable,Histogram,NumericRange} from '../../src/data-widgets.mjs';
export function mountPreview(extra={}){
const components={...extra,Formula,DataTable,Histogram,NumericRange,CategoryList,PieChart,FlowArcs,CategoryShare,TimeDistribution,DevicePoints,InspectionReports};
const plan=choraPlan(JSON.parse(document.querySelector('#composition').textContent));
const style=baseStyle(true);
if(plan.version==='chora-map-v1'){
  document.body.classList.add('mx-preview');
  const {datasets,...definition}=plan;
  createApp({setup(){
    provide('choraPreviewMapStyle',style);
    return ()=>h(extra.ChoraMap,{plan:definition,snapshot:datasets});
  }}).mount('#app');
  return;
}
if(plan.recipe==='campus-regions-v1'){
  document.body.classList.add('ix-page');
  createApp({setup(){
    provide('choraPreviewMapStyle',style);
    provide('inspectionSnapshot',true);
    return ()=>h(Regional,{plan,devices:plan.devices,reports:plan.reports});
  }}).mount('#app');
  return;
}
document.body.classList.add('cp-page');
createApp(composition(plan,components,style)).mount('#app');
}
