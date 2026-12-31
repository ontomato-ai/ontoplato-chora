import {suggest} from '../../portable/new-map.mjs';
import {checkedRelations} from '../../geo-agent/relations.mjs';
import {sourceSchema} from './source-catalogue.mjs';

export async function readGraph(api,actor){
 const schema=await sourceSchema(api,actor);
 const sources=[],metrics={};
 for(const c of schema.classes){
   const attrs=c.attrs??[],keys=attrs.filter(a=>a.primaryKey);
   if(keys.length!==1||new Set(attrs.map(a=>a.name)).size!==attrs.length)continue;
   const type=c.className,key=keys[0].name;
   const x=suggest(attrs,'x'),y=suggest(attrs,'y');
   const labels=Object.fromEntries(attrs.map(a=>[a.name,a.attrDesc||a.name]));
   sources.push({kind:'ontology',type,id:type,name:c.classDesc||type,key,...x&&y?{x,y}:{},display:{labels}});
   metrics[type]=attrs.filter(a=>![x,y,key].includes(a.name)&&/^(integer|int|smallint|bigint|double|real|numeric|float|long|decimal|number)$/i.test(a.type));
 }
 const relations=checkedRelations({...schema,relationships:schema.relationships??[]},{relations:[]},sources,[]);
 return {sources,metrics,relations};
}
