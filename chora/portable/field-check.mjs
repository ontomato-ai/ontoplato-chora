import {virtualComparisonField} from '../src/multi/scheme-comparison.mjs';

function sourceFields(source,loaded){
 const fields=loaded.sources.find(item=>item.id===source.id)?.display.labels;
 if(!fields)throw Error('数据源不完整，请核对读取权限。');
 return {fields,derived:new Set((source.display.derived??[]).map(item=>item.as))};
}

export function checkFields(plan,loaded){
 for(const source of plan.sources){
   const {fields,derived}=sourceFields(source,loaded);
   const valid=key=>Object.hasOwn(fields,key)||virtualComparisonField(plan,source,key);
   for(const key of Object.keys(source.display.labels))
     if(!valid(key)&&!derived.has(key))throw Error('来源字段已变更，请重新生成地图。');
   for(const layer of plan.layers.filter(item=>item.source===source.id)){
     const keys=['x','y','geometry','key','category','label','infoTitle','where'];
     if(!layer.aggregate)keys.push('measure');
     const bound=keys.map(key=>layer[key]);
     if(layer.infoFields)bound.push(...JSON.parse(layer.infoFields).map(field=>field.field));
     for(const key of bound)if(key&&key!=='$count'&&!valid(key)&&!derived.has(key))
       throw Error('图层使用了不可读字段，请检查绑定。');
     if(layer.aggregate&&layer.measure&&layer.measure!=='$count'){
       const aggregateSource=plan.sources.find(item=>item.id===layer.aggregate);
       if(!aggregateSource)throw Error('图层使用了不可读字段，请检查绑定。');
       const aggregateFields=sourceFields(aggregateSource,loaded);
       if(!Object.hasOwn(aggregateFields.fields,layer.measure)&&!aggregateFields.derived.has(layer.measure))
         throw Error('图层使用了不可读字段，请检查绑定。');
     }
   }
 }
}
