// Use the source's business label, excluding the description after the comma.
export function comparisonName(sources,title=''){
 if(title.trim()&&!/^历史方案对比(?:（\d+）)?$/.test(title.trim()))return title.trim();
 const labels=sources.map(s=>s?.name?.split(/[，,]/)[0].trim()||s?.type).filter(Boolean);
 if(!labels.length)throw Error('无法识别对比对象，请先给地图命名。');
 const names=[...new Set(labels)].map(label=>label.slice(0,32).replace(/[\uD800-\uDBFF]$/,''));
 return names.join('与')+'方案对比';
}
