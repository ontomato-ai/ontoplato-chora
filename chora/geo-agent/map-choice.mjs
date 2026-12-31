import {sceneChoices} from './map-scene.mjs';
import {operationRequested} from './widget-evidence.mjs';
import {joinPath} from './join-path.mjs';
import {condition} from './join-condition.mjs';
export {condition};
import {joinLabels,checkJoin} from './map-join.mjs';
import {componentConfig,widgetGroup} from './map-components.mjs';
import {controls,inputs,panels,sides} from '../src/multi/contract.mjs';
import {catalogue,describe} from '../portable/new-map.mjs';


const normalized=s=>s.normalize('NFKC').replace(/\s+/g,'').replaceAll('地铁线路','地铁轨道').replaceAll('公交车站','公交站');
const exact=(obj,keys)=>obj&&typeof obj==='object'&&!Array.isArray(obj)&&Object.keys(obj).every(k=>keys.includes(k));
const safeWord=w=>typeof w==='string'&&w.trim()===w&&!!w&&!/[\x00-\x1f]/.test(w);
function requireValue(ok){
 if(!ok)throw Error('请核对当前可用来源、字段和筛选条件');
}
export function checkChoice(layer,fields,q,replay=false){
 requireValue(exact(layer,['type','cue','filter','widgets','measure','join','view','scene','presentation'])&&safeWord(layer.type)&&safeWord(layer.cue));
 if(Object.hasOwn(layer,'filter'))requireValue(!!layer.filter);
 if(layer.join!==undefined){
   checkJoin(layer.join,q);
   fields=new Set([...fields,...Object.keys(joinLabels(layer.join))]);
 }
 const matches=layer.filter?condition(layer.filter,fields,q,0,replay):()=>true;
 if(Object.hasOwn(layer,"measure"))requireValue(fields.has(layer.measure));
 requireValue(Array.isArray(layer.widgets));
 const bindings=new Set();
 widgetGroup(layer.widgets);
 for(const w of layer.widgets){
   requireValue(exact(w,['component','field','config','panel','side'])&&typeof w.component==='string');
   requireValue(w.panel===undefined||Object.hasOwn(panels,w.panel));
   requireValue(w.side===undefined||sides.includes(w.side));
   const input=Object.hasOwn(inputs,w.component);
   const cfg=!['ChoraControlBar','ChoraWidgetPanel'].includes(w.component)&&!Object.hasOwn(controls,w.component)?componentConfig(w,fields):null;
   const key=JSON.stringify([w.component,input?cfg.dimension:null]);
   if(bindings.has(key)&&w.component==='ChoraFormula')
     throw Error('请核对重复组件。若要同一数值字段的上下界，可使用一个 ChoraRange，config.measure 绑定该字段，结果包含最小值和最大值。不同口径不可合并。');
   if(bindings.has(key))throw Error('请核对重复组件，只有绑定不同字段的输入控件可重复');
   bindings.add(key);
   if(q&&w.component==='ChoraComparativeFormula'&&w.config?.operation&&
     !operationRequested(w.config.operation,q))
       throw Error('请核对 ChoraComparativeFormula 的 operation，原话没有对应的汇总依据。保留已核对的 join、filter 和 widgets 数组，移除无依据的汇总组件，使用明细呈现各对象的实际值。');
 }
 return matches;
}
export async function inspectSources(api,types){
 const list=await catalogue(api);
 if(!types.length)return list.map(s=>[s.id,s.name.split('\n')[0]]);
 const result=[];
 for(const type of new Set(types)){
   requireValue(list.some(c=>c.id===type));
   const c=await describe(api,type);
   result.push([type,c.attrs.map(f=>[f.name,f.attrDesc,f.type,!!f.primaryKey])]);
 }
 return result;
}
export async function choose(api,question,choices){
 const text=question.normalize('NFKC'),titles=[...text.matchAll(/《([^《》\n]+)》/g)];
 const q=text.replace(/《[^》]*》/g,'').replace(/验收编号.*$/,'').trim();
 requireValue(titles.length<=1&&/(地图|制图|画图|分布图)/.test(q)&&/保存|存为草稿|加入我的地图/.test(q));
 requireValue(!/发布|共享|删除|只读|预览|不保存|覆盖原|缓冲区|去重/.test(q));
 requireValue(Array.isArray(choices)&&choices.length&&new Set(choices.map(c=>c.type)).size===choices.length);
 const list=await catalogue(api),layers=[];
 for(const choice of choices){
   requireValue(safeWord(choice.cue));
   const cue=normalized(choice.cue);
   const matches=list.filter(c=>normalized(c.name.split("\n")[0]).includes(cue)||c.id===cue);
   const selected=matches.find(c=>c.id===choice.type);
   requireValue(selected&&normalized(q).includes(cue)&&(matches.length===1||normalized(selected.name.split("\n")[0])===cue));
   const c=await describe(api,choice.type);
   checkChoice(choice,new Set(c.attrs.map(a=>a.name)),q);
   let left=choice.type;
   for(const j of joinPath(choice)){
     const phrase=normalized(j.cue);
     const hits=list.filter(r=>normalized(r.name.split('\n')[0]).includes(phrase));
     requireValue(hits.length===1&&hits[0].id===j.type&&normalized(q).includes(phrase));
     if(j.op==='key'){
       for(const [type,key] of [[left,j.field],[j.type,j.key]]){
         const info=type===choice.type?c:await describe(api,type);
         requireValue(info.attrs.some(a=>a.name===key&&(q.includes(key)||a.attrDesc&&q.includes(a.attrDesc))));
       }
     }
     left=j.type;
   }
   layers.push(choice);
 }
 const criteria=q.replace(/(?:仅保留|只保留|只显示)(?:匹配|命中|未匹配|未命中)/g,'').replace(/(?:范围|日期|类别|数值|数字|时间|交互|可|名称|单日|条件)筛选|筛选器|筛选控件|筛选条件(?:汇总|栏|面板|控件)|筛选条|筛选框/g,'');
 if(/筛选|仅保留|只保留|只显示|名称包含|大于|小于|至少|至多|不超过|不低于|以上|以下|[<>]/.test(criteria))
   requireValue(layers.some(l=>l.filter||joinPath(l).some(j=>j.filter)));
 if(/柱状图/.test(q))requireValue(layers.some(l=>l.widgets.some(w=>w.component==='ChoraBar')));
 if(/明细表/.test(q))requireValue(layers.some(l=>l.widgets.some(w=>w.component==='ChoraTable')));
 if(/(?:仅保留|只保留|只显示)(?:匹配|命中)/.test(q))requireValue(layers.some(l=>l.join?.keep==='matched'));
 if(/关联查询|空间连接|半径|相交|最近的|落在|按键关联/.test(q))requireValue(layers.some(l=>l.join));
 for(const [requested,kind] of [[/分类对比/,'ChoraComparativeCategory'],[/占比对比/,'ChoraComparativePie'],[/指标对比|对比.{0,8}指标/,'ChoraComparativeFormula'],[/时间趋势图/,'ChoraTimeSeries'],[/飞线/,'ChoraArcLayer']]){
   if(requested.test(q))requireValue(layers.some(l=>l.view?.component===kind||l.widgets.some(w=>w.component===kind)));
 }
 if(/饼图/.test(q))requireValue(layers.some(l=>l.widgets.some(w=>w.component==='ChoraPie')));
 if(/叠加|联合制图/.test(q)&&!layers.some(l=>l.join))requireValue(layers.length>1);
 if(/数字卡|数量卡/.test(q))requireValue(layers.some(l=>l.widgets.some(w=>w.component==='ChoraFormula')));
 const name=titles[0]?.[1].trim()??layers.map(l=>l.cue).join('与')+'分布图';
 requireValue(safeWord(name));
 return {name,spec:{layers:sceneChoices(layers,q)}};
}
