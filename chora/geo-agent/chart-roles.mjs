// Match whole source names first. Residual mentions must still be respected.
const normalize=s=>s.normalize('NFKC').replace(/\s+/gu,'');
export function chartRoles(action,bindings){
 const {text,chart}=action;
 if(!['ChoraBar','ChoraPie'].includes(chart))return;
 const named=bindings.sources.filter(s=>s.name&&normalize(s.name).length>1&&text.includes(normalize(s.name)));
 const full=named.filter(s=>!named.some(other=>other!==s&&normalize(other.name)!==normalize(s.name)&&
   normalize(other.name).includes(normalize(s.name))&&!text.replaceAll(normalize(other.name),'').includes(normalize(s.name))));
 if(full.length!==1)return;
 const [source]=full;
 const rest=text.replaceAll(normalize(source.name),'');
 if(bindings.sources.some(s=>s!==source&&s.type&&rest.includes(s.type)))return;
 const fields=bindings.fields[source.type]??[];
 const terms=rest.split(/[,。;！!]/u).map(s=>s.replace(/(?:明细|清单|列表|表格).*$|(?:和|、)?(?:地点)?名称(?=明细|清单|列表|表格)/gu,''));
 const groups=terms.flatMap(s=>[...s.matchAll(/(?:按|根据)([^,，。]{1,24}?)(?:分组|分色|统计|画|做|看|展示|显示|比较|区分|汇总)/gu)].map(m=>m[1]));
 const labels=fields.map(f=>normalize(f.label||f.name));
 const explicit=groups.length===1?groups[0]:'';
 const category=fields.find(f=>f.name==='category'&&f.label==='类别');
 const onlyCategory=!groups.length&&category&&/类别|分类柱状图/.test(rest)&&
   !labels.some(label=>label!=='类别'&&label.length>1&&terms.some(t=>t.includes(label)));
 const dimension=explicit||(onlyCategory?'类别':'');
 if(!dimension||!labels.includes(dimension))return;
 if(terms.some(t=>/(?:和|与|、|及|以及)(?:名称|类别)(?:一起)?(?:画|做|分组|统计)/.test(t)))return;
 return {source,dimension};
}
