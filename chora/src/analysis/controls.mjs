import {h} from 'vue';
import {operations,remoteOps} from './definition.mjs';

export const button=(text,onClick,attrs={})=>h('button',{type:'button',onClick,...attrs},text);
export const field=(text,control)=>h('label',{class:'sa-field'},[h('span',text),control]);
const pairs=list=>list.map(v=>[v,String(v)]);
export function select(text,value,items,update,blank='请选择'){
  return field(text,h('select',{'aria-label':text,value:String(items.findIndex(([v])=>v===value)),
    onChange:e=>update(items[Number(e.target.value)]?.[0])},[
    h('option',{value:'-1'},blank),...items.map(([,label],i)=>h('option',{value:String(i)},label))]));
}
export function inputs(q,{sample,serviceId,sources,rows,columns,identifiers,previous,choose,map,raster,upload,clear,redraw}){
  const {op}=q;
  const pick=(label,key,items,empty,after)=>select(label,q[key],items,v=>{
    if(v===undefined)delete q[key];else q[key]=v;after?.(v);
  },empty);
  const numeric=(label,key,min=0,step='any')=>field(label,h('input',{type:'number',min,step,'aria-label':label,
    value:q[key]??'',onInput:e=>{if(e.target.value==='')delete q[key];else q[key]=e.target.valueAsNumber}}));
  const flag=(label,key)=>h('label',{class:'sa-toggle'},[h('input',{type:'checkbox',checked:q[key]===true,onChange:e=>q[key]=e.target.checked}),label]);
  const values=field=>pairs([...new Set(rows.map(r=>r[field]).filter(v=>v!=null&&typeof v!=='object'))]);
  const measure=()=>pick('度量字段','measure',pairs(columns));
  const distance=()=>numeric('半径（米）','radius');
  const sourceItems=sources.map(s=>[s.id,s.name||s.id]);
  if(previous)sourceItems.push(['@previous','上一步结果']);
  const target=label=>pick(label,'to',sourceItems,'请选择目标来源');
  const controls=[select('分析操作',op,Object.entries(operations),v=>{if(v)choose(v)})];
  if(remoteOps.includes(op)&&!sample)return [...controls,h('p','此操作需要单独绑定查询服务。')];
  if(remoteOps.includes(op))return [...controls,h('p',serviceId==='sample'?'当前来源为本机公开合成样本。仅在配套本地服务中可用。':'本机只读来源 · '+serviceId+'。换源后请刷新页面。'),
    pick('分类','group',pairs(sample),'全部分类'),button('重新查询',redraw)];
  if(op==='raster')return [...controls,upload('导入数值栅格','raster'),pick('波段','band',pairs(raster?.bands.map(b=>b.name)??[])),h('small','支持 JSON 和 EPSG:4326 数值 GeoTIFF，需波段名、单位及无数据值。灰色为无数据。')];
  controls.push(select('输入来源',q.from,sourceItems,id=>{if(id){if(op==='importMap')q.from=id;else choose(op,id)}}));
  const ids=pairs(identifiers);
  if(['radius','nearest'].includes(op))controls.push(pick('中心对象','centerId',ids,'在地图点选或按编号选择'),button('清除中心',()=>delete q.centerId));
  if(op==='radius')controls.push(distance(),flag('排除中心对象','excludeCenter'));
  if(['nearest','nearestEach'].includes(op))controls.push(pick('目标点来源','to',sourceItems,'同源，排除自身'));
  if(op==='buffers')controls.push(distance());
  if(op==='regions')controls.push(target('分区面来源'));
  if(['coverage','blindSpots'].includes(op))controls.push(pick('基准区域','boundaryId',ids,'合并全部区域'),target('覆盖面或点来源'),distance(),h('small','点覆盖必须指定半径，面覆盖使用原始边界。'));
  if(op==='distance')controls.push(h('p','依次选两个位置。第三次点选会重新开始。'),button('重新测距',clear));
  if(op==='area')controls.push(pick('区域','boundaryId',ids,'全部面'),h('p','选择面来源，或直接在右侧绘制。清除后恢复原始范围。'));
  if(op==='clusters')controls.push(distance(),numeric('最少点数（含自身）','minPoints',1,1));
  if(op==='hotspots')controls.push(distance(),measure());
  if(op==='sites')controls.push(target('候选点来源'),distance(),numeric('选址上限','limit',1,1),measure(),h('small','未选度量时每个需求点权重为 1。'));
  if(['route','tour','isochrone'].includes(op)){
    const vertices=[...new Set(rows.flatMap(r=>[r[q.startField],r[q.endField]]).filter(v=>typeof v==='string'||Number.isSafeInteger(v)))];
    const forget=()=>{delete q.start;delete q.end;delete q.stops};
    controls.push(pick('起点字段','startField',pairs(columns),undefined,forget),pick('终点字段','endField',pairs(columns),undefined,forget),
      pick('耗时字段（秒）','secondsField',pairs(columns)),pick('双向布尔字段','bothField',pairs(columns),'按下方方向选择',v=>{if(v)delete q.bidirectional}),
      q.bothField?null:pick('通行方向','bidirectional',[[false,'按路段方向'],[true,'允许双向']]),pick('起点','start',pairs(vertices)));
    if(op==='isochrone')controls.push(numeric('时间上限（秒）','seconds'));
    else controls.push(pick('路线权重','cost',[['meters','最短距离'],['seconds','最短耗时']]));
    if(op==='route')controls.push(pick('终点','end',pairs(vertices)));
    if(op==='tour')controls.push(field('途经节点',h('select',{multiple:true,'aria-label':'途经节点',onChange:e=>{
      q.stops=Array.from(e.target.selectedOptions,o=>vertices[Number(o.value)]);
    }},vertices.map((v,i)=>h('option',{value:String(i),selected:q.stops?.includes(v),disabled:v===q.start},String(v))))),flag('返回起点','returnToStart'));
  }
  if(op==='style'){
    controls.push(pick('主标签','label',pairs(columns),'不显示'),pick('副标签','subtitle',pairs(columns),'不显示'),
      pick('设色方式','scale',[['category','固定分类'],['bands','数值分段'],['linear','连续渐变']],'请选择',()=>{delete q.category;delete q.cuts}));
    if(q.scale==='category')controls.push(pick('分类字段','category',pairs(columns)));
    if(q.scale!=='category'||q.sized)controls.push(measure());
    if(q.scale==='bands')controls.push(field('阈值（逗号分隔）',h('input',{'aria-label':'分段阈值',placeholder:'例如 5, 10, 20',value:q.cuts?.join(', '),
      onChange:e=>{q.cuts=e.target.value.split(/[,，]/).map(s=>s.trim()?Number(s):NaN)}})));
    controls.push(pick('点图标','icon',[['circle','圆形'],['diamond','菱形'],['pin','图钉']]),flag('按度量缩放大小','sized'));
  }
  if(op==='boundary')controls.push(pick('区域编号字段','field',pairs(columns),'使用行主键',()=>delete q.boundaryId),pick('边界主键','boundaryId',q.field?values(q.field):ids),pick('版本字段','versionField',pairs(columns),undefined,()=>delete q.equals),pick('指定版本','equals',values(q.versionField)));
  if(op==='filter')controls.push(pick('筛选字段','field',pairs(columns),undefined,()=>delete q.equals),pick('等于','equals',values(q.field)));
  if(op==='hierarchy')controls.push(pick('网格','grid',pairs(['H3','Quadbin'])),numeric('分辨率','resolution',0,1),
    pick('层级操作','gridAction',[['parent','向上一级'],['children','向下一级'],['neighbors','本格与一阶邻格'],['fill','填充面区域']]));
  if(op==='simplify')controls.push(numeric('Web Mercator 容差（米）','tolerance'));
  if(op==='concave')controls.push(numeric('三角网最大边长（米）','maxEdge'));
  if(op==='transform')controls.push(h('p','WGS84 经纬度 → Web Mercator 投影坐标（米）'));
  if(op==='importMap')controls.push(upload('导入地图配置','map'),map?h('small',map.notice):null,
    pick('预览图层','field',pairs(map?.layers.filter(l=>l.convertible).map(l=>l.name)??[])),
    ...map?.layers.map(l=>h('p',[h('b',l.name+' · '+l.type),l.convertible?h('small',{class:'sa-line'},'可转换 '+l.geometry+(l.color?' · '+l.color:'')+(l.size?' · 点半径 '+l.size:'')):null,' · 待重绑 '+l.source,...l.pending.map(key=>h('small',{class:'sa-line'},'待核对 '+key))]))??[]);
  return controls;
}
