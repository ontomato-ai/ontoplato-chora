// Field probes describe eligible bindings, never a grant or evidence of a running feed.
export function movementOptions(source,rows,options,pairs){
 const times=new Set(pairs.map(p=>p.period));
 const batches=options.batches.filter(key=>!times.has(key));
 const capabilities=[];
 for(const batch of batches){
   const stamp=rows[0][batch];
   const series=pairs.filter(({period})=>rows.every(r=>Date.parse(r[period])<=Date.parse(stamp)));
   if(!series.length)continue;
   capabilities.push({batch,stamp,key:source.key,series});
 }
 return capabilities;
}
export function movementGuidance(sources,q){
 if(!/实时|持续更新|自动刷新|live\b/i.test(q))return '';
 const found=sources.some(s=>s.options?.currentTracks?.length);
 return (found?'发现批次和逐对象时间不同的 currentTracks 候选。':'尚未发现同时有独立批次和轨迹的来源。')+
   '优先选语义匹配的当前对象，查看批次时间和来源说明，单次快照不能证明持续采集。仅有历史时须明确说明。'+
   '需要实时追踪时用单一当前点层，view.live 取 batch。按需选择 flat 或 globe，勿用 voyage、track 或 follow 替代实时刷新。'+
   '回放用 ChoraPlayback，track 取对象主键，period、samples 取匹配的一对，view.observed 取 period。需要完整轨迹时优先核对 historyLinks，只有已验证关系才绑定 history。';
}
