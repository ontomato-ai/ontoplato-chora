// Explicit mappings win. For automatic mapping require a single unambiguous column.
const aliases={
 samples:['samples','trajectory','trackpoints','positions','采样序列','轨迹采样','快照采样序列utc'],
 atsec:['atsec','offsetseconds','elapsedseconds','演示秒','时间偏移秒'],
 title:['title','eventtitle','eventname','事件标题','事件名称'],
 detail:['detail','description','说明','事件描述','报道说明'],
 whenlabel:['whenlabel','eventtime','timestamp','报道时间','发生时间'],
 source:['source','publisher','来源'],url:['url','sourceurl','出处链接'],
 camera:['camera','镜头参数'],illustrations:['illustrations','模拟标绘'],
 duration:['duration','durationseconds','时长秒'],freeze:['freeze','冻结演示秒'],stats:['stats','统计口径']
};
const norm=x=>String(x).normalize('NFKC').replace(/[ _-]/g,'').toLowerCase();
export function detectFields(labels,preferred){
  const result={};
  for(const [name,words] of Object.entries(aliases)){
    const matches=Object.entries(labels).filter(([k,v])=>[k,v].some(s=>words.includes(norm(s))));
    if(Object.hasOwn(labels,name))result[name]=name;
    else if(matches.length===1)result[name]=matches[0][0];
  }
  if(preferred&&Object.hasOwn(labels,preferred))result.samples=preferred;
  return result;
}
export function mappedRows(rows,fields,labels){
  const keys=Object.keys(fields);
  if(keys.some(k=>!Object.hasOwn(aliases,k)||!Object.hasOwn(labels,fields[k])))throw Error('映射字段已不存在或不可读。');
  if(!fields.samples&&(!fields.atsec||!fields.title))throw Error('请指定轨迹列或事件标题及演示秒列。');
  const values=rows.map(row=>Object.fromEntries(keys.map(k=>[k,row[fields[k]]])));
  const duration=fields.samples?0:values.reduce((n,r)=>Math.max(n,r.atsec),0)+8;
  return values.map((v,i)=>{
    if(fields.samples)return {...rows[i],samples:v.samples};
    return {...rows[i],detail:'',source:'本体记录',url:'',whenlabel:v.atsec+' s',stats:'[]',illustrations:'[]',
      camera:'[6,25,0]',duration,freeze:v.duration??duration,...v};
  });
}
