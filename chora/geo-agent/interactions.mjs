import {chartRoles} from './chart-roles.mjs';
import {temporalCandidate,validateTemporal} from './temporal-interaction.mjs';
import {bindSimpleChart,simpleChartRequest} from './simple-chart.mjs';
import {applies,validId} from '../src/multi/model.mjs';
import {sameCondition} from './conditions.mjs';

// Recognize the gesture and its intended effect separately from any domain names.
const numeric=/^(?:decimal|number|numeric|float|double|real|long|int(?:eger)?|bigint|smallint)$/i;
const category=/^(?:varchar|char|string|text|boolean|bool)$/i;
const clean=value=>value.normalize('NFKC').replace(/\s+/gu,'');
const stem=label=>clean(label).replace(/\([^()]+\)$/u,'');
function has(text,word){
 if(typeof word!=='string'||word.length<2)return false;
 const term=clean(word);
 if(!/^[\w-]+$/.test(term))return term.length>1&&text.includes(term);
 return text.split(/[^\w-]+/u).includes(term);
}

function gestures(question){
 const text=clean(question);
 if(!/地图|图上|位置|点位|在哪|直方图|圈选|框选/u.test(text))return;
 // Leave compound analyses, multi-layer maps, fixed subsets and custom breaks to the full declaration.
 if(/双图|两张图|分屏|分栏|飞线|轨迹|热力|六边形|四边形|方格|立柱|三维柱|分区设色|聚合|划分网格|生成网格|重划|半径|未覆盖|盲区|同比|环比|趋势|排行|对比|散点|时间播放|回放|瓦片|浮窗|图层管理|图层显隐|图例|搜索|边界|街道范围|轨道|线路|合计|求和|总和|平均|最大值|最小值|自定义|等频|分位|每\d|[<>≤≥]|\d[-~至到]\d|[A-Za-z][\w-]*[-_]\d+/u.test(text))return;
 if(/已覆盖|设定阈值|超过|大于|小于|低于|高于|以上|以下|不超过|只(?:看|显示|要|保留)(?!这些|这[一几]?档|选中|所选|对应|匹配|满足|符合|圈|那一组|该|它)/u.test(text))return;
 if(/(?:不要|不用|无需|不需要|不做|不看|不显示|取消|禁止|(?<![类分])别)(?!保存|发布)|不联动|不跟着|忽略|指令|示例|举例|解释|怎么做|怎么用|怎么操作|怎么说|如何做|如何操作|如何使用/u.test(text))return;
 const histogram=/直方图|分(?:成|为)?(?:几|[\d.]+|[零一二两三四五六七八九十百]+)个?(?:档|段|区间)|分档|各档|每档|(?:区间|分段).{0,14}(?:多少|数量|分布|个数)|(?:点|选).{0,5}(?:一档|哪档|一段|区间)/u.test(text);
 const slider=/滑块|拖(?:动|拽)?.{0,10}(?:数值|范围|上下限|区间)/u.test(text);
 const proportion=/占比|占多少|占几成|比例|饼图/.test(text);
 const grouped=/按|根据|分组|分类|各/.test(text)&&/点|选|联动|跟着/.test(text)&&
   (proportion||/各有多少|各有几|每类|数量|柱状图|条形图/.test(text));
 const selection=/框选|圈选|圈一|圈出|画个?圈|框一|框出|拉个框|画个?框/.test(text);
 const details=/明细|清单|列表|表格|列出/.test(text);
 const info=/(?:点一下|点击|点地图|点一?个点|点任意|选中.{0,6}点).{0,18}(?:资料|详情|属性|详细信息)/.test(text);
 if(histogram&&(slider||proportion)||info&&(histogram||slider||grouped||selection))return;
 const chart=slider?'ChoraRange':histogram?'ChoraHistogram':grouped?(proportion?'ChoraPie':'ChoraBar'):null;
 if(!chart&&!info&&!(details&&(selection||/定位|跳到|找到|移到|飞到/.test(text))))return;
 const highlight=/高亮|突出显示|标亮|其他.{0,7}(?:保留|留下|看见|不隐藏|不消失)/.test(text);
 if(highlight&&(!chart||details||/只(?:显示|看|留|保留)/.test(text)))return;
 return {text,chart,details,selection,info,highlight};
}

function binCount(text){
 const match=/分(?:成|为)?([零一二两三四五六七八九十百\d.]+)个?(?:档|段|区间)/.exec(text);
 if(!match)return;
 const value=match[1].replace('两','二');
 const digit=c=>'零一二三四五六七八九'.indexOf(c);
 const tens=/^([一二三四五六七八九]?)十([一二三四五六七八九]?)$/.exec(value);
 let count=Number(value);
 if(tens)count=(digit(tens[1])||1)*10+digit(tens[2]);
 else if(value==='一百')count=100;
 else if(value.length===1&&!Number.isFinite(count))count=digit(value);
 if(!Number.isInteger(count)||count<1||count>100)throw Error('请指定 1 到 100 之间的整数档数。');
 return count;
}

const qualifier=/^(模拟|预计|预测|计划|实际|实测|真实)/;
function fieldMatch(text,field,source){
 const label=stem(field.label);
 const period=clean(field.label).match(/[/／](日|天|周|月|年)\)$/)?.[1]?.replace('天','日');
 const requested=text.match(/每(日|天|周|月|年)/)?.[1]?.replace('天','日');
 if(period&&requested&&period!==requested)return;
 if(has(text,field.name)||has(text,label)||has(text,source.categories?.[field.name]))return 'explicit';
 // Qualified alternatives may require a business choice, even if only one of them is simulated.
 if(qualifier.test(label)&&!/(模拟|预计|预测|计划|实际|实测|真实)/.test(text)&&has(text,label.slice(2)))return 'short';
 const object=stem(source.name);
 if([...label].some((_,i)=>i>=2&&object.endsWith(label.slice(0,i))&&has(text,label.slice(i))))return 'explicit';
}

function candidates(action,bindings){
 const {text,chart}=action;
 const roles=chartRoles(action,bindings);
 const named=roles?[roles.source]:bindings.sources.filter(s=>[s.name,s.type,...bindings.focus?.terms[s.type]??[]].some(t=>has(text,t)));
 const points=bindings.sources.filter(s=>s.x&&s.y&&s.key&&validId(s.type)&&s.type!=='map');
 const sources=named.length?points.filter(s=>named.includes(s)):points;
 const measure=['ChoraHistogram','ChoraRange'].includes(chart);
 const alternatives=[];
 const matches=sources.flatMap(source=>{
   if(!chart)return named.includes(source)?[{source}]:[];
   const fields=bindings.fields[source.type]??[];
   const eligible=fields.filter(f=>!f.primaryKey&&![source.key,source.x,source.y,source.time].includes(f.name)&&
     (measure?numeric.test(f.type):category.test(f.type)||Object.hasOwn(source.categories??{},f.name)));
   if(named.length===1)alternatives.push(...eligible);
   const terms=roles?.dimension??text.replaceAll(clean(source.name),'').replaceAll(source.type,'');
   const hits=eligible.flatMap(field=>{
     const match=fieldMatch(terms,field,source);
     return match?[{source,field,measure,short:match==='short'}]:[];
   });
   // Without a full object name require corroborating words, never the first number in a table.
   if(!named.length&&!hits.some(({field:f})=>has(text,f.name)||has(text,stem(f.label))||
     has(text,stem(source.name).replace(stem(f.label).replace(qualifier,''),''))))return [];
   return hits;
 });
 return {matches,named,alternatives};
}

function declaration(action,{source:s,field,measure}){
 const source=s.type,nodes=[],links=[],controls=[],filterBindings=[];
 const layer={type:'Point',source,id:'locations',name:s.name};
 const {chart,details,info,selection,highlight}=action;
 if(chart){
   const config=measure?{measure:field.name}:{dimension:field.name};
   const bins=chart==='ChoraHistogram'?binCount(action.text):undefined;
   if(bins)config.bins=bins;
   const title={ChoraHistogram:'分布',ChoraRange:'范围',ChoraPie:'占比',ChoraBar:'数量'}[chart];
   nodes.push({id:'values',source,component:chart,side:'right',name:field.label+' · '+title,config});
   filterBindings.push(highlight?{from:'values',scope:'highlight'}:
     {from:'values',scope:'targets',targets:details?[layer.id,'records']:[layer.id]});
 }
 if(details)nodes.push({id:'records',source,component:'ChoraTable',side:'bottom',name:s.name+'明细',config:{targetLayer:layer.id}});
 if(info){
   nodes.push({id:'detail',source,component:'ChoraInfoCard',side:'right',name:s.name+'详情',config:{device:s.key}});
   links.push({from:layer.id+'.activeId',to:'detail.selectedDevice'});
 }
 if(selection)controls.push({id:'tools',component:'ChoraMapControls',map:'map',side:'top',tools:['box','polygon','fit','clear']});
 if(chart||selection)controls.push({id:'filters',component:'ChoraFilterControl',side:'top'});
 return {title:s.name+' · '+(chart?nodes[0].name:info?'点选详情':'位置与明细'),sources:[source],app:{},layers:[layer],nodes,links,controls,filterBindings};
}

export function interactionCandidate(question,bindings){
 const typed=temporalCandidate(question,bindings);
 if(typed)return typed;
 const chartRequest=simpleChartRequest(question);
 if(chartRequest){
   const bound=bindSimpleChart(chartRequest,bindings);
   if(bound){
     const {source,field}=bound;
     const create=declaration({chart:chartRequest.kind,text:question},bound);
     return {create,source,field,steps:['点选图表查看对应位置，重置筛选可恢复。'],
       simple:true,required:[source.key,source.x,source.y,field.name]};
   }
   return {clarify:'请明确要展示的点位数据和分组或数值字段。'};
 }
 const action=gestures(question);
 if(!action)return;
 const {matches,named,alternatives}=candidates(action,bindings);
 if(named.length>1||named.some(s=>!s.x&&!s.y))return;
 if(matches.length!==1||matches[0].short&&!stem(matches[0].field.label).startsWith('模拟')){
   if(!named.length&&!matches.length)return;
   if(!matches.length&&alternatives.length)
     return {clarify:'你想按什么来'+(action.chart==='ChoraHistogram'?'分档':'筛选')+'？',source:named[0],alternatives};
   const fields=matches.length&&matches.every(m=>m.source===matches[0].source&&m.field);
   return {clarify:fields?'请确认想看哪项指标。':'请确认要查看的对象和指标，当前无法唯一匹配可用的地图数据。',
     alternatives:fields?matches.map(m=>m.field):[],source:fields?matches[0].source:undefined};
 }
 const match=matches[0],create=declaration(action,match);
 const {source:s,field}=match;
 const {chart,details,selection,info,highlight}=action;
 const gesture={ChoraHistogram:'点一根柱子',ChoraRange:'拖动滑块',ChoraPie:'点饼图中的一块',ChoraBar:'点一个类别'}[chart];
 const steps=[];
 if(chart)steps.push(gesture+'，地图'+(highlight?'保留所有位置并突出匹配项':'只显示符合条件的位置')+'。点「重置筛选」恢复全部。');
 if(selection)steps.push('在地图上圈选，'+(details?'下方明细':'图表')+'只保留圈内记录。');
 if(details)steps.push('点击明细行，定位到对应位置。');
 if(info)steps.push('点击地图上的点，查看该对象的详情。');
 return {create,source:s,field,steps,required:[s.key,s.x,s.y,...(field?[field.name]:[])]};
}

export function checkInteraction(candidate,plan){
 if(candidate?.temporal)return validateTemporal(candidate,plan,applies);
 if(candidate?.clarify)throw Error(candidate.clarify);
 if(!candidate?.create)return;
 const source=plan.sources.find(s=>s.type===candidate.source.type);
 const layer=plan.layers.find(l=>l.source===source?.id&&l.visible!==false&&l.type==='Point');
 if(!source||!layer)throw Error('缺少可联动的点位地图，请核对对象和位置。');
 for(const wanted of candidate.create.nodes){
   const node=plan.nodes.find(n=>n.component===wanted.component&&n.source===source.id&&
     ['measure','dimension','device','bins'].every(k=>wanted.config[k]===undefined||wanted.config[k]===n.config[k]));
   if(!node||!sameCondition(layer,node))throw Error('请保留要求的'+wanted.name+'，并与地图使用同一数据范围。');
   if(wanted.component==='ChoraTable'){
     if(node.config.targetLayer!==layer.id||plan.filterBindings.some(b=>b.from===node.id&&b.scope==='view'))
       throw Error('明细未绑定到对应位置。');
   }else if(wanted.component==='ChoraInfoCard'){
     if(layer.action==='view'||plan.filterBindings.some(b=>b.from===layer.id&&b.scope==='view')||
       !plan.links.some(l=>l.from===layer.id+'.activeId'&&l.to===node.id+'.selectedDevice'))throw Error('点选位置未连接到详情。');
   }else{
     if(wanted.config.dimension&&(node.config.operation??(node.config.measure?'SUM':'COUNT'))!=='COUNT')
       throw Error('这里需要按类别统计记录数。');
     const binding={scope:'global',...plan.filterBindings.find(b=>b.from===node.id),source:source.id};
     const highlight=candidate.create.filterBindings[0].scope==='highlight';
     if(!applies(binding,layer,node.id)||highlight!==(binding.scope==='highlight'))throw Error('请核对选中图表后地图应筛选还是高亮。');
     if(candidate.create.nodes.some(n=>n.component==='ChoraTable')&&!plan.nodes.some(n=>n.component==='ChoraTable'&&
       n.source===source.id&&n.config.targetLayer===layer.id&&applies(binding,n,node.id)))throw Error('明细未随图表一起筛选。');
   }
 }
 if(candidate.create.controls.some(c=>c.tools)){
   const binding=plan.filterBindings.find(b=>b.from===layer.map)??{scope:'global'};
   if(!plan.controls.some(c=>c.map===layer.map&&c.tools?.includes('polygon')&&c.tools.includes('box')&&c.tools.includes('clear')))
     throw Error('地图缺少圈选工具。');
   if(binding.scope==='highlight'||plan.nodes.some(n=>n.source===source.id&&!applies({...binding,source:source.id},n,layer.map)))
     throw Error('请核对地图圈选后哪些记录需要一起筛选。');
 }
 if(candidate.create.controls.some(c=>c.component==='ChoraFilterControl')&&!plan.controls.some(c=>c.component==='ChoraFilterControl'))
   throw Error('地图缺少重置筛选入口。');
}
