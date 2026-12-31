// MetricView owns aggregation. A chart consumes one metric row per displayed key.
export function chartSeries(metric,config,temporal){
  const keys=new Set(metric.columns.map(c=>c.key));
  if(!keys.has(config.dimension)||!keys.has(config.measure)||config.dimension===config.measure)return {error:'fields'};
  const seen=new Set(),series=[];
  for(const row of metric.rows){
    const key=row[config.dimension],value=row[config.measure];
    if(typeof key!=='string'||!key.trim()||!Number.isFinite(value)||value<0)return {error:'values'};
    if(seen.has(key))return {error:'duplicate'};
    seen.add(key);
    let instant;
    if(temporal){
      if(!/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d))?$/.test(key))return {error:'time'};
      instant=Date.parse(key);if(!Number.isFinite(instant))return {error:'time'};
    }
    series.push({key,value,instant});
  }
  if(temporal)series.sort((a,b)=>a.instant-b.instant);
  return {series};
}

// Period-bound shares consume additive values, grouped by period and stable category ID.
export function periodShare(metric,config,selectedPeriod){
  if(!config.period)return selectedPeriod==null?chartSeries(metric,config,false):{error:'fields'};
  const {period,dimension,measure}=config;
  const keys=new Set(metric.columns.map(c=>c.key));
  if(new Set([period,dimension,measure]).size!==3||![period,dimension,measure].every(k=>keys.has(k)))return {error:'fields'};
  const totals=new Map();
  for(const row of metric.rows){
    if(selectedPeriod!=null&&row[period]!==selectedPeriod)continue;
    const key=row[dimension],value=row[measure];
    if(typeof key!=='string'||!key.trim()||!Number.isFinite(value)||value<0)return {error:'values'};
    totals.set(key,(totals.get(key)??0)+value);
  }
  const rows=Array.from(totals,([key,value])=>({[dimension]:key,[measure]:value}));
  return chartSeries({...metric,rows},config,false);
}
