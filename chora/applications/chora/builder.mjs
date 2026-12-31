import {frames,avoidOverlap,updateFrames,materialize} from '../../src/multi/free-geometry.mjs';
import {checkPlan,plain,widgetKinds} from '../../src/multi/model.mjs';
import {checkLinks} from '../../src/multi/linkage.mjs';
import {sourceLabel,fieldLabel} from '../../src/business-labels.mjs';
import {placeNode} from './placement.mjs';

export const gallery={
 ChoraFormula:'数字指标',ChoraBar:'柱状图',ChoraPie:'饼图',ChoraCategory:'分类排行',
 ChoraTable:'明细表',ChoraCategoryControl:'分类筛选',ChoraTextControl:'搜索框'
};
const technical=value=>!value||/^[_a-z][\w.:-]*$/i.test(value);
export function objects(p,data){
 return p.sources.flatMap((source,i)=>{
   const rows=data[source.id];
   if(source.kind==='tile'||!rows?.length)return [];
   const alias=p.layers.find(l=>l.source===source.id&&!technical(l.name))?.name;
   const title=sourceLabel(source);
   const name=technical(title)?alias||'地图对象 '+(i+1):title;
   const fields=[];
   for(const key of Object.keys(source.display?.labels??{})){
     const label=fieldLabel(source,key);
     if(technical(label)||[source.x,source.y,source.geometry].includes(key))continue;
     const values=rows.map(r=>r[key]).filter(v=>v!=null&&v!=='');
     if(!values.length||!values.every(v=>['number','string','boolean'].includes(typeof v)))continue;
     const numeric=key!==source.key&&rows.every(r=>r[key]==null||Number.isFinite(r[key]));
     fields.push({key,label,numeric});
   }
   return [{id:source.id,name,fields}];
 });
}

export function newWidget(item,type,{dimension,measure},id){
 if(!item||!Object.hasOwn(gallery,type))throw Error('请选择要展示的内容。');
 const config={};
 let title=item.name;
 if(!['ChoraTable','ChoraFormula'].includes(type)){
   const group=item.fields.find(f=>f.key===dimension);
   if(!group)throw Error('请选择一个可用的分类或搜索项。');
   config.dimension=group.key;
   title=group.label;
 }
 if(['ChoraFormula','ChoraBar','ChoraPie','ChoraCategory'].includes(type)){
   const metric=item.fields.find(f=>f.key===measure&&f.numeric);
   if(measure&&!metric)throw Error('当前选择不能求和，请重新选择。');
   if(metric)config.measure=measure;
   config.operation=metric?'SUM':'COUNT';
   title=(type==='ChoraFormula'?'':'按'+title+' · ')+(metric?metric.label+'合计':item.name+'数量');
 }
 if(type==='ChoraTable')title+='明细';
 if(type==='ChoraTextControl')title='搜索'+title;
 const side=type==='ChoraTable'?'bottom':['ChoraBar','ChoraPie','ChoraCategory'].includes(type)?'right':'top';
 return {id,name:title,component:type,config,source:item.id,side};
}
export function insert(p,node,to,before){
 const candidate=plain(p);
 candidate.nodes.push(node);
 if(to)candidate.nodes=placeNode(candidate,node.id,to,before);
 checkPlan(candidate);
 checkLinks(candidate);
 return candidate.nodes.map(n=>n.id===node.id?n:p.nodes.find(v=>v.id===n.id));
}
export function duplicate(node,id){
 const copy=plain(node);
 copy.name=(node.name||widgetKinds[node.component])+' 副本';
 copy.id=id;
 if(['primary','split'].includes(copy.layout))delete copy.layout;
 return copy;
}

export function placedPlan(p,node,box,avoid=true){
 const plan=plain(p);
 materialize(plan);
 plan.nodes=insert(plan,{...node,freeBox:box});
 const edits=new Map([[node.id,box]]);
 updateFrames(plan,avoid?avoidOverlap(frames(p),edits):edits);
 checkPlan(plan);checkLinks(plan);
 return plan;
}
