import {neighbors} from '../src/multi/metric-path.mjs';
import {aggregations} from '../src/multi/criteria.mjs';
import {relationsFor,verifiedEdges} from './sources.mjs';
import {deliveryData} from './delivery.mjs';

const measures=(b,s)=>b.fields[s.type].filter(f=>![s.key,s.x,s.y].includes(f.name)&&/int|float|decimal|number|numeric|real|double|long/i.test(f.type));
export function availableMeasures(b,s,text=''){
 const chain=explicitPath(b,s,text);
 if(chain===null)return [];
 if(chain.length>1){
   const last=chain.at(-1).source;
   const target=b.sources.find(o=>o.type===last);
   return [...measures(b,s),...measures(b,target).map((f,i)=>{
     let name='linked_'+i;
     while(b.fields[s.type].some(a=>a.name===name))name+='_';
     return {name,ownerName:target.name,label:f.label,detail:chain.some(v=>v.many),
       link:{kind:'path',path:chain,source:last,field:s.key,value:f.name,as:name}};
   })];
 }

 const result=[...measures(b,s)];
 for(const {parent,child,via} of b.relations??[]){
   if(via||![parent.type,child.type].includes(s.type))continue;
   const detail=s.type===parent.type;
   const other=b.sources.find(v=>v.type===(detail?child.type:parent.type));
   if(!other||parent.field!==(detail?s:other).key)continue;
   for(const f of measures(b,other)){
     if(detail&&f.name===child.field)continue;
     let name='related_'+result.length;
     while(b.fields[s.type].some(a=>a.name===name)||result.some(a=>a.name===name))name+='_';
     result.push({name,ownerName:other.name,label:f.label,detail,link:{kind:detail?'rollup':'parentValue',source:other.type,
       field:detail?parent.field:child.field,key:detail?child.field:parent.field,value:f.name,as:name}});
   }
 }
 return result;
}
export function enrichBrief(match,loaded,b){
 const criteria=match.criteria.filter((c,i,cs)=>c.link&&cs.findIndex(v=>v.field===c.field)===i);
 if(!criteria.length)return loaded;
 if(loaded.warnings.length)throw Error('关联来源读取不完整，已停止组合。');
 const sources=structuredClone(loaded.sources),root=sources.find(s=>s.type===match.s.type);
 const relations=relationsFor(loaded,b,{allRecords:[]});
 const p={sources,relations,layers:[],maps:[]};
 verifiedEdges(p,loaded,b);
 root.display.derived=criteria.map(c=>c.link);
 for(const c of criteria){
   const other=sources.find(s=>s.id===c.link.source);
   if(!other||Object.hasOwn(root.display.labels,c.field))throw Error('关联来源或字段已变化。');
   c.label=other.name+' · '+(aggregations[c.link.op]??'')+c.label;
   root.display.labels[c.field]=c.label;
 }
 return deliveryData(p,{...loaded,sources});
}

function explicitPath(b,s,text){
 const segment=text.match(/(?:通过|经由|沿着|沿)([^，。；,]{2,100})/u)?.[1];
 if(!segment)return [];
 const names=segment.split(/(?:再)?(?:关联到|关联|连接到|连接|到|→|再经由|再通过)/u).map(v=>v.trim());
 if(names.length<2)return [];
 const visited=[s.type],steps=[];
 for(const name of names){
   const options=neighbors(b,visited).filter(step=>b.sources.some(t=>t.type===step.source&&t.name===name));
   if(options.length!==1)return null;
   steps.push(options[0]);visited.push(options[0].source);
 }
 return steps;
}
