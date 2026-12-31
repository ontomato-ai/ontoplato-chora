// Only receipts returned by the current run are considered. Never reuse business rows.
import {createHash} from 'node:crypto';

function receipt(part){
 const text=typeof part==='string'?part:part?.text;
 if(typeof text!=='string')return;
 // The shell may append an exit status on a separate line to compact CLI JSON.
 const line=text.split('\n',1)[0];
 try{return JSON.parse(line)}catch{return undefined}
}
export function probeGuard(verb,args,prior){
 if(!['atlas','fields','catalog','components','design'].includes(verb))return {};
 const results=prior.flatMap(x=>Array.isArray(x)?x:[x]).map(receipt).filter(Boolean);
 if(results.some(x=>x.marker==='ExploreReady'))
   return {stop:'本轮地图已生成，直接使用已有结果答复，不要继续调用工具。'};
 if(verb==='design'){
   const failures=results.filter(x=>x.marker==='ExploreRejected');
   if(failures.length>=2)return {stop:'已达到一次纠错上限，请说明未完成原因。'};
   const key=createHash('sha256').update(args.join(' ')).digest('hex');
   if(failures.some(x=>x.rejectedPlan===key))
     return {stop:'相同方案已被拒绝，未重复执行。按上一条校验提示修正一次或说明缺口。'};
   return {key};
 }
 const key=createHash('sha256').update(JSON.stringify([verb,...new Set(args.slice().sort())])).digest('hex');
 if(results.some(x=>x.choraProbe===key)){
   const next=verb==='fields'?'使用已核对字段执行 design':'从已有目录选取来源核对 fields';
   return {stop:'本轮已完成相同查询。'+next+'，若依据不足只说明缺失信息。'};
 }
 return {key};
}

// A previous fields receipt can suppress a redundant scan, never grant a binding.
// Both design and replay still verify the relationship and field access afresh.
export function previousArchives(prior){
 const known=new Set();
 for(const item of prior.flat().map(receipt)){
   if(!item?.choraProbe||!Array.isArray(item.sources))continue;
   for(const source of item.sources){
     const candidates=source?.options?.histories;
     if(Array.isArray(candidates))for(const t of candidates)if(typeof t==='string')known.add(t);
   }
 }
 return known;
}
