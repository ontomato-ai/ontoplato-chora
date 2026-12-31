import {fieldsFor} from '../src/multi/contract.mjs';

export function creationContract(catalog){
 const names=new Set(catalog.map(c=>c.exportName));
 const widgets=['ChoraTable','ChoraTimeSeries','ChoraBar','ChoraFormula','ChoraInfoCard','ChoraDateRangeControl','ChoraCategory','ChoraPie','ChoraHistogram','ChoraRange'];
 return {
  root:'title, sources, app, nodes；选填 layers, maps, panels, controls, filterBindings, links',
  app:['filters','highlight','allRecords','stepSize'],
  requiredConfig:Object.fromEntries(widgets.filter(k=>names.has(k)).map(k=>[k,fieldsFor(k)])),
  layer:'点位仅需 type=Point 与 source。infoTitle 须用可读字段名，可省略。图层标题用 name。Polygon 用 fill:true。图层和节点顶层的固定条件为 where 列名和 equals 标量，受限的图层、指标和表格分别填相同条件。',
  focus:'只看一个对象时 maps 项设置 focus:{source:来源id,id:实际主键}。分区比较使用已核验的面几何来源与真实主键，历史分区须核对 areas。每张图都应添加点图层，需圈选时各配 ChoraMapControls，tools 含 box、clear。',
  nodes:'id, component, name, source, config。主视图用 side=left 或 right 和 layout=primary。纯地图 nodes=[]。',
  linkage:'同一日期只声明一次。app.filters=[{id,source,kind:"dates"}] 中不允许 targets。默认沿登记关系联动。限定范围时仅在顶层 filterBindings 使用 {from:筛选id,scope:"targets",targets:[主表id,关联表id]}。普通明细无需 panel，底部标签自动排版。',
  usage:'按真实需求使用以上字段，不用再次查询已知契约。仅在缺少配置说明时查一次 catalog，可空格分隔多个组件名。'
 };
}
export async function readableColumns(api,visible){
 const result={};
 for(const classname of visible){
   const raw=await api('/api/data-query/data/getWholeClassDataByPage',{method:'POST',body:{classname,pagenum:1,pagecount:1}});
   const reply=Array.isArray(raw.data)?raw:raw.data;
   if(!Array.isArray(reply?.readable_fields))throw Error('无法核对 '+classname+' 的可读列，请检查权限');
   result[classname]=reply.readable_fields;
 }
 return result;
}

export async function discoverInteraction(api,candidate){
 const {source,field,create,steps,required}=candidate;
 if(candidate.clarify&&!source)return {clarify:candidate.clarify};
 const columns=await readableColumns(api,[source.type]);
 if(candidate.clarify){
   const names=candidate.alternatives.filter(f=>columns[source.type].includes(f.name)&&f.label!==f.name).map(f=>f.label);
   const choices=[...new Set(names)];
   if(choices.length===1&&candidate.alternatives.length===1)return {clarify:'你想看的是“'+choices[0]+'”吗？'};
   if(choices.length===2)return {clarify:'你想看“'+choices[0]+'”还是“'+choices[1]+'”？'};
   if(choices.length>2)return {clarify:'想看哪一项？比如'+choices.slice(0,3).join('、')+'。'};
   return {clarify:candidate.clarify};
 }
 if(!required.every(name=>columns[source.type].includes(name)))
   return {clarify:'当前账号无法核实所需的位置、编号或指标，请核对可查看的数据。'};
 return {create,columns,sources:[source],interaction:{object:source.name,field:field?.label,steps},
   next:'先核对对象、范围、口径和联动。符合时直接使用 create 对象，可调整标题。未包含用户指定的范围或条件时用完整声明补齐，无法核实则用业务用语澄清。'};
}
