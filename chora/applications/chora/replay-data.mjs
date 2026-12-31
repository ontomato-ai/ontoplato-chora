// Store the source rows, not the already-filtered widget output. Each widget
// must still apply its own links, filters and aggregates when replaying.
function verifyRows(source,rows){
 if(!Array.isArray(rows))throw Error('本轮数据来源不完整。');
 const seen=new Set();
 for(const row of rows){
   if(!row||typeof row!=='object'||Array.isArray(row))throw Error('本轮数据格式无效。');
   if(!source.key)continue;
   const key=row[source.key];
   if(!(typeof key==='string'&&key||Number.isFinite(key))||seen.has(key))throw Error('本轮记录编号缺失或重复。');
   seen.add(key);
 }
}
export function captureDataset(s,rows=s.rows){
 if(Object.values(s.loading).some(Boolean)||Object.keys(s.errors).length)
   throw Error('请等待全部图层加载成功后再提问。');
 const sources=s.p.sources.map(source=>{
   verifyRows(source,rows[source.id]);
   return {id:source.id,rows:rows[source.id]};
 });
 const layers=s.p.layers.map(l=>({id:l.id,visible:l.visible!==false}));
 return JSON.parse(JSON.stringify({version:1,sources,layers},(_,v)=>{
   if(typeof v==='number'&&!Number.isFinite(v))throw Error('本轮数据含无效数值。');
   return v;
 }));
}
export function createReplayData(){
 let base=null;
 function assign(s,rows,visible){
   for(const source of s.p.sources)s.rows[source.id]=rows[source.id];
   for(const [i,layer] of s.p.layers.entries())layer.visible=visible[i];
 }
 function leave(s){
   if(!base)return;
   if(base.state===s){
     s.reset();
     assign(s,base.rows,base.visible);
   }
   base=null;
 }
 function enter(s,frame,checkView,apply){
   const saved=frame.dataset;
   const {sources,layers}=s.p;
   if(saved&&(saved.version!==1||saved.sources?.length!==sources.length||saved.layers?.length!==layers.length))
     throw Error('历史地图的数据来源与当前版本不一致。');
   const rows=Object.create(null);
   for(const [index,source] of sources.entries()){
     const item=saved?.sources[index];
     if(saved&&item?.id!==source.id)throw Error('历史数据来源不匹配。');
     const list=saved?item.rows:[];
     verifyRows(source,list);
     rows[source.id]=list;
   }
   const visible=layers.map((layer,index)=>{
     const item=saved?.layers[index];
     if(saved&&(item?.id!==layer.id||typeof item.visible!=='boolean'))throw Error('历史图层不匹配。');
     // A remote tile cannot be reconstructed from a collection of rows.
     return !!saved&&item.visible&&!['RasterTile','VectorTile'].includes(layer.type);
   });
   checkView({...s,rows},frame);
   if(!base)base={state:s,rows:{...s.rows},visible:layers.map(l=>l.visible)};
   try{
     assign(s,rows,visible);
     apply(s,frame);
   }catch(error){leave(s);throw error}
 }
 return {enter,leave,active:()=>!!base};
}
