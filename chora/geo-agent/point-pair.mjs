// A proposal only. The normal create pipeline re-reads the data and validates both maps.
const numeric=/^(?:decimal|number|numeric|float|double|real|long|int(?:eger)?|bigint|smallint)$/i;
const compact=s=>s.toLowerCase().replace(/(\d)\.(?=\d)/g,'$1');
function request(question){
 const text=question.normalize('NFKC');
 const sides=[...text.matchAll(/(左|右)图\s*按\s*([a-z][a-z0-9_.]*)\s*(?:着色|上色)/ig)];
 const times=[...text.matchAll(/(\d{4}-\d\d-\d\d)\s+(\d\d:\d\d)/g)];
 if(sides.length!==2||sides[0][1]===sides[1][1]||times.length!==1||
    !text.replace(/北京时间\s+/g,'北京时间').includes('北京时间'+times[0][0])||!/(?:点图层|点位|散点)/.test(text)||
    /热力|飞线|分区|柱状|排行|统计|筛选|大于|小于|只看|(?<!不)聚合/.test(text))return;
 const metrics=['左','右'].map(side=>sides.find(m=>m[1]===side)[2]);
 if(compact(metrics[0])===compact(metrics[1]))return;
 return {metrics,time:times[0][1]+'T'+times[0][2]+'+08:00'};
}

function match(source,fields,metrics){
 if(!source.x||!source.y||!fields.some(f=>f.name==='observed_at'))return [];
 const measures=metrics.map(name=>fields.filter(f=>!f.primaryKey&&numeric.test(f.type)&&compact(f.name)===compact(name)));
 if(measures.some(matches=>matches.length!==1))return [];
 return [{source,measures:measures.map(([f])=>f.name)}];
}

export async function pointPair(api,question,bindings){
 const spec=request(question);
 if(!spec)return;
 const {metrics,time}=spec;
 const matches=bindings.sources.flatMap(s=>match(s,bindings.fields[s.type]??[],metrics));
 if(matches.length!==1)return;
 const [{source,measures}]=matches;
 const {type,key,x,y}=source;
 const refs=question.match(/\b[A-Za-z]+\s+\d+\b/g)??[];
 if(refs.some(ref=>!source.name?.includes(ref)))return;
 const where='observed_at';
 const reply=await api('/api/data-query/data/getWholeClassDataByPage',{method:'POST',body:{
   classname:type,pagenum:1,pagecount:100,filters:[{field:where,operator:'eq',value:time}]}});
 const page=Array.isArray(reply.data)?reply:reply.data;
 const keys=page?.readable_fields,rows=page?.data;
 if(!Array.isArray(keys)||![key,x,y,'name',where,...measures].every(k=>keys.includes(k))||
    !Array.isArray(rows)||!rows.length||rows.length!==page.total_count||page.cur_page!==1||
    rows.some(row=>row[where]!==time||!measures.every(k=>Number.isFinite(row[k]))))return;
 const count=/全部\s*(\d+)\s*(?:个监测站|站|个点位)/.exec(question);
 if(count&&Number(count[1])!==rows.length)return;
 if(new Set(rows.map(row=>row[key])).size!==rows.length||rows.some(row=>row[key]==null))return;
 const maps=['left','right'].map((id,i)=>({id,name:metrics[i],source:type}));
 const layers=maps.map(({id,name},i)=>({id:id+'Points',name,map:id,type:'Point',source:type,
   measure:measures[i],label:'name',where,equals:time}));
 return {source,recordsAtTime:rows.length,create:{title:metrics.join(' 与 ')+' 对比',sources:[type],app:{},maps,layers,nodes:[]},
   next:'请核对来源、时刻、数量和左右指标。符合全部要求时直接将 create 对象传给 geo create，仅改业务标题。工具自动补圈选、清除和独立绑定。不要另填 infoTitle 或手写控件。不符合时使用 discover --full。'};
}
