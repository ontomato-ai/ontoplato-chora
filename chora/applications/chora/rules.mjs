import {applies,checkPlan,keySelector,members,plain,scoped,tiles} from '../../src/multi/model.mjs';
import {checkLinks} from '../../src/multi/linkage.mjs';
import {validateConnections} from '../../geo-agent/selection.mjs';
import {itemLabel} from '../../src/business-labels.mjs';

export const scopes={global:'所有关联内容',targets:'指定图层和组件',source:'同一数据源',self:'仅当前图层',highlight:'仅高亮关联图层',view:'不联动'};
export function titleOf(p,a){
 if(p.maps.includes(a))return a.name||a.id;
 const name=itemLabel(p.sources.find(v=>v.id===a.source),a)||a.name||a.id;
 const map=p.maps.find(m=>m.id===a.map);
 return map&&p.maps.length>1?(map.name||map.id)+' · '+name:name;
}
export function origins(p){
 return [...p.maps,...p.layers.filter(l=>!tiles(l.type)&&l.action!=='view'&&l.click!==false),
   ...p.nodes.filter(n=>!['ChoraFormula','Formula','ChoraInfoCard','ChoraComparativeFormula'].includes(n.component))];
}
export function ruleFor(p,from){
 const rule=p.filterBindings.find(r=>r.from===from);
 return {from,scope:rule?.scope??'global',targets:[...rule?.targets??[]]};
}
export function affected(p,rule){
 const trigger=origins(p).find(t=>t.id===rule.from);
 if(!trigger)return [];
 return members(p).filter(t=>{
   if(!t.type&&t.id===rule.from||rule.scope==='highlight'&&!t.type)return false;
   if(rule.scope==='highlight'&&p.maps.length>1&&p.maps.includes(trigger)&&t.map!==trigger.id)return false;
   if(!applies({...rule,source:trigger.source},t,rule.from))return false;
   if(trigger.source===t.source)return true;
   if(p.maps.includes(trigger)&&rule.scope!=='targets'&&p.sources.some(s=>s.id===t.source&&(s.geometry||s.x&&s.y)))return true;
   try{validateConnections({...p,links:[],filterBindings:[{from:rule.from,targets:[t.id]}]});return true}
   catch{return false}
 });
}
export function candidatePlan(p,rule){
 const trigger=origins(p).find(t=>t.id===rule.from);
 if(!trigger)throw Error('请选择可触发联动的地图、图层或组件。');
 if(rule.scope==='self'&&!trigger.type)throw Error('仅图层支持只筛选自身。');
 const next={from:rule.from,scope:rule.scope};
 if(rule.scope==='targets'){
   if(!rule.targets.length)throw Error('请至少选择一个响应目标。');
   if(new Set(rule.targets).size!==rule.targets.length||!trigger.type&&rule.targets.includes(trigger.id))throw Error('请选择不同的响应目标。');
   next.targets=[...rule.targets];
 }
 const plan=plain(p);
 const index=plan.filterBindings.findIndex(b=>b.from===rule.from);
 if(index<0)plan.filterBindings.push(next);else plan.filterBindings[index]=next;
 checkPlan(plan);checkLinks(plan);validateConnections(plan);
 if(keySelector(trigger)&&p.maps.length>1){
   const peers=p.nodes.filter(n=>keySelector(n)&&n.id!==rule.from).map(n=>ruleFor(p,n.id));
   if(peers.length&&(next.scope!=='targets'||peers.some(b=>b.targets.some(id=>next.targets.includes(id)))))
     throw Error('对比方案的目标必须分开，请为当前方案指定独立目标。');
 }
 return plan;
}
export function previewRows(s,plan){
 const filters=[...s.filters.values()];
 const after=scoped(plan,s.data.value,filters);
 return members(s.p).map(t=>({name:titleOf(s.p,t),before:s.views.value[t.id].rows.length,
   after:after[t.id].rows.length,marked:t.type&&after[t.id].highlight?
     after[t.id].rows.filter(row=>after[t.id].highlight.has(row)).length:undefined}));
}
const norm=text=>text.replace(/[\s「」“”]/g,'');
function identify(p,items,name){
 const matches=items.filter(n=>[n.name,titleOf(p,n)].some(label=>label&&norm(label)===norm(name)));
 if(matches.length!==1)throw Error('无法唯一匹配“'+name+'”，请用完整名称或手动选择。');
 return matches[0];
}
export function describeRule(p,text){
 const value=norm(text).replace(/。$/,'').replace(/^(请|帮我|我)/,'');
 const match=value.match(/^(.+?)(?:时|后|的时候|[，,])+(?:[，,])?(只更新|只联动|只筛选|联动|仅更新|只高亮关联图层|只高亮|不联动|恢复默认|全局联动)(.*)$/);
 if(!match)throw Error('试试“框选时只更新配送流向数”，请使用页面中的完整名称。');
 const [,subject,verb,raw]=match;
 let from;
 if(/^(在)?地图(上)?(框选|圈选)$|^(框选|圈选)(地图)?$/.test(subject)&&p.maps.length===1)from=p.maps[0];
 else if(/(框选|圈选)/.test(subject))from=identify(p,p.maps,subject.replace(/框选|圈选/,''));
 else from=identify(p,origins(p),subject.replace(/^(点击|选择|切换)/,''));
 const scope=({'不联动':'view','只高亮':'highlight','只高亮关联图层':'highlight','恢复默认':'global','全局联动':'global'})[verb]??'targets';
 if(scope!=='targets'&&raw)throw Error('此方式不支持附加条件，请检查操作或手动选择。');
 const names=raw.replace(/[，,]其他(组件|图层|内容)?(不变|保持不变|不要变化)$/,'');
 const items=members(p);
 const single=items.some(n=>[n.name,titleOf(p,n)].some(label=>label&&norm(label)===names));
 const targets=scope==='targets'?(single?[names]:names.split(/和|、|以及|[，,]/)).map(name=>identify(p,items,name.replace(/^(下面的|上面的)/,'')).id):[];
 const rule={from:from.id,scope,targets};
 candidatePlan(p,rule);
 return rule;
}
