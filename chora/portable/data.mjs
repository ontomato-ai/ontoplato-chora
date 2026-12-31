import {readCombined} from '../geo-agent/combined-map.mjs';
import {comparisonRows,virtualComparisonField} from '../src/multi/scheme-comparison.mjs';
import {replayResult} from './result.mjs';
import {typedValue} from './sdk-fields.mjs';
import {checkedRelations} from '../geo-agent/relations.mjs';
import {loadMapSources,verifiedEdges} from '../geo-agent/sources.mjs';
import {deliveryData} from '../geo-agent/delivery.mjs';
import {validateSelection} from '../geo-agent/selection.mjs';
import {sameConfig} from '../src/spatial-assets.mjs';
import {bindings,portablePlan} from './protocol.mjs';
import {checkedRows} from '../src/multi/data.mjs';
import {readRows} from '../src/read-rows.mjs';
import {checkFields} from './field-check.mjs';

async function schemaFor(api,plan){
 const classNames=[...new Set(plan.sources.map(s=>s.type))];
 const result=await api('/api/data-query/ontology/query/schema',{method:'POST',body:{classNames}});
 const schema=result.data??result;
 if(!Array.isArray(schema.classes)||schema.classes.length!==classNames.length)throw Error('数据来源不可读或已变化。');
 for(const s of plan.sources){
   const attrs=schema.classes.find(c=>c.className===s.type)?.attrs;
   if(!attrs||new Set(attrs.map(a=>a.name)).size!==attrs.length||
      !sameConfig(attrs.filter(a=>a.primaryKey===true).map(a=>a.name),[s.key]))
     throw Error('无法确认唯一主键与字段，请重新生成地图。');
 }
 for(const s of plan.sources){
   const attrs=schema.classes.find(c=>c.className===s.type).attrs;
   for(const d of s.display?.derived??[]){
     if(!['parentValue','rollup','path'].includes(d.kind))continue;
     const other=plan.sources.find(v=>v.id===d.source);
     const field=schema.classes.find(c=>c.className===other?.type)?.attrs.find(a=>a.name===d.value);
     if(!field||!Object.hasOwn(other.display.labels,d.value)||attrs.some(a=>a.name===d.as)||
        !/^(?:integer|int|smallint|bigint|double|real|numeric|float|long|decimal|number)$/i.test(field.type))
       throw Error('关联数值字段已变更或不可用，请检查来源。');
   }
 }
 const relations=checkedRelations({...schema,relationships:schema.relationships??[]},{relations:[]},plan.sources,[]);
 return {schema,rules:{sources:plan.sources,relations}};
}

export async function readMap(api,raw){
 const view=portablePlan(raw);
 if(view.choraLayers!==undefined)return readCombined(api,view);
 if(view.blankDraft)return {data:{},datasets:{}};
 const plan=view.analysisRecipe?.base??view;
 const {schema,rules}=await schemaFor(api,plan);
 const loaded=await loadMapSources(api,plan,rules,schema);
 if(loaded.sources.length!==plan.sources.length)throw Error('数据读取不完整。'+loaded.warnings.join('，'));
 checkFields(plan,loaded);
 verifiedEdges(plan,loaded,rules);
 if(view.analysisRecipe)return replayResult(view,plan.maps.some(m=>m.focus)?deliveryData(plan,loaded):loaded);
 const delivered=deliveryData(plan,loaded);
 validateSelection({...plan,nodes:plan.nodes.filter(n=>!n.config.related)},plan,comparisonRows(plan,delivered.data));
 return delivered;
}

// Published entries use the viewer’s bound SDK ports. Never fetch a session
// artifact or fall back to the creator’s data when an SDK read is refused.
export async function publishedRows(member,view,signal,api){
 if(view.choraLayers!==undefined)throw Error('联合地图请从地理工作区的正式地图入口打开。');
 const plan=view.analysisRecipe?.base??view;
 if(!sameConfig(member.projection.data,bindings(plan)))throw Error('正式地图端口不匹配。');
 const {schema,rules}=await schemaFor(api,plan);
 const data={},datasets={};
 for(const s of plan.sources){
   const records=await readRows(async params=>{
     signal.throwIfAborted();
     const r=await member.data.read(s.id,params);
     signal.throwIfAborted();
     if(r.status==='empty')return {rows:[],total:0};
     if(r.status!=='ready'||!Array.isArray(r.value?.rows))throw Error('请核对当前账号的本体读取权限。');
     return r.value;
   });
   const fields=Object.keys(s.display.labels).filter(k=>!s.display.derived?.some(d=>d.as===k)&&!virtualComparisonField(plan,s,k));
   const types=new Map(schema.classes.find(c=>c.className===s.type).attrs.map(a=>[a.name,a.type?.toLowerCase()]));
   if(fields.some(key=>!types.has(key)))throw Error('本体字段已变化，请重新核对。');
   data[s.id]=checkedRows(records.map(row=>Object.fromEntries(fields.map(k=>{
     if(k===s.key)return [k,typedValue(row.fields?.[k]??row.primaryKey,types.get(k))];
     if(!Object.hasOwn(row.fields??{},k))throw Error('本体字段不可读或已变化。');
     return [k,typedValue(row.fields[k],types.get(k))];
   }))),s);
   datasets[s.id]={columns:fields.map(key=>({key,label:s.display.labels[key]}))};
 }
 const loaded={data,datasets,sources:plan.sources,warnings:[]};
 if(plan.sources.some(s=>s.display?.derived?.some(d=>['rollup','parentValue','path'].includes(d.kind))))verifiedEdges(plan,loaded,rules);
 if(view.analysisRecipe)return replayResult(view,plan.maps.some(m=>m.focus)?deliveryData(plan,loaded):loaded);
 return deliveryData(plan,loaded);
}
