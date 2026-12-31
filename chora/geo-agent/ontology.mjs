import {fieldLabel} from '../src/business-labels.mjs';
import {checkedRelations} from './relations.mjs';
import {validId} from '../src/multi/model.mjs';
import {discover} from './sources.mjs';
import {readProfile} from './profile.mjs';
import {coordinatePair} from './effects.mjs';

const normalize=v=>typeof v==='string'?v.normalize('NFKC').toLowerCase().replace(/[ _-]/g,'').replace(/\((?:度|utc|wgs84)\)$/,''):'';
const aliases={
 x:['longitude','lng','lon','经度'],y:['latitude','lat','纬度'],
 geometry:['geojson','geometry','geom','boundary','区域边界','边界','几何'],
 time:['time','date','timestamp','datetime','createdat','日期','时间','开放日期','观测日期']
};
const dateType=a=>/^(?:timestamp(?:tz)?|datetime|date)$/i.test(a.type);
function locations(meta,registered,warnings){
 const type=meta.className,fields=meta.attrs;
 const matches=role=>fields.filter(a=>[a.name,a.attrDesc].some(v=>aliases[role].includes(normalize(v)))||
   role==='time'&&dateType(a)||role==='geometry'&&/^(?:geometry|geojson)$/i.test(a.type));
 const found={};
 for(const role of Object.keys(aliases)){
   const options=matches(role);
   if(options.length===1)found[role]=options[0].name;
   if(options.length>1&&!registered?.[role])warnings.push(type+' 有多个 '+role+' 候选，请指定字段');
 }
 const s={};
 const start=coordinatePair(fields.map(a=>({name:a.name,label:a.attrDesc})),'start');
 if(registered?.x||registered?.geometry){
   for(const k of ['x','y','geometry'])if(registered[k])s[k]=registered[k];
 }else if(found.x&&found.y&&found.x!==found.y&&!found.geometry){
   s.x=found.x;s.y=found.y;
 }else if(start&&!matches('x').length&&!matches('y').length&&!matches('geometry').length){
   Object.assign(s,start);
 }else if(found.geometry&&!found.x&&!found.y)s.geometry=found.geometry;
 else if(found.geometry||found.x||found.y)warnings.push(type+' 位置字段缺失或歧义，请明确空间映射');
 // An explicitly registered source can have a different time basis when reached through a bridge.
 if(registered?.time||!registered&&found.time)s.time=registered?.time??found.time;
 if(Object.values(s).some(field=>!fields.some(a=>a.name===field)))throw Error(type+' 域配置引用了不可读字段');
 return s;
}

function sourceFor(c,registered,warnings){
 const type=c.className,keys=c.attrs.filter(a=>a.primaryKey===true);
 if(keys.length!==1){
   warnings.push(type+' 缺少唯一主键，未加入候选');
   return;
 }
 if(registered&&registered.key!==keys[0].name)throw Error(type+' 已登记的主键发生变化');
 const categories=Object.fromEntries(c.attrs.filter(a=>a.options?.length).map(a=>[a.name,a.attrDesc||a.name]));
 for(const [key,label] of Object.entries(registered?.categories??{})){
   if(c.attrs.some(a=>a.name===key))categories[key]=label;
 }
 const name=registered?.name||c.classDesc?.trim().split(/\r?\n/)[0]||type;
 return {type,name,key:keys[0].name,...locations(c,registered,warnings),
   ...Object.keys(categories).length?{categories}:{}};
}

function focusFor(question,sources,profile,warnings){
 const terms=Object.fromEntries(sources.map(s=>[s.type,[...new Set([
   ...(profile.focus?.terms[s.type]??[]),s.name,s.type
 ])]]));
 const mentioned=sources.filter(s=>terms[s.type].some(t=>question.includes(t)));
 const spatial=sources.filter(s=>s.x||s.geometry);
 const picked=spatial.filter(s=>mentioned.includes(s));
 const configured=spatial.find(s=>s.type===profile.focus?.anchor);
 const existing=profile.focus?.terms??{};
 const useProfile=mentioned.every(s=>Object.hasOwn(existing,s.type));
 const main=picked.length===1?picked[0]:!picked.length&&(useProfile&&configured?configured:spatial.length===1?spatial[0]:null);
 if(!main||!validId(main.type)||main.type==='map'){
   if(spatial.length>1)warnings.push('请明确主空间来源，或使用完整声明指定各图层');
   return;
 }
 return {...profile.focus,anchor:main.type,terms};
}

// A duplicate column cannot be disambiguated by its label or by its position.
// Keep that class out of both discovery and the schema used to load rows.
function usableClass(c,profile,question,warnings){
 if(c.attrs.some(a=>!a||typeof a.name!=='string'||!a.name||a.primaryKey!=null&&typeof a.primaryKey!=='boolean'))
   throw Error('本体字段声明不完整');
 if(new Set(c.attrs.map(a=>a.name)).size===c.attrs.length)return true;
 const message=c.className+' 本体字段重复，无法核实来源，请检查字段定义';
 if(profile.sources.some(s=>s.type===c.className)||
    [c.className,c.classDesc].some(t=>typeof t==='string'&&t.trim()&&question.includes(t.trim())))throw Error(message);
 warnings.push(message);
 return false;
}

export async function environment(api,root,question,includeMetrics,readArcInputs){
 const [current,profile]=await Promise.all([discover(api,includeMetrics),readProfile(root,api)]);
 const names=current.classes;
 const [reply,arcRows]=await Promise.all([
   names.length?api('/api/data-query/ontology/query/schema',{method:'POST',body:{classNames:names}}):{classes:[]},
   readArcInputs?.(names)
 ]);
 const raw=reply.data??reply;
 if(!Array.isArray(raw.classes)||!Array.isArray(raw.relationships??[])||
    raw.classes.some(c=>!names.includes(c.className)||!Array.isArray(c.attrs))||
    new Set(raw.classes.map(c=>c.className)).size!==raw.classes.length)throw Error('本体元数据不完整或越出可见范围');
 const warnings=[];
 const classes=raw.classes.filter(c=>usableClass(c,profile,question,warnings));
 const schema={classes,relationships:raw.relationships??[]};
 if(raw.classes.length!==names.length)warnings.push('部分来源缺少可读的元数据，未加入候选');
 const order=[...new Set([...profile.sources.map(s=>s.type),...names])];
 const sources=order.flatMap(t=>{
   const c=schema.classes.find(c=>c.className===t);
   return c?[sourceFor(c,profile.sources.find(s=>s.type===t),warnings)].filter(Boolean):[];
 });
 if(names.length&&!sources.some(s=>s.geometry||s.x&&s.y))
   warnings.push('未识别到兼有唯一主键和位置的本体来源。请核对主键、经纬度或 GeoJSON 字段，也可核对已发布指标的结果列。');
 const columns={},fields={};
 for(const {className,attrs} of schema.classes){
   if(Object.hasOwn(Object.prototype,className))continue;
   columns[className]=attrs.map(a=>a.name);
   fields[className]=attrs.map(({name,type,attrDesc,primaryKey})=>({name,type,label:attrDesc||name,primaryKey:!!primaryKey}));
 }
 const visible=t=>sources.some(s=>s.type===t)&&Object.hasOwn(columns,t);
 const predicates=profile.predicates.filter(p=>visible(p.type)&&columns[p.type].includes(p.field));
 if(profile.predicates.some(p=>!predicates.includes(p)&&[p.title,...p.terms??[]].some(t=>question.includes(t))))
   throw Error('所需高亮条件的来源或字段不可读，无法核验');
 const relations=checkedRelations(schema,profile,sources,warnings);
 const focus=focusFor(question,sources,profile,warnings);
 const independent=profile.independent?.filter(r=>visible(r.type)&&visible(r.via)&&columns[r.type].includes(r.time));
 const bindings={sources,relations,predicates,independent,focus,zones:profile.zones,
   requirements:profile.requirements??[],fields};
 const described=Object.fromEntries(Object.entries(fields).map(([type,items])=>{
   const s=sources.find(c=>c.type===type);
   const owner={...s,display:{labels:Object.fromEntries(items.map(f=>[f.name,f.label]))}};
   return [type,items.map(f=>{
     const displayName=fieldLabel(owner,f.name);
     return displayName===f.label?f:{...f,displayName};
   })];
 }));
 return {schema,bindings,arcRows,zones:profile.areas,current:{...current,fields:described,warnings:[...new Set(warnings)]}};
}
