import {h} from 'vue';
import {toolLabel} from '../../src/multi/tool-icons.mjs';
import {keySelector} from '../../src/multi/model.mjs';
import {canonical} from '../../src/multi/contract.mjs';
import {candidatePlan,ruleFor} from './rules.mjs';
import {validateConnections} from '../../geo-agent/selection.mjs';

const statistics=new Set(['ChoraFormula','ChoraComparativeFormula','ChoraCategory','ChoraBar',
 'ChoraPie','ChoraTimeSeries','ChoraHistogram','ChoraScatterPlot','ChoraComparativeCategory','ChoraComparativePie']);
const modes={global:'只看选区',targets:'只更新统计',highlight:'突出选区',view:'自由圈选'};
function belongsTo(p,node,id){
 if(p.maps.length===1)return true;
 const owners=new Set();
 const bind=layer=>{if(layer)owners.add(layer.map)};
 bind(p.layers.find(l=>l.id===node.config?.targetLayer));
 for(const n of p.nodes.filter(keySelector)){
   const rule=p.filterBindings.find(b=>b.from===n.id);
   if(rule?.scope!=='targets'||!rule.targets.includes(node.id))continue;
   for(const l of p.layers)if(rule.targets.includes(l.id))bind(l);
 }
 if(!owners.size&&node.panel){
   for(const n of p.nodes.filter(n=>n.panel===node.panel&&keySelector(n))){
     const rule=p.filterBindings.find(b=>b.from===n.id);
     if(rule?.scope==='targets')for(const l of p.layers)if(rule.targets.includes(l.id))bind(l);
   }
 }
 if(!owners.size)for(const l of p.layers)if(l.source===node.source)bind(l);
 return owners.size===1&&owners.has(id);
}
export function targetsFor(p,id){
 return p.nodes.filter(n=>{
   if(!statistics.has(canonical(n.component))||!belongsTo(p,n,id))return false;
   try{
     validateConnections({...p,links:[],filterBindings:[{from:id,targets:[n.id]}]});
     return true;
   }catch{return false}
 }).map(n=>n.id);
}
function localItems(p,id,targets){
 return [...p.layers.filter(l=>l.map===id).map(l=>l.id),...targets];
}
function mode(p,rule,targets){
 const matches=ids=>ids.length===rule.targets.length&&ids.every(id=>rule.targets.includes(id));
 if(rule.scope==='targets'){
   if(matches(targets))return 'targets';
   if(p.maps.length>1&&matches(localItems(p,rule.from,targets)))return 'global';
   return 'custom';
 }
 if(rule.scope==='global'&&p.maps.length>1)return 'custom';
 return Object.hasOwn(modes,rule.scope)?rule.scope:'custom';
}
export function choose(s,id,scope){
 if(!Object.hasOwn(modes,scope))throw Error('请选择圈选联动方式。');
 const rule={from:id,scope};
 const targets=targetsFor(s.p,id);
 if(scope==='targets')rule.targets=targets;
 if(scope==='global'&&s.p.maps.length>1){
   rule.scope='targets';
   rule.targets=localItems(s.p,id,targets);
 }
 const plan=candidatePlan(s.p,rule);
 if(s.edit.value&&!s.adapters.readOnly){
   s.p.filterBindings=plan.filterBindings;
 }else if(mode(s.p,ruleFor(s.p,id),targets)===scope)s.localRules.delete(id);
 else s.localRules.set(id,rule);
}
export function currentLink(s,id){
 const editing=!!s.edit?.value&&!s.adapters?.readOnly;
 const local=editing?null:s.localRules?.get(id);
 const targets=targetsFor(s.p,id);
 const rule=local||ruleFor(s.p,id);
 const current=mode(s.p,rule,targets);
 return {editing,local,targets,current,rule,label:modes[current]??'自定义'};
}
export function quickLink(s,id){
 const {editing,local,targets,current}=currentLink(s,id);
 const label=editing?'默认联动':local?'临时联动':'圈选联动';
 const name=s.p.maps.length>1?(s.p.maps.find(m=>m.id===id)?.name||id)+' · ':'';
 const hint=editing?'保存草稿后保留此默认方式，重新发布后生效':'仅本页生效，重新打开恢复地图默认方式';
 return h('span',{class:'ce-quick-link','data-quick-map':id,key:'quick-'+id},[
   h('label',{title:hint},[h('span',{title:name+label},name+label),h('select',{'aria-label':name+label,value:current,onChange:e=>{
     try{choose(s,id,e.target.value);s.message.value=''}
     catch(error){e.target.value=current;s.message.value=error.message}
   }},[
     current==='custom'?h('option',{value:'custom',disabled:true},'自定义'):null,
     ...Object.entries(modes).map(([value,text])=>{
       const empty=value==='targets'&&!targets.length;
       return h('option',{value,disabled:empty},empty?text+'（无关联统计）':text);
     })
   ])]),
   local?h('button',{type:'button',title:'恢复默认','aria-label':'恢复默认',onClick:()=>s.localRules.delete(id)},name?toolLabel('reset','恢复默认'):'恢复默认'):null
 ]);
}
