import {conditionLogic} from '../src/multi/condition-groups.mjs';
import {briefTerms,bindTerms,criteriaFor,sceneOf,sceneWidgets} from '../src/multi/brief.mjs';
import {compareRows} from '../src/multi/attention.mjs';
import {plain,sourceOf} from '../src/multi/model.mjs';
import {frames,parts,updateFrames,collisions,gap} from '../src/multi/free-geometry.mjs';
import {compatible} from '../src/multi/chart-mode.mjs';
import {metricRange} from '../src/multi/metric-focus.mjs';
import {sameConfig} from '../src/spatial-assets.mjs';
import {beautify} from './beautify.mjs';

const compact=text=>text.replace(/[\s，。、]/g,'');
const caption=label=>label.split(/[，,（(]/)[0].replace(/^模拟/,'');
export function interpret(p,rows,text){
 if(typeof text!=='string'||!text.trim()||text.length>160||/发布|删除|保存|权限|脚本|不要|不想|别|取消|隐藏|筛掉|只看/.test(text))
   throw Error('请只说明关注的数值、高低和地图布局。具体金额范围请用筛选组件设置。');
 const goal=compact(text).replace(/每月租金|月租金|租金/g,'月租');
 const terms=briefTerms(text);
 if(terms){
   const options=[];
   for(const layer of p.layers.filter(l=>l.type==='Point'&&l.visible!==false)){
     const s=sourceOf(p,layer),data=rows[s.id]??[];
     const fields=Object.entries(s.display?.labels??{}).filter(([k])=>![s.x,s.y,s.key].includes(k))
       .map(([name,label])=>({name,label}));
     const criteria=bindTerms(terms,fields);
     if(!criteria||!compareRows(data,criteria).valid.length)continue;
     const {field,label,order}=criteria[0];
     options.push({layer:layer.id,source:s.id,map:layer.map,field,label,order,criteria,...conditionLogic(text,terms),
       name:caption(label),scene:sceneOf(text),large:/地图.{0,8}(大|主|优先)/.test(goal),text});
   }
   if(options.length!==1)throw Error('请核对各项指标是否属于同一个可见点层，并有完整可比的记录。');
   return options[0];
 }
 if(/需求|客流/.test(text)&&/租金|月租/.test(text))throw Error('请明确每个指标的高低方向，并使用当前点层已提供的数值。');
 if(/\d|或|[<>]/.test(text))throw Error('请核对每个指标和比较条件。');
 const high=/高|贵|最多|最大值|靠前/.test(goal),low=/低|便宜|最少|最小值/.test(goal);
 if(high===low)throw Error('请说明想突出高值还是低值，例如“突出月租高的门店”。');
 const matches=[];
 for(const layer of p.layers.filter(l=>l.type==='Point'&&l.visible!==false)){
   const source=sourceOf(p,layer);
   for(const [field,label] of Object.entries(source.display?.labels??{})){
     const name=caption(label);
     if(!name||!goal.includes(name)||[source.key,source.x,source.y].includes(field))continue;
     const data=rows[source.id]??[];
     const focus={field,order:high?'high':'low'};
     const range=metricRange(data,focus);
     if(!range||data.some(row=>row[field]!=null&&!Number.isFinite(row[field])))continue;
     matches.push({layer:layer.id,map:layer.map,source:source.id,field,label,name,order:focus.order});
   }
 }
 if(matches.length!==1)throw Error(matches.length?'有多个对应字段，请先明确要展示的图层。':'当前地图未找到唯一可用的点位数值，请使用本图的指标名称。');
 const intent=matches[0];
 const large=/地图.{0,8}(?:大|主|优先|重点)|(?:主图|突出地图)|图表.{0,6}辅助/.test(goal);
 return {...intent,large,text};
}
export function businessQuestion(intent){
 return '根据这句要求选择展示方案：“'+intent.text+'”。可用指标为'+intent.name+'。独立判断重点方向（高值或低值）、版式（地图优先或图榜同屏）、风格（清透蓝、暮色暖橙或青绿街区）。仅输出四项中文名称，用逗号隔开，格式为指标，方向，版式，风格。';
}
export function focusLayout(p,intent,width,height){
 const cells=new Map(),existing=frames(p);
 const map=p.maps.find(m=>m.id===intent.map);
 const widgets=p.nodes;
 const chart=widgets.find(n=>n.source===intent.source&&compatible(n.component)&&n.config.measure===intent.field);
 const metric=widgets.find(n=>n.component==='ChoraFormula'&&n.source===intent.source);
 const filter=widgets.find(n=>n.component==='ChoraNumericControl'&&n.source===intent.source);
 const side=[filter,chart,metric].filter(Boolean);
 const sideWidth=1000-width-gap;
 if(!side.length)width=1000;
 cells.set(map.id,{x:0,y:0,w:width,h:height});
 if(width<1000){
   let y=0;
   for(const n of side){
     const h=n===chart?height-(side.length-1)*152:140;
     cells.set(n.id,{x:width+gap,y,w:sideWidth,h});y+=h+gap;
   }
 }
 let y=height+gap;
 const remaining=parts(p).filter(i=>!cells.has(i.id));
 const compact=remaining.filter(i=>side.includes(i));
 if(compact.length===3){
   cells.set(filter.id,{x:0,y,w:320,h:140});
   cells.set(metric.id,{x:0,y:y+140+gap,w:320,h:140});
   cells.set(chart.id,{x:320+gap,y,w:680-gap,h:280+gap});
   y+=280+2*gap;
 }else if(compact.length){
   const w=Math.floor((1000-(compact.length-1)*gap)/compact.length);
   compact.forEach((i,k)=>cells.set(i.id,{x:k*(w+gap),y,w,h:chart?280:145}));
   y+=(chart?280:145)+gap;
 }
 for(const i of remaining.filter(i=>!cells.has(i.id))){
   const h=i.component?280:420;
   cells.set(i.id,{x:0,y,w:1000,h});y+=h+gap;
 }
 for(const [id,b] of existing){
   if(b.locked)cells.set(id,b);
   else if(b.group)cells.get(id).group=b.group;
 }
 if(collisions(cells).size)throw Error('布局与锁定组件冲突，请先解锁位置或选择其他方案。');
 return cells;
}
function buildWidgets(next,intent,layer){
 const s=sourceOf(next,layer);
 const metrics=new Map([[intent.field,{field:intent.field,label:intent.label,order:intent.order}]]);
 for(const c of intent.criteria??[])metrics.set(c.field,c);
 for(const metric of metrics.values())addMetric(next,s,layer,metric,!!intent.criteria);
}
function addMetric(next,s,layer,{field:measure,label,order},conditioned){
 const dimension=layer.infoTitle||s.key;
 const operation=order==='high'?'MAX':'MIN';
 const add=(component,name,config)=>{
   if(next.nodes.some(n=>n.source===s.id&&n.component===component&&n.config.measure===measure&&n.config.operation===config.operation&&n.config.dimension===config.dimension&&n.conditionLayer===(conditioned?layer.id:undefined)))return;
   let id='focus'+component;
   while([...parts(next),...next.layers,...next.sources,...next.panels??[],...next.controls??[]].some(v=>v.id===id))id+='x';
   next.nodes.push({id,component,name,source:s.id,config,side:'bottom',...conditioned?{conditionLayer:layer.id}:{},...layer.where?{where:layer.where,equals:layer.equals}:{}});
 };
 add('ChoraFormula',label+' · 平均值',{measure,operation:'AVG'});
 add('ChoraBar',label+(operation==='MAX'?' · 各组最高值':' · 各组最低值'),{dimension,measure,operation,mark:'horizontal'});
}
export function focusedPlan(p,intent,style){
 const next=plain(p);

 const layer=next.layers.find(l=>l.id===intent.layer);
 if(!layer||layer.source!==intent.source||layer.map!==intent.map)throw Error('当前图层已经变化，请重新生成。');
 if(intent.build)buildWidgets(next,intent,layer);
 layer.metricFocus={field:intent.field,order:intent.order,theme:style.theme};
 if(intent.criteria){
   layer.metricFocus.criteria=criteriaFor(intent.criteria);
   if(intent.logic)layer.metricFocus.logic=intent.logic;
   const source=sourceOf(next,layer);
   const extras=intent.build?[]:sceneWidgets(intent.scene,source.id,layer.infoTitle||source.key,intent.criteria);
   for(const n of extras){
     if(next.nodes.some(v=>v.source===source.id&&v.component===n.component&&v.config.measure===n.config.measure&&
        (n.component!=='ChoraNumericControl'||v.config.dimension===n.config.dimension)))continue;
     while([...parts(next),...next.layers].some(v=>v.id===n.id))n.id+='x';
     if(layer.where)Object.assign(n,{where:layer.where,equals:layer.equals});
     next.nodes.push(n);
   }
 }
 updateFrames(next,focusLayout(next,intent,style.width,style.height));
 if(style.width<1000){
   for(const node of next.nodes){
     if(node.component==='ChoraBar'&&node.source===intent.source&&node.config.measure===intent.field)
       node.config.mark='horizontal';
   }
 }
 const batch=beautify(next,style.theme,false,true);
 return {...batch,base:JSON.stringify(p),identical:sameConfig(batch.next,p),comparison:true,
   theme:style.theme,layout:style.name,lines:[intent.text,style.name+' · 地图宽度 '+batch.next.maps.find(m=>m.id===layer.map).freeBox.w/10+'%',
     intent.criteria?intent.scene+' · '+(typeof layer.metricFocus.logic==='object'?'满足分组条件':layer.metricFocus.logic?'满足任一项':'各项同时满足')+(intent.build?'才突出，新增图表按同一批命中记录统计':'才突出，未命中时单项极值仅作对照'):intent.label+' · '+(intent.order==='high'?'数值越高':'数值越低')+'点越大，全部保留',
     style.width===1000?'地图占满首行，方便看空间分布':style.width>700?'图表与地图并排，方便逐项核对':'缩短地图，为筛选和明细留出空间']};
}

// Display only. Never select a data binding from assistant text.
function matchesCaption(p,intent,reply,name){
 if(reply===name)return true;
 if(!intent.build||!reply||!name)return false;
 const fold=s=>s.normalize('NFKC').toLowerCase().replace(/(?<=\d)\.(?=\d)|\s/g,'');
 if(fold(reply)!==fold(name))return false;
 const source=p.sources.find(v=>v.id===intent.source);
 const hits=Object.entries(source?.display?.labels??{}).filter(([key,label])=>
   [key,label].some(v=>fold(v)===fold(reply)));
 return hits.length===1&&hits[0][0]===intent.field;
}
export function businessPlan(p,intent,answer){
 const tokens=typeof answer==='string'&&answer.length<=240?answer.replace(/[。\s“”「」]/g,'').split(/[,，、]/):[];
 // Accept a labelled four-part answer only in its original slot and order.
 const heads=[/^指标(?:用|取|为|选用|[:：])/,/^方向(?:取|为|用|[:：])/,/^(?:版式|布局)(?:取|为|用|[:：])/,/^(?:风格|配色)(?:取|为|用|[:：])/];
 const name=intent.name.replace(/\s/g,'');
 const values=tokens.length===4&&tokens[0]!==name?tokens.map((v,i)=>v.replace(heads[i],'')):tokens;
 const theme=({'暮色暖橙':'ember','青绿街区':'jade','清透蓝':'blue'})[values[3]];
 const trusted=values.length===4&&matchesCaption(p,intent,values[0],name)&&values[1]===(intent.order==='high'?'高值':'低值')&&
   (intent.large?values[2]==='地图优先':['地图优先','图榜同屏'].includes(values[2]))&&typeof theme==='string';
 const first=trusted?theme:intent.scene==='汇报'?'ember':intent.scene==='分析'?'jade':'blue';
 const themes=[first,...['ember','jade','blue'].filter(k=>k!==first)];
 const styles=[
   {name:'全幅聚焦',width:1000,height:650},
   {name:'图榜同屏',width:760,height:650},
   {name:'紧凑总览',width:680,height:560}
 ];
 if(!intent.large&&(!trusted||values[2]==='图榜同屏'))styles.unshift(styles.splice(1,1)[0]);
 const origin=trusted?'助手建议':'本地建议';
 const variants=styles.map((style,i)=>({...focusedPlan(p,intent,{...style,theme:themes[i]}),origin}));
 return {...variants[0],variants,intent,origin,
   fallback:!trusted&&answer!==undefined?'助手回复与业务要求未完全匹配，已用原话生成本地预览。':''};
}
