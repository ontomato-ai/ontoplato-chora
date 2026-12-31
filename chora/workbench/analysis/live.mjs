import {matchesGroups,metricInputs,seriesRows} from "./series.mjs";

async function metric(path,body,signal){
  const response=await fetch('/api/data-query/ontology/query/metrics/'+path,{
    method:'POST',redirect:'error',signal,body:JSON.stringify(body),
    headers:{'Content-Type':'application/json',tk:localStorage.getItem('data_agent_token')||''}
  });
  if(!response.ok)throw Error(response.status===403?'没有读取指标或来源数据的权限':
    response.status===409?'指标版本已变化，请从应用构建重新核对':'指标读取失败（HTTP '+response.status+'）');
  return response.json();
}
function verify(rows,columns){
  const keys=new Set(columns.map(c=>c.key));
  if(!Array.isArray(rows)||!rows.every(row=>row&&typeof row==='object'&&
    Object.keys(row).length===keys.size&&Object.keys(row).every(k=>keys.has(k))))
    throw Error('指标返回的列与应用版本不一致');
}

export async function liveView(config,signal,read=metric){
  const {version,view,queries}=config;
  const expected=Object.values(queries).some(q=>q.selector)?'analysis-live-v2':'analysis-live-v1';
  if(version!==expected||!Object.keys(queries).length)throw Error('实时应用声明无效');
  const datasets=Object.create(null);
  let pending=false;
  for(const [source,{id,revision,columns,selector}] of Object.entries(queries)){
    if(!/^d\d+$/.test(source))throw Error('来源标识无效');
    const info=await read('describe',{id},signal);
    if(info.id!==id||info.revision!==revision||!['PENDING_REVIEW','PUBLISHED'].includes(info.status))
      throw Error('指标状态或版本已变化，请重新核对');
    if(selector&&info.status!=='PUBLISHED')throw Error('参数化指标未通过审核');
    if(info.status==='PENDING_REVIEW'){
      if(!/^#\/app-builder(?:[/?]|$)/.test(location.hash))throw Error('指标尚未通过审核');
      pending=true;
    }
    const inputs=metricInputs(selector,info.parameterDefs??[]);
    if(!inputs)throw Error('指标参数声明已变化，请重新核对默认值或预设');
    const result=await read('execute',{id,revision,...inputs},signal);
    if(result.truncation!==null||!Array.isArray(result.columns)||result.columns.length!==columns.length||
       !columns.every(c=>result.columns.some(k=>c.key===k.key)))throw Error('指标返回不完整或字段发生变化');
    verify(result.rows,columns);
    datasets[source]={rows:result.rows,columns,truncation:null};
  }
  for(const [id,s] of Object.entries(view.series??{})){
    const parent=s.parent&&datasets[s.parent.source].rows.map(r=>r[s.parent.key]);
    const rows=seriesRows(datasets[s.source].rows,s,parent);
    if(s.detail&&(!rows||!matchesGroups(rows,datasets[s.detail.source].rows,s.detail)))
      throw Error('汇总与明细的分组数量不一致，已停止联动，请重新核对');
    if(!rows)throw Error('数据粒度或值类型发生变化，请重新核对统计口径');
    datasets[id]={columns:['key','value'].map(key=>({key,label:key,type:null})),rows,truncation:null};
  }
  return {plan:{...view,datasets},pending};
}
