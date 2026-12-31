import {requestedDays,dayOf} from './business-days.mjs';
const exact=(obj,keys)=>obj&&typeof obj==='object'&&!Array.isArray(obj)&&Object.keys(obj).every(k=>keys.includes(k));
const safeWord=w=>typeof w==='string'&&w.trim()===w&&!!w&&!/[\x00-\x1f]/.test(w);
const comparisons={
 present:()=>true,missing:()=>true,eq:(a,b)=>a===b,ne:(a,b)=>a!==b,gt:(a,b)=>a>b,gte:(a,b)=>a>=b,lt:(a,b)=>a<b,lte:(a,b)=>a<=b,
 contains:(a,b)=>a.includes(b),starts:(a,b)=>a.startsWith(b),ends:(a,b)=>a.endsWith(b)
};
function requireValue(ok){
 if(!ok)throw Error('请核对当前可用来源、字段和筛选条件');
}
export function condition(expr,fields,q,depth=0,replay=false){
 requireValue(depth<12);
 if(exact(expr,['all'])||exact(expr,['any'])){
   const terms=expr.all??expr.any;
   requireValue(Array.isArray(terms)&&terms.length>=2);
   const list=terms.map(term=>condition(term,fields,q,depth+1,replay));
   return row=>expr.all?list.every(fn=>fn(row)):list.some(fn=>fn(row));
 }
 requireValue(exact(expr,['field','op','value']));
 const {field,op,value}=expr;
 if(op==='day'){
   requireValue(safeWord(field)&&fields.has(field)&&typeof value==="string"&&(q||replay)&&requestedDays(q||value).includes(value));
   return row=>dayOf(row[field])===value;
 }
 requireValue(safeWord(field)&&typeof op==="string"&&fields.has(field)&&Object.hasOwn(comparisons,op));
 if(op==='present'||op==='missing'){
   requireValue(!Object.hasOwn(expr,'value')&&(!q||/缺失|不为空|非空|为空|有值/.test(q)));
   return row=>(row[field]!=null&&row[field]!=='')===(op==='present');
 }
 requireValue((safeWord(value)||Number.isFinite(value))&&(!q||(typeof value==='number'?(q.match(/-?\d+(?:\.\d+)?/g)??[]).some(v=>Number(v)===value):q.includes(value))));
 const stringOp=['contains','starts','ends'].includes(op);
 requireValue(!stringOp||typeof value==='string');
 if(!stringOp&&!['eq','ne'].includes(op)&&typeof value==='string')
   requireValue(/^\d{4}-\d\d-\d\d$/.test(value)&&new Date(value).toISOString().slice(0,10)===value);
 return row=>{
   const x=row[field];
   if(x==null)return false;
   requireValue(typeof x===typeof value&&(typeof x!=='number'||Number.isFinite(x)));
   return comparisons[op](x,value);
 };
}
