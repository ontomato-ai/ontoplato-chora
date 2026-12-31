import {applies,byId,keySelector,scoped,shape} from '../src/multi/model.mjs';
import {checkComparison} from './compare.mjs';
import {defaultControls} from '../src/multi/contract.mjs';
import {coordinates} from '../src/spatial-assets.mjs';
import {aggregate} from '../src/widget-values.mjs';

// Recognise roles only from exact coordinate names/labels. Never pair fields
// across tables or use numeric ranges as evidence of an endpoint's identity.
const axis={longitude:'x',lng:'x',lon:'x',经度:'x',latitude:'y',lat:'y',纬度:'y'};
const prefixes={start:['source','origin','start','from','起点','出发地','始发地','起始'],
 end:['target','destination','dest','end','to','终点','目的地','到达地','结束']};
const normalized=s=>String(s??'').normalize('NFKC').toLowerCase().replace(/[\s_-]/gu,'').replace(/\((?:度|wgs84)\)$/u,'');
export function coordinatePair(fields,role){
 const found={x:new Set(),y:new Set()};
 for(const {name,label} of fields){
   for(const v of [name,label].map(normalized)){
     for(const prefix of prefixes[role]){
       if(!v.startsWith(prefix))continue;
       const suffix=v.slice(prefix.length);
       if(Object.hasOwn(axis,suffix))found[axis[suffix]].add(name);
     }
   }
 }
 const [x]=found.x,[y]=found.y;
 if(found.x.size===1&&found.y.size===1&&x!==y)return {x,y};
}

export function effectIntent(question){
 const t=question.normalize('NFKC').split(/[,;。!?\n]/u)
   .map(s=>s.replace(/(?:不要|不用|无需|不需要|不显示|不画|不做|取消|移除|去掉|不含|别画).*/u,'')).join(' ');
 const arc=/飞线|弧线流向|\bArc(?:Layer)?\b/iu.test(t);
 const pair=/双地图|双图(?![表层])|两(?:张|幅|个)地图|左图.*右图|右图.*左图|地图.{0,4}分屏|分屏.{0,4}地图/u.test(t);
 const independent=pair&&/(独立|分别|各自|互不影响).{0,8}(?:圈选|框选|筛选)|(?:圈选|框选|筛选).{0,8}(独立|互不影响)/u.test(t);
 const sync=pair&&/(同步|联动).{0,8}(?:视角|平移|缩放|视野|相机)|(?:视角|平移|缩放|视野|相机).{0,8}(?:同步|联动)/u.test(t)&&!/不同步/u.test(t);
 const top=pair&&/上方|顶部|顶端|最上面/u.test(t);
 const choose=pair&&arc&&/下拉|切换|(?:各自|独立|分别|两侧|左右).{0,8}选择/u.test(t);
 return {arc,pair,choose,independent,sync,box:pair&&/圈选|框选/u.test(t),top};
}

export function effectHints(want,b){
 const hints={};
 if(want.arc){
   hints.flows=b.sources.flatMap(s=>{
     const end=coordinatePair(b.fields[s.type]??[],'end');
     if(!s.x||!s.y||!end||new Set([s.x,s.y,end.x,end.y]).size!==4)return [];
     return [{source:s.type,x:s.x,y:s.y,layer:{type:'Arc',source:s.type,targetX:end.x,targetY:end.y}}];
   });
   hints.arcGuide='flows 仅为同一行两组坐标的候选。核对业务方向，使用 layer 的 targetX、targetY。无唯一候选时请核实实际列，不拼接无依据的位置。地图的 pitch 是倾角，background 可用 dark。若需起点，另加同源 Point。';
   hints.flowReferences=b.relations.flatMap(({parent,child})=>{
     const point=type=>b.sources.some(s=>s.type===type&&s.x&&s.y);
     if(!point(parent.type)||!point(child.type)||hints.flows.some(f=>f.source===child.type))return [];
     return [{source:child.type,field:child.field,targetSource:parent.type,key:parent.field}];
   });
   if(hints.flowReferences.length)hints.arcGuide+=' 起点记录用外键指向目标点时，可核对 flowReferences 后在 Arc 中使用 source 与 targetSource，两者均须放在 sources，不能与 targetX、targetY 混填。';
 }
 if(want.pair)hints.comparison={
   maps:['left','right'].map(id=>({id,name:id==='left'?'左图':'右图',syncGroup:'compare'})),
   instructions:'一个 create 中声明两张地图，各填 source 和 name。每层独立 id 及 map。按两个面对象比较时分别设 focus:{source:面来源,id:实际主键}，两侧分别添加 Polygon 及需要的点层。每侧独立圈选由工具绑定，顶部每个整图指标用 where 和 equals 限定一条主键记录。不要使用单图 rank。'
 };
 return hints;
}

// Compile an explicit, verified many-to-one lookup to the existing display
// contract. Do not keep a second dataset, a synthetic join key or row positions.
export function referenceArc(p,layer){
 const {targetSource,...item}=layer;
 const a=byId(p.sources,item.source),b=byId(p.sources,targetSource);
 const links=p.relations.filter(r=>r.kind==='key'&&r.from===b?.id&&r.to===a?.id&&r.left===b?.key);
 if(item.targetX!==undefined||item.targetY!==undefined||!a?.x||!a.y||!b?.x||!b.y||links.length!==1)
   throw Error('跨来源飞线需要起点记录唯一引用目标点主键，请核对已登记的直接关系与两侧坐标');
 const display=structuredClone(a.display);
 display.derived??=[];
 for(const [axis,value] of [['targetX',b.x],['targetY',b.y]]){
   const spec={kind:'lookup',source:b.id,key:b.key,field:links[0].right,value};
   const previous=display.derived.find(d=>Object.keys(spec).every(k=>spec[k]===d[k]));
   let as=previous?.as??'arc_'+axis;
   if(!previous){
     while(Object.hasOwn(display.labels,as))as+='_';
     display.derived.push({...spec,as});
     display.labels[as]=b.name+' · '+b.display.labels[value];
   }
   item[axis]=as;
 }
 p.sources=p.sources.map(s=>s===a?{...a,display}:s);
 return item;
}

// Fill only an entirely omitted endpoint from a unique readable pair.
export function bindArc(layer,s){
 const fields=Object.entries(s.display?.labels??{}).map(([name,label])=>({name,label}));
 const end=coordinatePair(fields,'end');
 if(layer.targetX===undefined&&layer.targetY===undefined&&end){
   layer.targetX=end.x;layer.targetY=end.y;
 }
 const {targetX:x,targetY:y}=layer;
 if(![x,y].every(k=>typeof k==='string'&&fields.some(f=>f.name===k))||
    new Set([s.x,s.y,x,y].filter(Boolean)).size!==(s.geometry?2:4))
   throw Error('飞线需同一行的有效起点、可读且不重复的终点经纬度列 targetX、targetY。请核对实际列名');
 if(end&&(x===end.y||y===end.x))throw Error('请核对飞线终点经纬度方向');
}

// Only new requests get automatic controls. Existing declarations keep their bindings.
export function preparePair(p,want,notes){
 if(!want.pair)return;
 if(p.maps.length!==2)throw Error('需要两张地图，在同一声明提供两个 maps 及各自的 layers.map，不能用单图排名替代');
 const controls=defaultControls(p).filter(c=>c.component==='ChoraMapControls');
 p.controls??=[];
 for(const m of p.maps){
   if(want.sync&&!m.syncGroup){
     m.syncGroup=p.maps.find(v=>v.syncGroup)?.syncGroup??'compare';
     notes.push(m.id+' 已按请求同步地图视角');
   }
   if(!want.box)continue;
   if(!m.source){
     const sources=new Set(p.layers.filter(l=>l.map===m.id&&l.visible!==false&&['Point','Arc'].includes(l.type)).map(l=>l.source));
     if(sources.size!==1)throw Error('请明确 '+m.id+' 的圈选数据源 maps.source');
     [m.source]=sources;
   }
   const current=p.controls.find(c=>c.map===m.id&&c.component==='ChoraMapControls');
   if(current){
     if(current.tools)current.tools=[...new Set([...current.tools,'box','clear',...want.sync?['zoom']:[]])];
   }else{
     const item=controls.find(c=>c.map===m.id);
     while(byId(p.controls,item.id))item.id+='_';
     p.controls.push({...item,name:m.name??m.id,tools:['zoom','box','clear','fit']});
   }
 }
 arrangePair(p,want,notes);
}

function arrangePair(p,want,notes){
 if(p.nodes.some(keySelector))return;
 const cards=p.nodes.filter(n=>n.component==='ChoraFormula'&&!n.layout&&
   (want.top||!n.panel&&(!n.side||n.side==='top')));
 const tools=p.maps.flatMap(m=>p.controls.filter(c=>c.component==='ChoraMapControls'&&!c.panel&&c.map===m.id));
 if(cards.some(n=>n.side&&n.side!=='top'||n.panel))notes.push('已按请求将两图的指标移到顶部');
 const ids=new Set([p.maps,p.layers,p.sources,p.controls,p.nodes,p.panels??[]].flat().map(t=>t.id));
 function place(items,id,component,columns){
   if(!items.length)return;
   while(ids.has(id))id+='_';
   (p.panels??=[]).push({id,component,side:'top',columns});
   for(const item of items){delete item.side;item.panel=id}
 }
 place(cards,'compareValues','ChoraControlBar',1);
 if(tools.length===2&&tools[0].map!==tools[1].map){
   p.controls=[...p.controls.filter(c=>!tools.includes(c)),...tools];
   place(tools,'compareTools','ChoraWidgetPanel',2);
 }
}

function checkPair(p,want){
 if(p.maps.length!==2||p.maps.some(m=>!p.layers.some(l=>l.map===m.id&&l.visible!==false&&l.opacity!==0)))
   throw Error('双图需要两个各有可见图层的地图容器');
 if(want.sync&&(!p.maps[0].syncGroup||p.maps[0].syncGroup!==p.maps[1].syncGroup))
   throw Error('两图同步视角需使用同一个 syncGroup');
 for(const m of p.maps){
   if(want.box&&(!m.source||!p.controls?.some(c=>c.component==='ChoraMapControls'&&c.map===m.id&&
      (!c.tools||c.tools.includes('box')&&c.tools.includes('clear')))))throw Error('每张地图需提供圈选来源与框选、清除工具');
   if(!want.independent)continue;
   const local=p.layers.filter(l=>l.map===m.id);
   for(const owner of [m,...local]){
     const rule={scope:'global',...p.filterBindings.find(b=>b.from===owner.id),source:owner.source};
     if(p.layers.some(l=>l.map!==m.id&&applies(rule,l,owner.id))||
        owner===m&&(!local.some(l=>applies(rule,l,m.id))||rule.scope==='highlight'))
       throw Error('独立圈选需将 '+owner.id+' 的 filterBindings 限定到本侧图层');
   }
 }
}

export function checkEffects(p,want,loaded,summary){
 const choose=want.choose||p.nodes.some(keySelector)&&p.maps.length===2;
 if(!want.arc&&!want.pair&&!choose)return;
 if(want.pair)checkPair(p,want);
 const linked=choose?checkComparison(p,loaded.data):new Set();
 const views=scoped(p,loaded.data,[]);
 if(want.arc||choose){
   const arcs=p.layers.filter(l=>l.type==='Arc'&&l.visible!==false&&l.opacity!==0&&l.width!==0&&l.speed!==0);
   if(!arcs.length)throw Error('需要可见动态 Arc 飞线，不能用普通点位、静态线或轨迹代替');
   for(const l of arcs){
     const s=byId(p.sources,l.source),rows=views[l.id].rows;
     if(linked.has(l.id)&&!rows.length&&byId(summary.layers,l.id)?.count===0)continue;
     if(!rows.length||byId(summary.layers,l.id)?.count!==rows.length)throw Error('飞线缺少完整有效的起终点，请核对坐标及范围');
     if(!rows.some(r=>{
       const a=shape(r,s).coordinates,b=coordinates(r,{longitude:l.targetX,latitude:l.targetY});
       return a[0]!==b[0]||a[1]!==b[1];
     }))throw Error('飞线起终点全部重合，无法展示流向');
   }
 }
 for(const layer of summary.layers)layer.map=byId(p.layers,layer.id).map;
 for(const widget of summary.widgets){
   const n=byId(p.nodes,widget.id);
   if(keySelector(n))widget.selected=n.config.initialValue;
   if(n.component!=='ChoraFormula'||n.config.related)continue;
   const {operation='COUNT',measure}=n.config;
   widget.value=aggregate(views[n.id].rows,measure,operation);
 }
}
