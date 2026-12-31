import {businessValue,displayHeading,distanceLabel} from './business-labels.mjs';
// Only fields declared by the current metric can be referenced by the card.
const formats={
  text:value=>String(value),
  number:value=>typeof value==='number'&&Number.isFinite(value)?value.toLocaleString('zh-CN'):String(value),
  percent:value=>typeof value==='number'&&Number.isFinite(value)?value.toLocaleString('zh-CN',{style:'percent',maximumFractionDigits:2}):String(value)
};
export function cardOptions(cfg={}){
  const {infoMode='popup',infoTheme='light',infoHover='on'}=cfg;
  if(!['popup','panel'].includes(infoMode)||!['light','dark'].includes(infoTheme)||!['on','off'].includes(infoHover))
    throw Error('请检查信息卡展示位置、主题和悬停设置');
  return {mode:infoMode,theme:infoTheme,hover:infoHover==='on'};
}
function fieldsFor(columns,cfg){
  const labels=new Map(columns.map(c=>[c.key,c.label||c.key]));
  for(const key of [cfg.device,cfg.infoTitle].filter(Boolean))if(!labels.has(key))throw Error('信息卡标题或标识列不可用');
  const fields=cfg.infoFields==null?[...labels.keys()].filter(key=>key!==cfg.period&&key!==cfg.boundaries):JSON.parse(cfg.infoFields);
  if(!Array.isArray(fields)||!fields.length)throw Error('请至少选择一个展示属性');
  const seen=new Set();
  return fields.map(item=>{
    const spec=typeof item==='string'?{field:item}:item;
    if(!spec||typeof spec!=='object'||Object.keys(spec).some(k=>!['field','label','format'].includes(k)))throw Error('信息卡属性配置无效');
    const {field,label,format='text'}=spec;
    if(!labels.has(field)||seen.has(field)||!Object.hasOwn(formats,format)||
      (Object.hasOwn(spec,'label')&&(typeof label!=='string'||!label.trim())))throw Error('请检查信息卡属性、格式和重复字段');
    seen.add(field);
    const original=columns.find(c=>c.key===field).originalLabel;
    return {field,label:displayHeading(original,label===field?undefined:label,labels.get(field)),format,original};
  });
}
function valueFor(rows,key,format='text'){
  const values=new Set(rows.map(r=>Object.hasOwn(r,key)?r[key]:null));
  if(values.size>1)return '多种取值';
  const [value]=values;
  return value==null||value===''||typeof value==='object'?'—':formats[format](value);
}
export function featureCards(metric,cfg){
  const fields=fieldsFor(metric.columns,cfg);
  const groups=new Map();
  for(const row of metric.rows){
    if(row[cfg.device]==null)continue;
    const id=String(row[cfg.device]);
    if(!groups.has(id))groups.set(id,[]);
    groups.get(id).push(row);
  }
  const cards=new Map();
  for(const [id,rows] of groups){
    const title=cfg.infoTitle?valueFor(rows,cfg.infoTitle):id;
    const items=fields.map(({field,label,format,original})=>({
      key:field,category:label,value:businessValue(original,valueFor(rows,field,distanceLabel(original)?'text':format))
    }));
    cards.set(id,{id,title:title==='—'?id:title,items});
  }
  return cards;
}
export function selectedKey(value){
  if(value==null)return null;
  const ids=JSON.parse(value);
  if(!Array.isArray(ids)||!ids.every(id=>typeof id==='string'))throw Error('对象选择需要字符串数组');
  return ids.length===1?ids[0]:null;
}
