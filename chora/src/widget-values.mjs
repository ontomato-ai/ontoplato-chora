// Map cards show the supplied unit. A percentage already expressed in points
// must not be rescaled. Keep small non-zero values distinguishable from zero.
const cardNumber=new Intl.NumberFormat('zh-CN',{maximumFractionDigits:2});
const smallNumber=new Intl.NumberFormat('zh-CN',{maximumSignificantDigits:3});
export function formatCardNumber(value){
  if(!Number.isFinite(value))return value;
  return (Math.abs(value)<0.01?smallNumber:cardNumber).format(value);
}
export function numbers(rows,key){
  const values=rows.map(row=>row[key]).filter(v=>v!==null&&v!==undefined);
  if(!values.every(Number.isFinite))throw Error('数值列包含非数值，请检查字段绑定');
  return values;
}
export function aggregate(rows,key,operation){
  if(operation==='COUNT')return rows.length;
  if(operation==='DISTINCT')return new Set(rows.map(row=>row[key]).filter(v=>v!=null&&v!=='')).size;
  const values=numbers(rows,key);
  if(!values.length)return null;
  const sum=()=>values.reduce((a,b)=>a+b,0);
  switch(operation){
    case 'SUM':return sum();
    case 'AVG':return sum()/values.length;
    case 'MIN':return values.reduce((a,b)=>Math.min(a,b));
    case 'MAX':return values.reduce((a,b)=>Math.max(a,b));
    default:throw Error('未知聚合方式');
  }
}
export function buckets(values,count){
  if(!Number.isInteger(count)||count<1||count>100)throw Error('分桶数应为 1 至 100 的整数');
  if(!values.length)return [];
  const min=values.reduce((a,b)=>Math.min(a,b)),max=values.reduce((a,b)=>Math.max(a,b));
  const n=min===max?1:count;
  const edge=i=>i===n?max:min+(max-min)*(i/n);
  const bins=Array.from({length:n},(_,i)=>({low:edge(i),high:edge(i+1),closed:i===n-1,count:0}));
  for(const v of values)bins.find(b=>inBin(v,b)).count++;
  return bins;
}
export function inBin(value,b){return Number.isFinite(value)&&value>=b.low&&(b.closed?value<=b.high:value<b.high)}
// Suppress floating point noise only when all distinct boundaries remain distinguishable.
export function binLabeler(bins){
  const edges=[...new Set(bins.flatMap(b=>[b.low,b.high]))];
  const format=value=>String(Number(value.toPrecision(15)));
  return new Set(edges.map(format)).size===edges.length?format:String;
}
export function filteredRows(metric,cfg,inputs){
  const keys=new Set(metric.columns.map(c=>c.key));
  for(const k of ['measure','category','period'])if(cfg[k]&&!keys.has(cfg[k]))throw Error('数据缺少绑定列 '+cfg[k]);
  const bin=inputs.selectedBin==null?null:JSON.parse(inputs.selectedBin);
  if(bin&&(!Number.isFinite(bin.low)||!Number.isFinite(bin.high)||bin.low>bin.high||typeof bin.closed!=='boolean'))throw Error('分桶筛选值无效');
  const {minimum,maximum,selectedCategory,selectedPeriod}=inputs;
  if((minimum!=null||maximum!=null||bin)&&!cfg.measure||selectedCategory!=null&&!cfg.category||selectedPeriod!=null&&!cfg.period)throw Error('筛选端口缺少对应字段绑定');
  return metric.rows.filter(row=>{
    const value=row[cfg.measure];
    return (minimum==null||Number.isFinite(value)&&value>=minimum)&&(maximum==null||Number.isFinite(value)&&value<=maximum)&&
      (!bin||inBin(value,bin))&&(selectedCategory==null||row[cfg.category]===selectedCategory)&&(selectedPeriod==null||row[cfg.period]===selectedPeriod);
  });
}
