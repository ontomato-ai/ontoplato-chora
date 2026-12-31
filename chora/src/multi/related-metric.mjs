import {aggregations} from './criteria.mjs';

export function relatedMetric(plan,owner,rows,spec){
 const other=plan.sources.find(s=>s.id===spec.source);
 const detail=spec.kind==='rollup';
 const parent=detail?owner:other,child=detail?other:owner;
 const foreign=detail?spec.key:spec.field;
 if(!other||parent.key!==(detail?spec.field:spec.key)||
    !Object.hasOwn(other.display.labels,spec.value)||!Object.hasOwn(child.display.labels,foreign)||
    !plan.relations.some(r=>r.kind==='key'&&(
      r.from===parent.id&&r.left===parent.key&&r.to===child.id&&r.right===foreign||
      r.direction==='both'&&r.to===parent.id&&r.right===parent.key&&r.from===child.id&&r.left===foreign)))
   throw Error('未找到可核验的主外键关系，请检查数据来源。');
 if(detail&&!Object.hasOwn(aggregations,spec.op))throw Error('请选择明细的汇总方式。');
 const seen=new Set(),groups=new Map();
 for(const row of rows[other.id]??[]){
   const id=row[other.key],key=row[spec.key],value=row[spec.value];
   if(id==null||seen.has(id))throw Error('关联来源主键为空或重复，无法汇总。');
   seen.add(id);
   if(key==null||value==null)continue;
   if(!Number.isFinite(value))throw Error('关联指标不是可用数值，请核对字段类型。');
   const group=groups.get(key)??{n:0,sum:0,min:value,max:value};
   group.n++;group.sum+=value;
   group.min=Math.min(group.min,value);group.max=Math.max(group.max,value);
   groups.set(key,group);
 }
 return key=>{
   const g=groups.get(key);
   if(!g)return null;
   const value=spec.op==='MIN'?g.min:spec.op==='MAX'?g.max:spec.op==='AVG'?g.sum/g.n:g.sum;
   if(!Number.isFinite(value))throw Error('关联汇总超出数值范围。');
   return value;
 };
}
