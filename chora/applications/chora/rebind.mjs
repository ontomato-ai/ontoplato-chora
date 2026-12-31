import {plain,scoped} from '../../src/multi/model.mjs';
import {projectColumns} from '../../src/multi/source-columns.mjs';
import {portablePlan} from '../../portable/protocol.mjs';
import {suggest} from '../../portable/new-map.mjs';

const norm=v=>String(v??'').normalize('NFKC').toLowerCase().replace(/[\s_]/g,'');
const numeric=/^(integer|int|smallint|bigint|double|real|numeric|float|long|decimal|number)$/i;
const unit=v=>String(v??'').normalize('NFKC').match(/\(([^()]+)\)$/)?.[1];
const roleKeys=['x','y','key','geometry','time'];
const layerKeys=['x','y','targetX','targetY','geometry','key','category','label','infoTitle','where','measure'];
const nodeKeys=['dimension','measure','device','period','track','series','rowKey','x','y','infoTitle','labelField','flagField','where'];
function change(o,keys,map){
 for(const k of keys)if(typeof o[k]==='string'&&o[k]&&o[k]!=='$count')o[k]=map(o[k],k);
 for(const k of ['displayColumns','infoFields'])if(o[k]){
   o[k]=JSON.stringify(JSON.parse(o[k]).map(v=>typeof v==='string'?map(v,k):{...v,field:map(v.field,k)}));
 }
}
function visit(p,id,map){
 const src=p.sources.find(s=>s.id===id);
 if(!src||src.kind!=='ontology'||p.analysisRecipe||src.workflow||p.maps.some(m=>m.focus?.source===id))
   throw Error('此来源含分析或固定对象定位，请先核对原始口径。');
 const derived=src.display.derived??[];
 const virtual=new Set(derived.map(d=>d.as));
 const physical=map;
 const local=(key,role)=>virtual.has(key)?key:physical(key,role);
 map=local;
 for(const r of p.relations.filter(r=>r.kind==='key')){
   if(r.from===id)change(r,['left'],physical);
   if(r.to===id)change(r,['right'],physical);
 }
 for(const owner of p.sources)for(const d of owner.display?.derived??[]){
   if(d.kind==='path'){
     if(owner.id===id)change(d,['field'],physical);
     let previous=owner.id;
     for(const step of d.path){
       if(previous===id)change(step,['field'],physical);
       if(step.source===id)change(step,['key'],physical);
       previous=step.source;
     }
   }else{
     if(owner.id===id)change(d,['field'],physical);
     if(d.source===id)change(d,['key'],physical);
   }
   if(d.source===id)change(d,['value'],(key)=>physical(key,
     ['path','rollup','parentValue'].includes(d.kind)?'measure':'value'));
 }
 for(const side of p.tracking?.sides??[])if(side.source===id){
   change(side,['key','join'],map);
   side.metrics=side.metrics.map(k=>map(k,'measure'));
 }
 change(src,roleKeys,map);
 for(const l of p.layers.filter(l=>l.source===id)){
   if(l.distanceBand)throw Error('请先核对空间范围和关联统计，不能自动更换来源。');
   change(l,layerKeys,map);
   if(l.metricFocus){
     change(l.metricFocus,['field'],map);
     for(const c of l.metricFocus.criteria??[])change(c,['field'],map);
   }
 }
 for(const n of p.nodes.filter(n=>n.source===id)){

   change(n,['where'],map);change(n.config,nodeKeys,map);
 }
 for(const layer of p.layers){
   if(layer.source===id&&layer.summary)change(layer.summary,['left'],physical);
   if(layer.summary?.source===id)change(layer.summary,['right','unique','time'],physical);
 }
 for(const node of p.nodes){
   const related=node.config.related;
   if(!related)continue;
   if(node.source===id)change(related,['key'],physical);
   if(related.source===id)change(related,['field'],physical);
 }
 return src;
}
export function requiredFields(plan,id){
 const roles=new Map();
 visit(plain(plan),id,(name,role)=>{
   if(!roles.has(name))roles.set(name,new Set());
   roles.get(name).add(role);return name;
 });
 return roles;
}
export function propose(plan,id,c){
 const s=plan.sources.find(v=>v.id===id),attrs=c.attrs;
 const keys=attrs.filter(a=>a.primaryKey);
 if(keys.length!==1)throw Error('新来源需要唯一主键。');
 return [...requiredFields(plan,id)].map(([key,roles])=>{
   const label=s.display.labels[key]||key;
   const axis=['x','y'].find(k=>s[k]===key);
   const number=axis||['measure','field','targetX','targetY','x','y'].some(k=>roles.has(k));
   const options=attrs.filter(a=>(s.key===key?!!a.primaryKey:!a.primaryKey)&&(!number||numeric.test(a.type))&&
     !(unit(label)&&unit(a.attrDesc)&&norm(unit(label))!==norm(unit(a.attrDesc))));
   const direct=options.filter(a=>a.name===key);
   const names=options.filter(a=>norm(a.attrDesc||a.name)===norm(label));
   const role=s.key===key?keys[0].name:axis?suggest(options,axis):'';
   const pick=role||direct[0]?.name||(names.length===1?names[0].name:'');
   const hit=options.find(a=>a.name===pick);
   const auto=hit&&(!unit(label)||norm(unit(hit.attrDesc))===norm(unit(label)))?pick:'';
   return {key,label,options,auto,reason:auto?role?'字段用途':direct.length?'同名字段':'业务名称':'请核对'};
 });
}
export function replaceSource(plan,id,c,bindings){
 const specs=propose(plan,id,c),used=new Set();
 for(const {key,label,options} of specs){
   const pick=bindings[key];
   if(!options.some(a=>a.name===pick)||used.has(pick))throw Error('请为「'+label+'」选择有效且不重复的字段。');
   used.add(pick);
 }
 if(plan.sources.some(s=>s.id!==id&&s.type===c.className))throw Error('此来源已在图中，请选择其他数据，避免重复绑定。');
 const p=plain(plan);
 const src=visit(p,id,key=>bindings[key]);
 src.type=c.className;src.name=c.classDesc||c.className;
 const labels=Object.fromEntries(c.attrs.map(a=>[a.name,a.attrDesc||a.name]));
 for(const d of src.display.derived??[]){
   if(Object.hasOwn(labels,d.as))throw Error('新来源字段与已有关联指标重名。');
   labels[d.as]=src.display.labels[d.as];
 }
 src.display={...src.display,labels};
 return portablePlan(p);
}

export function previewBindings(plan,data){
 const rows=projectColumns(plan,data);
 const result=scoped(plan,rows,[]);
 const checks=[];
 for(const source of plan.sources)for(const metric of source.display?.derived??[]){
   const total=rows[source.id]?.length??0;
   const linked=rows[source.id]?.filter(row=>row[metric.as]!=null).length??0;
   const names=[source.id,...(metric.path?.map(step=>step.source)??[metric.source]).filter(Boolean)]
     .map(id=>plan.sources.find(s=>s.id===id)?.name||id);
   checks.push({label:source.display.labels[metric.as],detail:names.join(' → ')+' · 关联取值 '+linked+' / '+total+' 条'+(metric.op?' · '+{AVG:'平均',SUM:'合计',MAX:'最高',MIN:'最低'}[metric.op]:''),warning:linked===0});
 }
 for(const node of plan.nodes){
   const filter=node.config.initialValue!=null||node.where;
   if(!filter&&!plan.filterBindings.some(v=>v.from===node.id))continue;
   const total=result[node.id]?.rows.length??0;
   const binding=plan.filterBindings.find(v=>v.from===node.id);
   const items=[...plan.layers,...plan.nodes];
   const dest=binding?.targets?.map(id=>items.find(v=>v.id===id)?.name||id);
   checks.push({label:node.name||node.id,detail:'预览范围 '+total+' 条'+(dest?.length?' · 联动至 '+dest.join('、'):''),warning:total===0});
 }
 return checks;
}
