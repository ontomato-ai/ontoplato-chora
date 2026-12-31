// Build native widgets over authorized rows. Persist only bindings, never values.
const charts=new Set(['ChoraBar','ChoraPie','ChoraHistogram','ChoraCategory','ChoraTimeSeries','ChoraScatterPlot']);
const locating=new Set(['Point','Column','Polygon','Line','Arc','Choropleth']);
const sameScope=(a,b)=>a.source===b.source&&a.where===b.where&&a.equals===b.equals&&a.conditionLayer===b.conditionLayer;
const component=n=>n.component.replace(/^chora:/,'');
const hidden=/^(?:source_shape|geometry_json|geojson|geometry|geom|boundary|node_refs|\$row)$/i;

function columns(source){
 const labels=source.display.labels;
 const fields=Object.keys(labels).filter(k=>k!==source.geometry&&!hidden.test(k));
 const priority=k=>k==='name'?0:k===source.key?4:[source.x,source.y].includes(k)?3:1;
 return fields.sort((a,b)=>priority(a)-priority(b)).map(field=>({field,title:labels[field]||field}));
}

function chooseChart(s,rows,cols,layer){
 const values=k=>rows.map(r=>r[k]);
 const available=cols.map(c=>c.field).filter(k=>![s.key,s.x,s.y].includes(k));
 const numeric=k=>k&&available.includes(k)&&rows.length&&values(k).every(Number.isFinite);
 const label=k=>s.display.labels[k]||k;
 const category=[layer.category,...available].filter(k=>available.includes(k)&&k!==layer.where&&
   rows.length&&values(k).every(v=>typeof v==='string'&&v.trim()&&!/^https?:/.test(v)));
 const groups=category.map(k=>({k,n:new Set(values(k)).size})).filter(a=>a.n>1).sort((a,b)=>a.n-b.n);
 const group=groups.find(a=>a.n<rows.length)?.k;
 const metric=[layer.measure,...available].find(numeric);
 if(!group&&metric)return ['ChoraHistogram',label(metric)+'分布',{measure:metric}];
 const field=group??groups[0]?.k??category[0]??s.key;
 if(field)return ['ChoraBar','按'+label(field)+'统计记录数',{dimension:field}];
 if(s.x)return ['ChoraHistogram',label(s.x)+'分布',{measure:s.x}];
}

function reportFor(p,s,layer,rows,ids){
 const cols=columns(s);
 const has=kinds=>p.nodes.some(n=>sameScope(n,layer)&&kinds.has(component(n)));
 const title=layer.where?layer.name:s.name;
 function add(kind,label,config,side){
   let i=0,id;
   do{id='report'+kind.slice(5)+(i++)}while(ids.has(id));
   ids.add(id);
   const filter=layer.where?{where:layer.where,equals:layer.equals}:{};
   p.nodes.push({id,component:kind,source:s.id,name:title+' · '+label,side,config,...filter});
   p.filterBindings.push({from:id,scope:'source'});
   for(const rule of p.filterBindings){
     if(rule.scope==='targets'&&rule.targets.includes(layer.id)&&!rule.targets.includes(id))rule.targets.push(id);
   }
 }
 if(!has(new Set(['ChoraFormula'])))add('ChoraFormula','记录数',{operation:'COUNT'},'top');
 for(const {field,title:label} of cols){
   if(!['出发次数','到达次数','骑行次数','交易笔数'].includes(label)||!rows.length||
     !rows.every(r=>Number.isSafeInteger(r[field])&&r[field]>=0)||
     p.nodes.some(n=>sameScope(n,layer)&&component(n)==='ChoraFormula'&&n.config.operation==='SUM'&&n.config.measure===field))continue;
   add('ChoraFormula',label+'合计',{operation:'SUM',measure:field},'top');
 }
 if(!has(charts)){
   const chart=chooseChart(s,rows,cols,layer);
   if(chart)add(...chart,'right');
 }
 if(cols.length&&!has(new Set(['ChoraTable']))){
   const targetLayer=locating.has(layer.type)&&s.key?layer.id:undefined;
   add('ChoraTable','明细',{displayColumns:JSON.stringify(cols),...targetLayer?{targetLayer}:{}},'bottom');
 }
}

export function withMapReport(plan,loaded){
 const p=structuredClone(plan);
 const ids=new Set([p.maps,p.layers,p.nodes,p.sources,p.controls??[],p.panels??[]].flat().map(v=>v.id));
 for(const layer of p.layers){
   const s=p.sources.find(a=>a.id===layer.source);
   if(layer.visible===false||!s?.display?.labels||s.kind==='tile'||!Array.isArray(loaded.data[s.id]))continue;
   const rows=loaded.data[s.id].filter(r=>!layer.where||String(r[layer.where])===layer.equals);
   reportFor(p,s,layer,rows,ids);
 }
 return p;
}
