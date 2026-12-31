// All defaults are the 2026-12-15 demonstration presets. An explicit value takes precedence.
const unique=values=>[...new Set(values)];
function distances(q){
 const values=[];
 for(const m of q.replace(/(^|[^\d])([1-9]),(\d{3})(?=\s*(?:米|m\b))/gi,'$1$2$3').matchAll(/(\d+(?:\.\d+)?(?:\s*(?:、|,|和|及|或|\/|与)\s*\d+(?:\.\d+)?)*)\s*(公里|千米|米|km|m(?![a-z0-9]))/gi)){
  values.push(...m[1].split(/\s*(?:、|,|和|及|或|\/|与)\s*/).map(x=>Number(x)*(/^(公里|千米|km)$/i.test(m[2])?1000:1)));
 }
 return unique(values);
}
function radiusOptions(text,n){
 const user=distances(text);
 const defaults=[500,800,1000];
 if(![2,3,5,11,15,16,19,20,21,22,24,30,52,54,59,60].includes(n))return {radii:defaults,selected:1};
 if(/[-−负]\s*\d+(?:\.\d+)?\s*(?:公里|千米|米|km|m\b)/i.test(text)||user.some(v=>!Number.isInteger(v)||v<1||v>5000)||user.length>6)
  throw Error('请提供 1 至 5000 米的整数半径，最多同时比较 6 档。');
 if(n===30&&user.some(v=>v!==1000))throw Error('当前贪心选址示例使用 1000 米，请改用普通计算调整选址距离。');
 if([15,16,52].includes(n)&&user.some(v=>v!==800))throw Error('当前预算组合演示使用 800 米，请改用普通分析处理其他半径。');
 const radii=(user.length>1?user:unique([...user,...defaults])).sort((a,b)=>a-b);
 return {radii,selected:radii.indexOf(user.length===1?user[0]:radii.includes(800)?800:radii[0])};
}
export function preferences(profile,n,question){
 const q=question.normalize('NFKC');
 const {radii,selected}=radiusOptions(q,n);
 const period=['早高峰','平峰','晚高峰','夜间'].findIndex(s=>q.includes(s));
 const resolution=Number(q.match(/(?:分辨率|层级|级别)\s*(?:为|用|=)?\s*(\d+)/)?.[1]??q.match(/(\d+)\s*级(?!别)/)?.[1]??(n===7?16:8));
 if(([6,9,58].includes(n)&&![7,8,9].includes(resolution))||(n===7&&![14,16].includes(resolution)))throw Error('当前专题可用 H3 7 至 9 级或 Quadbin 14、16 级。');
 const nodes=unique([...q.matchAll(/\bN\d{4}\b/gi)].map(m=>m[0].toUpperCase()));
 const network={...profile.network};
 if([32,33,34,50].includes(n)&&nodes.length){
  if(n===34){if(nodes.length!==1)throw Error('请明确一个起点。');network.origin=nodes[0]}
  else if(n===33&&nodes.length>=2){network.start=nodes[0];network.stops=nodes.slice(1)}
  else if(nodes.length===2){[network.start,network.end]=nodes}
  else throw Error('请提供有效的起点、终点或途经点。');
 }
 const duration=Number(q.match(/(\d+)\s*分钟/)?.[1]??10);
 if(n===34&&![5,10,15].includes(duration))throw Error('当前可达专题的时间档为 5、10、15 分钟。');
 return {radii,selected,period:Math.max(0,period),minutes:[5,10,15],minuteIndex:[5,10,15].indexOf(duration),resolution,network};
}
