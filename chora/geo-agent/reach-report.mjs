export function reachSummary(rows){
 const nodes=new Map();
 let complete=0;
 for(const r of rows){
   nodes.set(r.from,r.startSeconds);
   if(r.arrivalSeconds!=null)nodes.set(r.to,r.arrivalSeconds);
   if(r.fraction===1)complete++;
 }
 return {nodes:[...nodes].sort((a,b)=>a[1]-b[1]),complete,partial:rows.length-complete};
}

// Keep the tool response bounded. Never provide a prefix as the complete list.
const maxReportChars=3000;
const simpleNode=id=>Number.isSafeInteger(id)||typeof id==='string'&&/^[\p{L}\p{N}_.-]+$/u.test(id);
export function reachReport(rows){
 const {nodes,complete,partial}=reachSummary(rows);
 const totals='可达节点 '+nodes.length+' 个，完整可达 '+complete+' 条，部分可达 '+partial+' 条（按方向统计）。';
 const summary=totals+'具体节点、耗时和方向请查看地图计算明细。';
 if(rows.length>maxReportChars||rows.some(r=>!simpleNode(r.from)||!simpleNode(r.to)))return summary;
 const full=[],parts=[];
 for(const r of rows){
   (r.fraction===1?full:parts).push(r.from+'→'+r.to);
 }
 const lines=[totals,'节点最短耗时（秒）为 '+nodes.map(([id,t])=>id+' '+t).join('、')+'。'];
 if(full.length)lines.push('完整可达的方向为 '+full.join('、')+'。');
 if(parts.length)lines.push('部分可达的方向为 '+parts.join('、')+'。');
 const text=lines.join('\n');
 return text.length<=maxReportChars?text:summary;
}
