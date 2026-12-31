import {validated} from '../../src/analysis/geometry.mjs';

// Values enter a standalone HTML document. Only the declared fields can cross that boundary.
function typed(x,type,field){
 if(type==='double'||type==='int'){
  if(typeof x==='string'&&/^-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(x))x=Number(x);
  if(!Number.isFinite(x)||type==='int'&&!Number.isSafeInteger(x))throw Error('非预期数值 '+field);
  return x;
 }
 if(field==='geometry'){
  let geometry=x;
  if(typeof x==='string')try{geometry=JSON.parse(x)}catch{throw Error('区域或路线的几何不能解析')}
  if(!['LineString','Polygon','MultiPolygon'].includes(geometry?.type))throw Error('几何类型不符');
  const g={type:geometry.type,coordinates:geometry.coordinates};
  if(!Array.isArray(g.coordinates)||g.coordinates.flat(Infinity).some(v=>!Number.isFinite(v)))throw Error('坐标格式无效');
  return validated(g);
 }
 if(typeof x!=='string'||!x.trim()||x.length>120||/[<>&"'`\\\p{Cc}\p{Cf}]/u.test(x))
  throw Error('文本字段缺失或包含不支持的字符 '+field);
 if(field==='id'&&!/^[a-zA-Z][\w-]{0,71}$/.test(x))throw Error('模拟对象编号格式不符');
 return x;
}
function parseRecord(row,fields){
 const data={};
 for(const [field,type] of Object.entries(fields))data[field]=typed(row[field],type,field);
 if('longitude'in data&&(!Number.isFinite(data.latitude)||Math.abs(data.longitude)>180||Math.abs(data.latitude)>90))
   throw Error('坐标越界');
 return data;
}
export async function checkedSchema(api,profile,roles){
 const list=roles.map(k=>profile.sources[k]);
 if(list.some(item=>!item))throw Error('专题缺少已登记的数据来源。');
 const names=list.map(s=>s.type);
 const reply=await api('/api/data-query/ontology/query/schema',{method:'POST',body:{classNames:names}});
 const {classes}=reply.data??reply;
 if(!Array.isArray(classes))throw Error('无法核验本体结构。');
 for(const {type,fields} of list){
   const found=classes.filter(c=>c.className===type);
   const attrs=found[0]?.attrs;
   if(found.length!==1||!Array.isArray(attrs)||attrs.filter(a=>a.primaryKey).length!==1||
     !attrs.some(a=>a.primaryKey&&a.name==='id')||Object.entries(fields).some(([k,t])=>
       !attrs.some(a=>a.name===k&&a.type===t)))throw Error(type+' 缺少可读字段或主键，无法完整绘图。');
 }
}
// One ontology source at a time. Four bounded readers per source. Results retain primary-key page order.
export async function readRows(api,s,deadline){
 const {fields,type,rows}=s;
 const pagecount=Object.hasOwn(fields,'geometry')?500:2000;
 const pages=Math.ceil(rows/pagecount),data=new Array(rows);
 let cursor=1,failed;
 async function worker(){
  while(!failed&&cursor<=pages){
   const i=cursor++;
   if(Date.now()>deadline)throw Error('专题取数已超时，未使用部分数据。');
   const result=await api('/api/data-query/data/getWholeClassDataByPage',{method:'POST',body:{classname:type,pagenum:i,pagecount}});
   const page=Array.isArray(result.data)?result:result.data;
   const start=(i-1)*pagecount;
   if(page?.cur_page!==i||page.total_count!==rows||page.total_page!==pages||
    page.data?.length!==Math.min(pagecount,rows-start)||!Array.isArray(page.readable_fields)||
    !Object.keys(fields).every(f=>page.readable_fields.includes(f)))
    throw Error(type+' 可读规模、分页或授权字段与专题不符，请核对数据版本和范围。');
   for(let j=0;j<page.data.length;j++)data[start+j]=parseRecord(page.data[j],fields);
  }
 }
 await Promise.all(Array.from({length:Math.min(4,pages)},()=>worker().catch(e=>{failed??=e})));
 if(failed)throw failed;
 if(new Set(data.map(r=>r.id)).size!==rows)throw Error(type+' 出现重复主键，停止绘图。');
 return data;
}
export async function readSubject(api,profile,roles){
 await checkedSchema(api,profile,roles);
 const data={},deadline=Date.now()+120000;
 for(const role of roles)data[role]=await readRows(api,profile.sources[role],deadline);
 return data;
}
