import {encodeSteps} from '../src/analysis/definition.mjs';
import {analysisPlan,analysisNames,extraMapOps} from '../geo-agent/result-map.mjs';
import {validateSelection} from '../geo-agent/selection.mjs';
import {sameConfig} from '../src/spatial-assets.mjs';

const keys=new Set('op from to ids targetIds a b center geometry radius measure resolution minPoints limit start end startField endField secondsField bothField bidirectional cost seconds stops returnToStart includeGeometry'.split(' '));
const scalar=x=>typeof x==='string'||Number.isFinite(x)||typeof x==='boolean';
function parameter(key,value){
 if(!keys.has(key))return false;
 if(key==='geometry')return value&&typeof value.type==='string'&&Array.isArray(value.coordinates)&&
   Object.keys(value).every(k=>['type','coordinates'].includes(k))&&value.coordinates.flat(Infinity).every(Number.isFinite);
 if(['ids','targetIds','stops','center','a','b'].includes(key))return Array.isArray(value)&&value.every(scalar);
 return scalar(value);
}
export function checkRecipe(plan,validateBase){
 const recipe=plan.analysisRecipe;
 const {base,query}=recipe??{};
 if(recipe?.version!==1||Object.keys(recipe).length!==3||!base||'analysisRecipe' in base||
   !query||!Object.hasOwn(analysisNames,query.op)||(!extraMapOps.includes(query.op)&&!Object.entries(query).every(([k,v])=>parameter(k,v))))
   throw Error('分析版本或参数无效，请重新生成结果。');
 if(extraMapOps.includes(query.op)){
   encodeSteps([query]);
   const required={concave:['maxEdge'],simplify:['tolerance'],hierarchy:['grid','resolution','gridAction']}[query.op];
   if(required.some(k=>query[k]===undefined)||Object.keys(query).length!==required.length+2)
     throw Error('分析版本或参数无效，请重新生成结果。');
 }
 validateBase(base);
 const has=id=>base.sources.some(s=>s.id===id);
 if((query.op!=='distance'&&!has(query.from))||(query.to!==undefined&&!has(query.to)))
   throw Error('分析来源与底图不一致。');
 const [source]=plan.sources;
 if(plan.sources.length!==1||source.id!=='result'||source.kind!=='snapshot'||source.key!=='rowId'||
   source.geometry!=='geometry'||source.name!==analysisNames[query.op]||!source.display?.labels||
   Object.keys(source).some(k=>!['name','kind','key','id','geometry','display'].includes(k))||
   source.display.derived||plan.relations.length)throw Error('分析结果来源无效。');
}
export function resultTitle(base,query){
 const title=base.title.replace(/(?:[ ·-]*底图)$/u,'').trim();
 const op=query.op==='isochrone'?query.seconds+' 秒可达分析':analysisNames[query.op];
 return title&&title!==op?title+' · '+op:op;
}
export function replayResult(plan,loaded){
 const next=analysisPlan(loaded,plan.analysisRecipe.query);
 if(!sameConfig(next.sources,plan.sources))throw Error('计算字段已变化，请重新生成分析。');
 const data={result:next.datasets.result.rows};
 validateSelection(plan,plan,data);
 return {data,datasets:next.datasets,sources:plan.sources,warnings:loaded.warnings};
}
