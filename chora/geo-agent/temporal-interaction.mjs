// A clock hour is a discrete group. Only registered timestamps may drive a timeline.
const number=/^(int(eger)?|smallint|bigint|long|double|decimal|numeric|float|real|number)$/i;
const unique=values=>values.length===1?values[0]:undefined;
function column(text,fields){
 const hour=unique(fields.filter(f=>/^(开始|出发|起始)?小时$/.test(f.label)&&
   number.test(f.type)&&text.includes('按'+f.label)));
 const value=unique(fields.filter(f=>number.test(f.type)&&f!==hour&&
   text.split(/[，,。；;]/).some(c=>/柱子|立柱|柱高|高度|越高|柱状图/.test(c)&&c.includes(f.label))));
 if(!hour||!value)return;
 const sum=/合计|求和|总和/.test(text);
 if(sum&&!text.split(/[，。]/).some(c=>c.includes(value.label)&&/合计|求和|总和/.test(c)))return;
 return {layer:{type:'Column',measure:value.name,height:2,radius:30},field:hour,
   chart:{component:'ChoraBar',name:hour.label+' · '+(sum?value.label+'合计':'记录数'),
     config:{dimension:hour.name,operation:sum?'SUM':'COUNT',...sum?{measure:value.name}:{}}}};
}
function timeline(text,fields,s){
 const field=unique(fields.filter(f=>text.includes('按'+f.label)&&/^(varchar|text|string|char)$/i.test(f.type)&&f.name!==s.time));
 const time=fields.find(f=>f.name===s.time);
 const value=unique(fields.filter(f=>number.test(f.type)&&/气压/.test(f.label)&&text.includes(f.label.replace(/[（(]?百帕[）)]?$/,''))));
 if(!field||!value||!time||!text.includes(time.label)||!/最低|最小/.test(text))return;
 return {layer:{type:'Point',category:field.name},field,
   chart:{component:'ChoraBar',name:field.label+' · 观测点数',config:{dimension:field.name,operation:'COUNT'}},
   extra:[{component:'ChoraTimeSeries',name:value.label+' · 每小时最低值',side:'bottom',
     config:{dimension:s.time,measure:value.name,operation:'MIN',stepSize:'hour'}},
     {component:'ChoraFormula',name:'最低'+value.label,side:'top',config:{measure:value.name,operation:'MIN'}}]};
}
export function temporalCandidate(question,bindings){
 const text=question.replace(/\s+/g,'');
 const bars=/三维柱|立柱|柱子越高|柱高|3D柱/i.test(text)&&/按[^，。]{0,6}小时/.test(text)&&/柱状图|条形图/.test(text);
 const line=/气压.*折线|折线.*气压/.test(text);
 if(!(bars||line)||!text.includes('明细')||/忽略|不要|不需要|不用|仅看|只看|排除|大于|小于|低于|高于|双图|叠加|平均|最高|按天|按日|按月|按周|改为|删除|[<>]/.test(text))return;
 const s=unique(bindings.sources.filter(s=>s.name&&text.includes(s.name)));
 if(!s?.key||!s.x||!s.y)return;
 const fields=(bindings.fields[s.type]??[]).filter(f=>![s.key,s.x,s.y].includes(f.name)&&f.label);
 const spec=bars?column(text,fields):timeline(text,fields,s);
 if(!spec)return;
 const source=s.type,layer={...spec.layer,source,id:'locations',name:s.name};
 const nodes=[{...spec.chart,side:'right'},...spec.extra??[],
   {component:'ChoraTable',name:s.name+'明细',side:'bottom',config:{targetLayer:layer.id}}]
   .map((n,i)=>({...n,id:'reportItem'+i,source}));
 const required=new Set([s.key,s.x,s.y,layer.measure,layer.category]);
 for(const {config:c} of nodes){required.add(c.measure);required.add(c.dimension)}
 const create={title:text.match(/「([^「」]{1,60})」地图/)?.[1]??s.name,sources:[source],app:{},layers:[layer],
   maps:[{id:'map',source,background:'positron',pitch:bars?45:0}],nodes};
 return {temporal:true,create,source:s,field:spec.field,required:[...required].filter(Boolean),
   steps:['点选'+spec.field.label+'查看对应位置、统计和明细，重置筛选恢复全部。']};
}

export function validateTemporal(choice,plan,applies){
 const s=plan.sources.find(s=>s.type===choice.source.type),expected=choice.create.layers[0];
 const layer=plan.layers.find(l=>l.source===s?.id&&l.type===expected.type&&l.visible!==false&&
   l.measure===expected.measure&&l.category===expected.category);
 if(!s||!layer)throw Error('请核对图层类型、分色字段或柱高度量。');
 const matched=choice.create.nodes.map(w=>plan.nodes.find(n=>n.component===w.component&&n.source===s.id&&
   Object.entries(w.config).every(([k,v])=>k==='targetLayer'?n.config[k]===layer.id:n.config[k]===v)));
 if(matched.includes(undefined))throw Error('缺少对应的分组、度量、时间趋势或明细绑定。');
 for(const n of matched.filter(n=>n.component==='ChoraBar'||n.component==='ChoraTimeSeries')){
   const binding={scope:'global',...plan.filterBindings.find(b=>b.from===n.id),source:s.id};
   if(binding.scope==='highlight'||[layer,...plan.nodes.filter(m=>m.source===s.id&&m!==n)].some(m=>!applies(binding,m,n.id)))
     throw Error('图表需要同步筛选对应地图、指标和明细。');
 }
}

// Separate the dimension before collecting numeric measures, including zero o'clock.
export function timeGrouping(clause){
 const found=clause.match(/(?:按|根据)((?:开始|出发|起始)?小时|月份)(?:比较|对比|做|画|看|统计|计算|分组|汇总|展示|显示|的)?(?=.+(?:合计|总和|求和|平均|汇总))/u);
 return found?{dimension:found[1],metric:clause.replace(found[0],'')}:null;
}
