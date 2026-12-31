export function pointSources(p){
 if(p.analysisRecipe||![1,2].includes(p.maps.length))throw Error('仅支持单图或双图的本体点图层。');
 return p.maps.map(m=>{
   const ids=new Set(p.layers.filter(l=>l.map===m.id&&l.type==='Point').map(l=>l.source));
   const source=p.sources.find(s=>ids.has(s.id));
   if(ids.size!==1||source?.kind!=='ontology'||!source.x||!source.y||!source.display?.labels)
     throw Error('每张地图需要一个可确定的本体点来源。');
   return source;
 });
}
export function validateTracking(p,config=p.tracking){
 const sources=pointSources(p);
 if(config?.version!==1||!Array.isArray(config.sides)||config.sides.length!==sources.length)
   throw Error('请重新设置地图的对象追踪。');
 for(const [i,s] of sources.entries()){
   const v=config.sides[i];
   const field=k=>typeof k==='string'&&k.trim()&&Object.hasOwn(s.display.labels,k)&&![s.x,s.y,s.geometry].includes(k);
   if(v?.map!==p.maps[i].id||v.source!==s.id||!field(v.key)||!field(v.join)||
      !Array.isArray(v.metrics)||new Set(v.metrics).size!==v.metrics.length||
      !v.metrics.every(k=>field(k)&&![s.key,v.key,v.join].includes(k)))
     throw Error('追踪字段与当前点来源不匹配，请在数据面板重新配置。');
 }
 return sources;
}
export function objectId(value){
 if(Number.isSafeInteger(value))return String(value);
 if(typeof value==='string'&&value.trim()&&!/[\u0000-\u001f]/.test(value))return value;
 throw Error('标识含空值或无效值。');
}
export function inspectTracking(p,config,data){
 const sources=validateTracking(p,config);
 const joins=sources.map((s,i)=>{
   const rows=data[s.id],v=config.sides[i];
   if(!rows?.length)throw Error('尚无可核验记录，请刷新数据。');
   const keys=new Set(),links=new Set();
   for(const row of rows){
     const key=objectId(row[v.key]),join=objectId(row[v.join]);
     if(keys.has(key)||links.has(join))throw Error('「'+(keys.has(key)?v.key:v.join)+'」存在重复值，请选择唯一字段。');
     keys.add(key);links.add(join);
     if(v.metrics.some(k=>!Object.hasOwn(row,k)||row[k]!==null&&!Number.isFinite(row[k])))
       throw Error('追踪指标必须是可读数值。');
   }
   return links;
 });
 return joins.length===1?joins[0].size+' 个对象':
   '左图 '+joins[0].size+' · 右图 '+joins[1].size+' · 匹配 '+[...joins[0]].filter(k=>joins[1].has(k)).length;
}
