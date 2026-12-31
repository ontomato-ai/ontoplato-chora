import {splitTerms,metricMatch} from './criteria.mjs';
const aliases=[['月租','租金','每月租金','月租金'],['周边需求','新增覆盖需求','需求'],['客流量','客流']];
export const sceneOf=text=>/监控|巡检|值班/.test(text)?'监控':/经营分析|运营分析|经营复盘/.test(text)?'分析':'汇报';
export const briefTerms=splitTerms;
export function bindTerms(terms,fields){
 const bound=terms.map((term,index)=>{
   if(term.prefix.endsWith('同指标')&&index)term={...term,prefix:terms[index-1].prefix};
   const matches=[];
   for(const item of fields){
     const {label}=item;
     const stem=label.split(' · ').at(-1).split(/[（(，,]/)[0].replace(/^模拟/,'');
     const group=aliases.find(g=>g.some(k=>stem.endsWith(k)))??[];
     const hit=metricMatch(term,item,[stem,...group]);
     if(hit)matches.push(hit);
   }
   matches.sort((a,b)=>b.size-a.size);
   if(matches.length&&matches[0].size!==matches[1]?.size)return matches[0];
 });
 if(bound.every(Boolean)&&new Set(bound.map(c=>c.field+':'+c.order)).size===terms.length)return bound;
}
export function criteriaFor(bound){
 return bound.map(({field,order,op,limit,baseline})=>({field,order,...op?{op,limit}:{},...baseline?{baseline}:{}}));
}
export function sceneWidgets(scene,source,name,criteria){
 const nodes=[];
 const add=(component,label,config)=>nodes.push({id:'brief'+nodes.length,source,component,name:label,config,side:'bottom'});
 const [first]=criteria;
 const label=c=>c.label.split(/[，,（(]/)[0];
 if(scene==='监控'){
   add('ChoraNumericControl',label(first)+'范围',{dimension:first.field});
   add('ChoraFormula','当前点位数',{operation:'COUNT'});
 }
 if(scene!=='监控')for(const c of scene==='分析'?criteria:[first])
   add('ChoraBar',label(c)+' · 按点位合计',{dimension:name,measure:c.field,operation:'SUM',mark:'horizontal'});
 if(scene!=='汇报')add('ChoraTable','点位明细',{});
 return nodes;
}
