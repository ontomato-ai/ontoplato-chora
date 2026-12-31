// Only a complete, unambiguous layer instruction can skip model generation.
import {layerColor} from './revise.mjs';
const singleColor=['Point','Line','Polygon','Column'];

export function layerSuggestion(plan,request){
  const text=request.trim().replace(/。$/,'');
  const visibility=text.match(/^(隐藏|显示|打开|关闭)\s*(.+)$/);
  const style=text.match(/^(?:把|将)?(.+?)\s*(?:改成|改为)\s*(.+)$/);
  const color=style&&layerColor(style[2]);
  if(!visibility&&!color)return null;
  const name=(visibility?.[2]??style[1]).trim();
  const matches=plan.layers.filter(l=>l.name===name);
  if(matches.length!==1)return null;
  const [layer]=matches;
  if(!visibility&&!singleColor.includes(layer.type))return null;
  const fields=visibility?{visible:['显示','打开'].includes(visibility[1])}:{color};
  const remove=visibility?[]:['palette','category'].filter(k=>k in layer);
  const same=visibility?(layer.visible!==false)===fields.visible:layer.color===color;
  if(same&&!remove.length)throw Error('图层已经是这个状态，无需修改。');
  return {target:layer.id,fields,remove,label:request,
    detail:remove.length?'将替换此图层的分类配色。':'仅调整此图层的显示方式。'};
}

export function examples(plan,ai){
  const list=[];
  const layer=plan.layers.find(l=>l.name&&singleColor.includes(l.type));
  if(layer)list.push(['调整配色','把'+layer.name+'改成'+(layer.color==='#2169b4'?'橙色':'蓝色')]);
  const trend=plan.nodes.find(n=>n.component==='ChoraTimeSeries'&&n.name);
  if(ai&&trend)list.push(['修改趋势','把「'+trend.name+'」改成按'+(trend.config.stepSize==='week'?'天':'周')+'统计']);
  const table=plan.nodes.find(n=>n.component==='ChoraTable'&&n.name);
  if(ai&&table)list.push(['调整布局','把「'+table.name+'」放在左侧作为主视图，地图放在右侧']);
  const source=plan.sources.find(s=>s.time&&s.name&&!plan.nodes.some(n=>n.source===s.id&&n.component==='ChoraDateRangeControl'));
  if(ai&&source)list.push(['增加筛选','为'+source.name+'增加日期范围筛选']);
  else if(ai&&layer)list.push(['切换图层',(layer.visible===false?'显示':'隐藏')+layer.name]);
  if(!ai&&plan.layers[0]?.name)list.push(['切换图层',(plan.layers[0].visible===false?'显示':'隐藏')+plan.layers[0].name]);
  return list;
}
