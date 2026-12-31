import {categoryValue} from '../src/business-labels.mjs';
import {insideBand} from '../src/multi/distance-band.mjs';

// A source flag describes one scenario only. It is usable for a radius filter
// only after checking it against the measured distances for the current rows.
function statusFields(source){
 return Object.entries(source?.display?.labels??{}).filter(([,v])=>
   categoryValue(v,1)==='已覆盖'&&categoryValue(v,0)==='未覆盖').map(([key])=>key);
}

export function coverageView(question,candidate,columns,bindings){
 const {source,create,demand,distance}=candidate;
 if(!/按.{0,6}覆盖.{0,6}(筛选|过滤)/.test(question)||!/图例/.test(question)||!/明细|清单/.test(question)||
   !/只预览|仅预览/.test(question)||/不要|不用|无需|取消|不显示|不需要|不看/.test(question))return create;
 const fields=bindings.fields[source].filter(f=>columns.includes(f.name));
 const labels=Object.fromEntries(fields.map(f=>[f.name,f.label]));
 const flags=statusFields({display:{labels}});
 const s=bindings.sources.find(s=>s.type===source);
 if(flags.length!==1||!s||![s.key,s.x,s.y].every(k=>columns.includes(k)))return create;
 const dimension=flags[0];
 const available=fields.filter(f=>!f.primaryKey&&/^(名称|分区|区域名称)$/.test(f.label));
 const infoFields=JSON.stringify([...available.map(f=>f.name),demand,distance,dimension]);
 return {...create,layers:create.layers.map(l=>({...l,infoFields})),nodes:[
   {id:'statusChoice',source,component:'ChoraCategoryControl',name:'覆盖状态',side:'top',config:{dimension}},
   {id:'records',source,component:'ChoraTable',name:s.name+'明细',side:'bottom',config:{displayColumns:infoFields}}
 ],controls:[
   {id:'legend',component:'ChoraMapLegend',map:'map',side:'left'},
   {id:'filters',component:'ChoraFilterControl',side:'top'}
 ]};
}

export function verifyCoverageChoices(plan,data){
 for(const node of plan.nodes.filter(n=>n.component==='ChoraCategoryControl')){
   const {dimension}=node.config;
   const bands=plan.layers.filter(l=>l.source===node.source&&l.distanceBand);
   if(!bands.length||!statusFields(plan.sources.find(s=>s.id===node.source)).includes(dimension))continue;
   for(const {distanceBand:band} of bands){
     if(!data[node.source].every(row=>[0,1,false,true].includes(row[dimension])&&
       insideBand(band,row)===(Boolean(row[dimension])===band.inside)))
       throw Error('来源中的覆盖状态与本次半径不一致。请保留距离分组，移除不匹配的状态筛选并说明限制。');
   }
 }
}
