import {h} from 'vue';
import {compareRows,numberText} from '../src/multi/attention.mjs';
import {operators} from '../src/multi/criteria.mjs';
import {sourceOf} from '../src/multi/model.mjs';
import {fieldLabel} from '../src/business-labels.mjs';

const choice=(label,value,options,update)=>h('select',{'aria-label':label,value,onChange:e=>update(e.target.value)},
 Object.entries(options).map(([value,text])=>h('option',{value},text)));
const btn=(name,click)=>h('button',{type:'button',onClick:click},name);
const defaults=field=>({field,order:'high'});
export function criteriaPanel(s,layer){
 const f=layer.metricFocus;
 const source=sourceOf(s.p,layer);
 const rows=s.data.value[source.id]??[];
 const fields=Object.fromEntries(Object.keys(source.display?.labels??{}).filter(key=>
   ![source.key,source.x,source.y,source.geometry,source.time].includes(key)&&
   rows.some(r=>Number.isFinite(r[key]))&&rows.every(r=>r[key]==null||Number.isFinite(r[key])))
   .map(k=>[k,fieldLabel(source,k)]));
 const criteria=f?.criteria??[];
 const spare=Object.keys(fields).find(k=>!criteria.some(c=>c.field===k));
 const visible=(s.rendered.value[layer.id]?.data??[]).map(d=>d.row);
 const result=compareRows(visible,criteria,f?.logic);
 function set(next,logic=f?.logic){
   if(typeof logic==='object'&&next.length!==criteria.length){
     s.adapters.studio.notice='请先将分组切换为全部或任一，再增减条件。';return;
   }
   if(!next.length){delete layer.metricFocus;return}
   const {field,order}=next[0];
   layer.metricFocus={field,order,theme:f?.theme??s.p.freeTheme??'blue',criteria:next,...logic==='any'||typeof logic==='object'&&next.length===criteria.length?{logic}:{}};
 }
 function group(c,i){
   const patch=next=>{
     if(criteria.some((v,j)=>j!==i&&v.field===next.field&&v.order===next.order)){
       s.adapters.studio.notice='同一指标已设置这个方向，请修改原条件。';return;
     }
     set(criteria.map((v,j)=>j===i?next:v));
   };
   const options=Object.fromEntries(Object.entries(fields).filter(([key])=>key===c.field||!criteria.some(v=>v.field===key)));
   const key=String(i+1),op=c.op??(c.order==='high'?'gt':'lt');
   const limit=result.limits[i];
   function setOp(next){
     patch({...c,order:next[0]==='g'?'high':'low',...c.op?{op:next}:{}});
   }
   function compareTo(mode){
     const base={field:c.field,order:c.order};
     patch(mode==='fixed'?{...base,op,limit}:mode==='mean'?{...base,baseline:'mean'}:base);
   }
   return h('div',{class:'cr-group',key:key},[
     h('div',[s.adapters.studio?.pickFields?.('指标 '+key,c.field,options,k=>patch(defaults(k)),s,source.id)??choice('指标 '+key,c.field,options,k=>patch(defaults(k))),btn('移除',()=>set(criteria.filter((v,j)=>j!==i)))]),
     h('div',[choice('比较方式 '+key,op,c.op?operators:{gt:'高于',lt:'低于'},setOp),
       choice('判断基准 '+key,c.op?'fixed':c.baseline??'median',{median:'中位数',mean:'平均值',...limit!=null?{fixed:'固定值'}:{}},compareTo)]),
     c.op?h('input',{type:'number',step:'any','aria-label':'标准值 '+key,value:c.limit,onChange:e=>{
       const input=e.target;
       if(Number.isFinite(input.valueAsNumber))patch({...c,limit:input.valueAsNumber});
       else{input.value=c.limit;s.adapters.studio.notice='请输入有效数值，原标准已保留'}
     }}):null,
     h('small',source.display.labels[c.field]+(limit!=null?' · 当前基准 '+numberText(limit):' · 暂无完整记录'))
   ]);
 }
 return h('div',{class:'cr-rules'},[
   s.adapters.studio?.metricTools?.({s,layer,source,fields,visible,result,set}),
   h('strong',criteria.length?'重点 '+result.hits.length+' / '+result.valid.length+' 个可比点位':'设置重点判断标准'),
   criteria.length>1?choice('条件组合',typeof f.logic==='object'?'group':f.logic??'all',{...typeof f.logic==='object'?{group:'按原分组判断'}:{},all:'同时满足全部条件',any:'满足任一条件'},logic=>set(criteria,logic)):null,
   ...criteria.map(group),
   spare&&criteria.length<4?btn('添加判断条件',()=>set([...criteria,defaults(!criteria.length&&fields[f?.field]?f.field:spare)])):null,
   h('small',!Object.keys(fields).length?'当前点位没有可读数值。':'按原字段单位输入。缺少任一指标的点位不参与比较。保存地图后保留标准。')
 ]);
}
