import {joinPath} from '../../geo-agent/join-path.mjs';
import {matchDirectory,countRule} from './source-match.mjs';
import {plain,checkPlan} from '../../src/multi/model.mjs';
import {sameConfig} from '../../src/spatial-assets.mjs';
import {identity} from '../../portable/protocol.mjs';
import {inspectSources} from '../../geo-agent/map-choice.mjs';
import {design,selections} from '../../geo-agent/design.mjs';
import {sessionTiles} from './session-tiles.mjs';

export function sourceTurn(text){
 if(/别|不要|不需要|无需|新地图|另一张|换个|标题|颜色|样式|另一个问题|重新画|不用|不必|禁止|取消|另做|删除|发布|保存|新建|另画|如果|怎么操作|如何操作|能否|步行|路网|骑行|驾车/.test(text))return;
 const rule=countRule(text);
 if(rule)return rule;
 const spatial=text.match(/(?:每个|每座|每条|每片|每家|各个)(.+?)(?:范围内有多少|里面有多少|被哪些|与哪些|距离最近的)(.+?)(相交|交叠|穿过|穿越|贯穿)?[？?。]?$/);
 if(spatial&&!/米|只看|排除|至少|超过|不含|平均/.test(text)){
   const op=spatial[3]?(/穿/.test(spatial[3])?'crosses':'intersects'):text.includes('距离最近的')?'nearest':/范围内有多少|里面有多少/.test(text)?'within':null;
   if(op)return {kind:'source',text,op,subject:spatial[1],target:spatial[2]};
 }
 const distances=[...text.matchAll(/(\d+(?:\.\d+)?)\s*(公里|千米|米)/g)];
 const resize=/(?:改成|改为|换成|扩大到|缩小到|调整为|改到|重新按|改按)/.test(text);
 const add=/(?:叠加|加进来|加上|加入|接入|也看一下|一起看|也放进|也纳入)/.test(text);
 const nearby=/周边|周围|半径|范围内|米内/.test(text)&&/多少|几家|几个|统计|数量|关联|重算/.test(text);
 if(resize&&!/半径|米内|范围|周围|周边|关联/.test(text))return;
 if(!add&&!(resize&&distances.length)&&!(nearby&&/它们|每个|各个|这些|这批|当前|继续|再看/.test(text)))return;
 if(/前\d|只看|仅限|排除|大于|小于|超过|以内且|至少|不含|最近|重新生成/.test(text))return;
 if(!distances.length&&add&&!nearby)return {kind:'source',text};
 if(distances.length!==1||/[-负]\s*\d|\d\s*到\s*\d/.test(text))return {kind:'clarify',message:'请给出一个明确的直线半径。'};
 const [,amount,unit]=distances[0],meters=Number(amount)*(unit==='米'?1:1000);
 if(!Number.isFinite(meters)||meters<=0)return {kind:'clarify',message:'请输入大于零的直线半径。'};
 return {kind:'source',text,meters,resize};
}
const unique=(items,message)=>{
 if(items.length!==1)throw Error(message);
 return items[0];
};
export function sourceChoices(turn,config,directory){
 const next=plain(config);
 const hits=matchDirectory(turn.text,directory);
 const named=hits.map(({id,name})=>[id,name]);
 if(turn.rule){
   const candidates=next.filter(c=>c.join&&(!hits.length||hits.some(h=>h.id===c.type)));
   const left=unique(candidates,'请指明一个已有关联的来源。');
   left.filter=left.filter?{all:[left.filter,turn.rule]}:turn.rule;
   return {next,index:next.indexOf(left),label:turn.label};
 }
 const extra=named.filter(([type])=>!next.some(c=>c.type===type));
 if(!turn.meters&&!turn.op){
   const [type,name]=unique(extra,'请明确要加入的一个新业务来源，使用当前可读的完整名称。');
   next.push({type,widgets:[]});
   return {next,label:'叠加「'+name+'」'};
 }
 const previous=next.filter(c=>c.join?.op==='radius');
 const subject=turn.subject??turn.text.split(/周围|周边|半径|范围内/)[0];
 const subjects=matchDirectory(subject,directory);
 const namedLeft=next.filter(c=>subjects.some(h=>h.id===c.type));
 if(turn.subject&&!namedLeft.length)throw Error('请指明当前地图中的统计主体。');
 const options=namedLeft.length?namedLeft:turn.resize?previous:next;
 const points=options.filter(c=>!c.view||c.view.component==='ChoraPointLayer');
 const left=unique(options.length>1&&new Set(options.map(c=>c.type)).size===1?points:options,'请指明按哪个来源逐项统计。');
 if(left.join&&left.join.op!=='radius')throw Error('当前来源已有其他关联，请保留原有统计口径。');
 const suffix=turn.target??turn.text.match(/(?:周围|周边|半径|范围内)(.*)$/)?.[1];
 const right=suffix?matchDirectory(suffix,directory):hits;
 const targets=right.filter(h=>h.id!==left.type).map(h=>[h.id,h.name]);
 const prior=left.join?.type;
 const [type,name]=unique(targets.length?targets:turn.resize&&prior?directory.filter(([t])=>t===prior):[],
   '请指明一个可读的周边业务来源。');
 if(prior&&type!==prior)throw Error('原关联对象不同，请单独建立新的分析。');
 if(turn.op){
   if(left.join||type===left.type)throw Error('当前来源已有其他关联或目标重复。');
   left.join={type,op:turn.op,keep:'all'};
   const verb={crosses:'有穿越关系的',nearest:'最近的',within:'范围内的',intersects:'相交的'}[turn.op];
   return {next,index:next.indexOf(left),label:directory.find(([t])=>t===left.type)[1]+verb+name};
 }
 const old=left.join?.meters;
 left.join={...left.join,type,op:'radius',keep:left.join?.keep??'all',meters:turn.meters};
 const base=directory.find(([t])=>t===left.type)?.[1];
 return {next,label:base+'周围的'+name+'，直线半径'+(old?old+' → ':'')+turn.meters+' 米',index:next.indexOf(left)};
}
export function mergeSources(current,fresh,index){
 const plan=plain(current);
 for(const [i,source] of fresh.sources.entries()){
   if(i<plan.sources.length){
     const prev=plan.sources[i];
     if(prev.id!==source.id||prev.type!==source.type||prev.key!==source.key||
       prev.x!==source.x||prev.y!==source.y||prev.geometry!==source.geometry)throw Error('原来源绑定已变化。');
     plan.sources[i]=source;
   }else{
     plan.sources.push(source);
     plan.layers.push(...fresh.layers.filter(l=>l.source===source.id));
   }
 }
 if(index!==undefined){
   const source=plan.sources[index];
   const layer=plan.layers.find(l=>l.source===source.id&&l.type==='Point');
   const nearest=source.display.labels.distanceM&&!source.display.labels.matchValue;
   if(layer&&!layer.measure)layer.measure=nearest?'distanceM':'matchCount';
   const hasCount=plan.nodes.some(n=>n.source===source.id&&n.config?.measure==='matchCount'&&n.config.operation==='SUM');
   if(!hasCount&&!nearest){
     let id='pairs'+index;
     while(plan.nodes.some(n=>n.id===id))id+='x';
     plan.nodes.push({id,source:source.id,name:source.name+' · 关联对数',component:'ChoraFormula',config:{operation:'SUM',measure:'matchCount'},side:'top'});
     plan.filterBindings.push({from:id,scope:'source'});
   }
 }
 delete plan.choraLayers;
 checkPlan(plan);
 return plan;
}
export async function proposeSources(item,state,turn,api,signal){
 if(!item.ref||item.session?.live||item.session?.board)throw Error('仅可在未发布的会话地图中调整来源。');
 const base=JSON.stringify(state.p);
 const directory=await inspectSources(api,[]);
 const {next,label,index}=sourceChoices(turn,item.config,directory);
 const question=sourceQuestion(item,next);
 const result=await design(api,next,question,signal);
 const plan=mergeSources(JSON.parse(base),result.plan,index);
 const choraLayers=selections(next,directory);
 const tileStore=await sessionTiles(plan,result.data,next,signal);
 if(!sameConfig(await identity(api),item.owner))throw Error('身份已变化，请重新打开地图。');
 const summary=result.facts.summary[index??next.length-1];
 const lines=[label+'，'+summary.shown+' 条记录'+(index===undefined?'':'，共 '+summary.pairs+' 对关联')];
 return {base,lines,rebind:{...result,plan,question,choraLayers,tileStore,expanded:true,originalQuestion:item.originalQuestion??item.question}};
}
function sourceQuestion(item,config){
 const radii=[];
 function evidence(expr){
   if(expr?.field==='matchCount'&&Number.isSafeInteger(expr.value))radii.push('关联数量条件'+expr.value);
   expr?.all?.forEach(evidence);
 }
 for(const layer of config){
   evidence(layer.filter);
   const j=layer.join;
   if(j?.op==='radius')radii.push('直线半径'+j.meters+'米');
   else if(j&&['nearest','within','intersects','crosses'].includes(j.op))radii.push({crosses:'穿越',nearest:'最近',within:'范围内',intersects:'相交'}[j.op]);
 }
 return [item.originalQuestion??item.question,...new Set(radii)].join('。');
}
export async function resumeSources(api,item,plan,layers,signal){
 const config=layers.map(({cue,join,...layer})=>{
   let parent=layer;
   if(join)for(const {cue:label,...binding} of joinPath({type:layer.type,join})){
     parent.join=binding;
     parent=binding;
   }
   return layer;
 });
 const current=selections(config,await inspectSources(api,[]));
 if(!sameConfig(current,layers))throw Error('来源目录已变化');
 const question=sourceQuestion(item,config);
 const result=await design(api,config,question,signal);
 if(!sameConfig(plan.sources,result.plan.sources))throw Error('来源字段已变化');
 const tileStore=await sessionTiles(plan,result.data,config,signal);
 return {...item,...result,originalQuestion:item.question,plan,question,choraLayers:layers,tileStore,expanded:true};
}
