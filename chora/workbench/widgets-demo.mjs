import {traffic,hours} from '../src/traffic-sample.mjs';
import {renderExample} from './render-example.mjs';
const labels={campus:'校园',commute:'通勤',leisure:'休闲'};
const rows=traffic.flatMap(s=>hours.map((hour,i)=>({station:s.name,category:labels[s.category],period:'2026-12-01T'+hour+':00+08:00',volume:s.volumes[i]})));
function dataset(rows){return {columns:Object.keys(rows[0]).map(key=>({key,label:({station:'站点',category:'分类',period:'时段',volume:'流量'})[key]??key})),rows,truncation:null}}
function totals(key){
  const sums=new Map();
  for(const row of rows)sums.set(row[key],(sums.get(row[key])??0)+row.volume);
  return dataset([...sums].map(([dimension,measure])=>({dimension,measure})));
}
const fields={measure:'volume',category:'category',period:'period'};
const node=(id,name,dataset,config)=>({id,component:'chora:'+name,dataset,config});
const chart={dimension:'dimension',measure:'measure'};
const nodes=[node('total','Formula','detail',{...fields,operation:'SUM'}),node('category','CategoryList','categories',chart),node('pie','PieChart','categories',chart),
 node('hist','Histogram','detail',{measure:'volume',bins:'6'}),node('range','NumericRange','detail',{measure:'volume'}),node('time','TimeDistribution','times',chart),
 node('table','DataTable','detail',{...fields,displayColumns:JSON.stringify(['station','category','period','volume'])})];
const links=[{from:'category.selection',to:'pie.selectedCategory'},{from:'pie.selection',to:'category.selectedCategory'}];
for(const dest of ['table','total'])for(const [from,port] of [['category.selection','selectedCategory'],['hist.selection','selectedBin'],['range.minimum','minimum'],['range.maximum','maximum'],['time.selection','selectedPeriod']])links.push({from,to:dest+'.'+port});
await renderExample('widgets-demo',{title:'海淀站点流量 · 七种分析组件（样例数据）',datasets:{detail:dataset(rows),categories:totals('category'),times:totals('period')},nodes,links});

const officialNames={Formula:'ChoraFormula',CategoryList:'ChoraCategory',PieChart:'ChoraPie',Histogram:'ChoraHistogram',NumericRange:'ChoraRange',TimeDistribution:'ChoraTimeSeries',DataTable:'ChoraTable'};
const officialNodes=nodes.map(n=>({...n,component:'chora:'+officialNames[n.component.split(':')[1]]}));
const officialLinks=links.map(l=>({...l,to:l.to.replace(/selectedCategory$/,'selectedCategories').replace(/selectedBin$/,'selectedBins').replace(/selectedPeriod$/,'selectedTimes')}));
await renderExample('chora-official-widgets',{title:'Chora 组件 · 海淀站点流量样例',datasets:{detail:dataset(rows),categories:totals('category'),times:totals('period')},nodes:officialNodes,links:officialLinks});

// Explicit synthetic destinations and boundaries for this example only.
const destinations=['五道口','知春路','中关村','苏州街','人民大学','海淀黄庄','中关村','知春里'];
const zones=JSON.stringify({type:'FeatureCollection',features:[116.301,116.317,116.332].map((x,i)=>{
  const east=[116.317,116.332,116.346][i];
  return {type:'Feature',id:String(i),properties:{name:['西','中','东'][i]},
    geometry:{type:'Polygon',coordinates:[[[x,39.963],[east,39.963],[east,39.996],[x,39.996],[x,39.963]]]}};
})});
const stationData=dataset(traffic.map(({name,lon,lat,value},i)=>{
  const target=traffic.find(s=>s.name===destinations[i]);
  return {name,lon,lat,value,instant:'2026-12-01T'+hours[i%hours.length]+':00+08:00',toLon:target.lon,toLat:target.lat,zones};
}));
const stationLabels={name:'站点',lon:'经度',lat:'纬度',value:'流量'};
for(const column of stationData.columns)column.label=stationLabels[column.key]??column.key;
const styleNodes=[
  node('styles','ChoraStyleControl','stations',{}),
  node('chart','ChoraPie','stations',{dimension:'name',measure:'value',replayTime:'instant'}),
  node('map','ChoraFeatureSelection','stations',{device:'name',longitude:'lon',latitude:'lat',measure:'value',targetLongitude:'toLon',targetLatitude:'toLat',boundaries:'zones',replayTime:'instant'}),
  node('replay','ChoraPlayback','stations',{period:'instant'}),
  node('details','ChoraTable','stations',{category:'name',period:'instant',displayColumns:JSON.stringify(['name','lon','lat','value'])})
];
const styleLinks=[
  ...['chart','map','details'].map(id=>({from:'replay.selection',to:id+'.selectedTimes'})),
  {from:'map.picked',to:'chart.selectedCategories'},
  {from:'map.selection',to:'chart.selectedIds'},
  {from:'chart.selection',to:'map.selectedCategories'},
  {from:'chart.selection',to:'details.selectedCategories'},
  {from:'map.selection',to:'details.selectedIds'}
];
for(const [target,ports] of [['chart',['chartKind','palette']],['map',['mapKind','palette','background','effects','camera']]]){
  for(const key of ports)styleLinks.push({from:'styles.'+key,to:target+'.'+key});
}
await renderExample('chora-styles',{title:'海淀站点流量 · 样式联动（合成数据）',datasets:{stations:stationData},nodes:styleNodes,links:styleLinks});
