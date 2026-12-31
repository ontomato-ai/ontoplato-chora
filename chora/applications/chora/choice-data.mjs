const sampleCount=3;
const simple=v=>typeof v==='boolean'||typeof v==='string'||Number.isFinite(v);
export function examples(rows,key){
 const values=new Set();
 for(const row of rows){
   const v=row[key];
   if(simple(v)&&v!=='')values.add(v);
   if(values.size===sampleCount)break;
 }
 return [...values];
}
export function fieldRows(items,rows=[],owner='',attrs=[]){
 return Object.entries(items).map(([id,name])=>{
   const samples=examples(rows,id),attr=attrs.find(a=>a.name===id);
   const type=attr?.type??typeof samples[0];
   const kind=/^(int(eger)?|smallint|bigint|decimal|real|long|float|double|numeric|number)$/i.test(type)?'数值':
     /bool/i.test(type)?'是非':/date|time/i.test(type)?'时间':type==='undefined'?'—':'文本';
   return {id,cells:[name,owner||'—',kind,samples.length?samples.map(v=>formatSample(v).slice(0,70)).join('、'):'—'],samples};
 });
}
export function sourceRows(items,s){
 return Object.entries(items).map(([id,name])=>{
   const src=s?.p.sources.find(a=>a.id===id);
   const rows=s?.data.value[id];
   const keys=Object.keys(src?.display?.labels??{}).filter(k=>k!==src.key&&k!==src.x&&k!==src.y).slice(0,4);
   return {id,cells:[name,src?.x&&src?.y?'点位':src?.geometry?'空间对象':src?'业务记录':'—',rows?.length??'—',keys.map(k=>src.display.labels[k]).join('、')||'—']};
 });
}
export function filterRows(rows,query,sort,asc){
 const words=query.trim().toLowerCase().split(/\s+/);
 const out=rows.filter(r=>words.every(w=>r.cells.some(v=>String(v).toLowerCase().includes(w))));
 const cmp=new Intl.Collator('zh',{numeric:true});
 if(sort>=0)out.sort((a,b)=>{
   const x=a.cells[sort],y=b.cells[sort];
   return (asc?1:-1)*(typeof x==='number'&&typeof y==='number'?x-y:cmp.compare(String(x),String(y)));
 });
 return out;
}
export function pointRows(source,layer,rows){
 const labels=source.display.labels;
 const name=layer.infoTitle||Object.keys(labels).find(k=>labels[k]==='名称')||source.key;
 const keys=[...new Set([name,...(layer.metricFocus?.criteria??[]).map(c=>c.field),layer.measure,layer.category,...Object.keys(labels).filter(k=>k!==source.key&&!/(编号|标识)/.test(labels[k])),source.key,...Object.keys(labels)])]
   .filter(k=>k&&labels[k]&&![source.x,source.y,source.geometry].includes(k)).slice(0,5);
 return {headers:keys.map(k=>labels[k]),rows:rows.map((row,i)=>({id:String(i),cells:keys.map(k=>simple(row[k])?row[k]:'—')}))};
}

export function formatSample(v){
 return typeof v==='number'?v.toLocaleString('zh-CN',{maximumFractionDigits:3}):String(v);
}
export async function samplePage(api,classname){
 const raw=await api('/api/data-query/data/getWholeClassDataByPage',{method:'POST',body:{classname,pagenum:1,pagecount:sampleCount}});
 const r=Array.isArray(raw.data)?raw:raw.data;
 if(!Array.isArray(r?.readable_fields)||!Array.isArray(r.data)||r.cur_page!==1)throw Error('无法确认样例权限，已停止展示。');
 return {keys:r.readable_fields,rows:r.data.slice(0,sampleCount).map(row=>Object.fromEntries(r.readable_fields.filter(k=>Object.hasOwn(row,k)).map(k=>[k,row[k]])))};
}

export function suggestion(name,row){
 if(!row.id||row.disabled)return '';
 if(/数值|统计内容|统计哪一项|数字和图表|指标 \d/.test(name)&&row.cells[2]==='数值')return '可计算';
 if(/标签|标题|分类|分组/.test(name)&&row.cells[2]==='文本')return '可作标签';
 return '';
}
