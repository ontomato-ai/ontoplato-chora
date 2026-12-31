import {byId} from '../src/multi/model.mjs';

// The persisted renderer compares scalar values as text. Keep its existing
// contract, validate against readable columns and preserve 0 and false.
export function checkedCondition(item,source,rows){
 if(item.where===undefined&&item.equals===undefined)return;
 const {where,equals}=item;
 if(!where||typeof where!=='string'||!Object.hasOwn(source?.display?.labels??{},where)||
    Object.hasOwn(Object.prototype,where)||item.predicate)
    throw Error('固定条件须使用唯一可读字段，不能与 predicate 同用');
 if(!['string','boolean','number'].includes(typeof equals)||typeof equals==='number'&&!Number.isFinite(equals)||
    ['null','undefined'].includes(String(equals)))throw Error('固定条件 equals 需为可比较的标量');
 if(rows.some(r=>r[where]!=null&&!['string','number','boolean'].includes(typeof r[where])))
   throw Error('固定条件不能使用复合对象');
 return {where,equals:String(equals)};
}

export function checkConditions(p,data){
 for(const item of [...p.layers??[],...p.nodes??[]]){
   const result=checkedCondition(item,byId(p.sources,item.source),data[item.source]);
   if(result&&item.equals!==result.equals)throw Error('已有地图的固定条件 equals 应为字符串');
 }
}

export const sameCondition=(a,b)=>a.where===b.where&&a.equals===b.equals;

// Trim a single-source attachment only when every consumer has the same
// condition. A highlight over a base layer still needs its full context.
export function commonRows(p,data){
 if(p.sources.length!==1||p.sources[0].kind!=='ontology')return data;
 const items=[...p.layers??[],...p.nodes??[]],first=items[0];
 if(!first?.where||items.some(t=>!sameCondition(t,first)))return data;
 const id=p.sources[0].id;
 return {[id]:data[id].filter(row=>String(row[first.where])===first.equals)};
}
