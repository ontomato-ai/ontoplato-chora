import {insideBand} from '../src/multi/distance-band.mjs';

function field(labels,pattern){
 const matches=Object.entries(labels).filter(([,label])=>pattern.test(label.normalize('NFKC')));
 return matches.length===1?matches[0][0]:null;
}
export function coverageFields(labels){
 const distance=field(labels,/^(?:距最近现有(?:门店|网点)|最近现有(?:门店|网点)(?:直线)?距离)\(米\)$/);
 const demand=field(labels,/需求.*\(单\/日\)/);
 return distance&&demand&&distance!==demand?{distance,demand}:null;
}
// withMapReport adds a full-source count, distribution and detail table.
// They do not change the two distance bands used for dashboard statistics.
function hasCoverageReport(plan,source){
 if(plan.nodes.length!==3||plan.links?.length||plan.layers.some(l=>l.where!=null||l.equals!=null))return false;
 const [count,chart,detail]=plan.nodes;
 if(plan.nodes.some(n=>n.source!==source.id||n.where!=null||n.equals!=null||n.conditionLayer!=null||
   n.config?.related||!/^report(Formula|Bar|Histogram|Table)\d+$/.test(n.id)||!n.id.startsWith('report'+n.component.slice(5))||!plan.filterBindings?.some(b=>b.from===n.id&&b.scope==='source')))return false;
 if(count.component!=='ChoraFormula'||count.config?.operation!=='COUNT'||count.config.measure!=null||
    detail.component!=='ChoraTable'||!plan.layers.some(l=>l.id===detail.config?.targetLayer))return false;
 const field=chart.component==='ChoraBar'&&!chart.config?.measure?chart.config?.dimension:
   chart.component==='ChoraHistogram'?chart.config?.measure:null;
 return typeof field==='string'&&Object.hasOwn(source.display?.labels??{},field);
}
export function coverageProfile(plan){
 if(plan.sources.length!==1||plan.maps.length!==1||plan.maps[0].focus||plan.layers.length!==2)return null;
 const source=plan.sources[0],fields=coverageFields(source.display?.labels??{});
 if(plan.nodes.length&&!hasCoverageReport(plan,source))return null;
 if(!fields||plan.layers.some(l=>l.source!==source.id||l.visible===false||l.type!=='Point'||l.category||l.palette||l.measure))return null;
 const inside=plan.layers.find(l=>l.distanceBand?.inside),outside=plan.layers.find(l=>l.distanceBand?.inside===false);
 if(!inside||!outside||[inside,outside].some(l=>l.distanceBand.field!==fields.distance)||
    inside.distanceBand.meters!==outside.distanceBand.meters)return null;
 return {...fields,source:source.id,key:source.key,meters:inside.distanceBand.meters};
}
export function coverageStats(profile,data){
 const groups=[0,1].map(status=>({status,count:0,demand:0}));
 const ids=new Set();
 for(const row of data[profile.source]){
   const id=row[profile.key],quantity=row[profile.demand];
   if(id==null||ids.has(id)||!Number.isSafeInteger(quantity)||quantity<0)throw Error('网格编号重复、缺失或需求量无效。');
   ids.add(id);
   const hit=insideBand({field:profile.distance,meters:profile.meters,inside:true},row);
   const group=groups[Number(hit)];
   group.count++;group.demand+=quantity;
 }
 const total=groups[0].demand+groups[1].demand;
 if(!Number.isSafeInteger(total)||total<=0)throw Error('没有可核实的需求总量。');
 const percent=100*groups[1].demand/total;
 return {groups,percent};
}
export function checkStats(rows,expected){
 const mismatch='原生统计与地图重算结果不一致，已停止。';
 if(!Array.isArray(rows)||rows.length!==2)throw Error(mismatch);
 for(const group of expected.groups){
   const matches=rows.filter(row=>row.status===group.status);
   const row=matches[0];
   if(matches.length!==1||row.count!==group.count||row.demand!==group.demand||
      !Number.isFinite(row.coveragePercent)||row.coveragePercent.toFixed(2)!==expected.percent.toFixed(2))throw Error(mismatch);
 }
}
export function updatedCoverage(plan,meters){
 if(!coverageProfile(plan)||!Number.isSafeInteger(meters)||meters<=0)throw Error('当前图缺少唯一可核实的米制距离分组和日需求量，请重新生成覆盖地图。');
 const layers=plan.layers.map(layer=>({...layer,distanceBand:{...layer.distanceBand,meters},
   ...layer.distanceBand.inside?{}:{color:'#dc2626'}}));
 return {...plan,layers};
}

export function coverageRequest(question){
 const text=question.normalize('NFKC');
 const ranges=[...text.matchAll(/(\d+(?:\.\d+)?)\s*米/g)];
 if(/[负−-]\s*\d|\d,\d/.test(text)||!/覆盖|盲区/.test(text)||ranges.length!==1||/仅|只看|只展示|不含|排除|候选|新增|比较|对比|沿路|路网|面积|人口|多边形/.test(text))return null;
 const meters=Number(ranges[0][1]);
 return Number.isSafeInteger(meters)&&meters>0?meters:null;
}
export function coverageCandidate(question,schema){
 const meters=coverageRequest(question);
 if(!meters)return null;
 const options=(schema?.classes??[]).flatMap(c=>{
   const labels=Object.fromEntries(c.attrs.map(a=>[a.name,a.attrDesc||a.name]));
   const fields=coverageFields(labels);
   if(!fields||!c.attrs.some(a=>a.primaryKey)||!Object.values(labels).some(v=>/经度/.test(v))||
      !Object.values(labels).some(v=>/纬度/.test(v)))return [];
   return [{source:c.className,...fields,meters}];
 });
 if(options.length!==1)return null;
 const {source,distance,demand}=options[0];
 const layers=[true,false].map(inside=>({source,type:'Point',id:inside?'covered':'uncovered',
   name:inside?'已覆盖网格':'未覆盖网格',color:inside?'#287c72':'#dd7335',
   distanceBand:{field:distance,inside,meters}}));
 return {source,distance,demand,meters,create:{title:'填写不含半径的业务标题',sources:[source],app:{},nodes:[],layers}};
}
export function statisticsGuide({meters}){
 return '先确认当前分析范围为该来源的全部需求网格。当前范围为 '+meters+' 米。仅在明确要求发布或同步时运行一次 geo deliver，自动取数并返回 state，核对 coveragePercent 为已覆盖网格日需求占比，成功后按当前指令保存发布，不得转派取数、拼装脚本或自行生成文件。';
}
