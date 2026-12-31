import {sourceAdvice,matchesCondition} from './minimal.mjs';
import {requestedFacts} from './request-coverage.mjs';

const norm=text=>text.normalize('NFKC').trim();
const singular=/只关心|只看|只想|单个|单独|这台|这个|该台|该对象|定位|找[到出]?|详情|属性|查询?|位置|在哪|看看|显示|展示/;
const separate=/分别|各自|对照|对比|比较|比一比|两边|并排|分屏|左右|左边|右边/;
const otherView=/热力|网格|六边形|聚合|回放|轨迹|饼图|趋势|排行|分组|占比|同步视角|三维|自定义|所有字段|全部属性/;

// Match only registered names. An ambiguous short label must never select the first geometry.
function areasIn(text,zones){
 const hits=[];
 for(const {id,name} of zones){
  const full=norm(name),short=full.replace(/\([^()]*\)$/u,'').trim();
  const label=text.includes(full)?full:short;
  const index=text.indexOf(label);
  if(!label||index<0)continue;
  if(hits.some(h=>index<h.end&&index+label.length>h.index))return null;
  hits.push({id,name,index,end:index+label.length});
 }
 return hits.sort((a,b)=>a.index-b.index).map(({id,name})=>({id,name}));
}
function ranges(text,zones){
 const areas=areasIn(text,zones);
 if(!areas)return;
 const keys=[...new Set(text.match(/(?<![\w-])[A-Za-z][A-Za-z0-9]*(?:[-_][A-Za-z0-9]+)*[-_]\d+(?![\w-])/g)??[])];
 if(areas.length&&keys.length)return;
 if(areas.length===1||areas.length>1&&separate.test(text))return {areas:true,targets:areas};
 if(keys.length===1&&(singular.test(text)||text===keys[0])&&!separate.test(text))
   return {areas:false,targets:keys.map(id=>({id,name:id}))};
}

const positive=question=>norm(question).split(/[，,。；;]/u)
 .filter(s=>!/^(?:不要|不用|无需|不需要|不看)/.test(s.trim())).join('，');

// Enforce a recognized range independently of whether the short component menu was applicable.
export function requireRange(question,b,zones,plan){
 const range=ranges(positive(question),zones);
 if(!range)return;
 if(plan.maps?.length!==range.targets.length||plan.maps.some((map,i)=>{
   const source=plan.sources.find(s=>s.id===map.focus?.source);
   return !source||map.focus.id!==range.targets[i].id||
     (range.areas?source.kind!=='zones':source.kind==='zones'||b.focus?.anchor&&source.type!==b.focus.anchor);
 }))throw Error('请按本轮指定范围逐图设置 maps.focus 的来源和实际主键，禁止返回全量数据');
}

// Range, point layer, predicates, interactions and widgets are independent choices.
// Discovery does not read any business rows. Creation rechecks the primary key against live data.
export function focusMenu(question,b,zones,visible){
 if(!b.focus||requestedFacts(question,b).length)return;
 const text=positive(question);
 if(otherView.test(text))return;
 const range=ranges(text,b.zones?zones:[]);
 if(!range)return;
 const advice=sourceAdvice(text,b);
 if(advice&&advice.sources.length!==1)return;
 const source=b.sources.find(s=>s.type===(advice?.sources[0]??b.focus.anchor));
 if(!source?.key||!source.x||!source.y||!visible(source.type))return;
 const {areas,targets}=range;
 const items=[{id:'positions',component:'ChoraPointLayer',name:source.name+'位置'}];
 const add=(id,component,name,extra={})=>items.push({id,component,name,...extra});
 if(/圈选|框选|选区/.test(text))add('selection','ChoraMapControls','分别圈选和清除');
 if(/属性|详情|信息|资料/.test(text)&&targets.length===1)
  add('properties','ChoraInfoCard',source.name+'详情',{device:source.key});
 if(areas&&/边界|区界|轮廓/.test(text))add('borders','ChoraPolygonLayer','区域边界');
 const rules=b.predicates.filter(r=>r.type===source.type);
 const matched=rules.filter(r=>matchesCondition(text,r));
 if(matched.length>1)return;
 for(const r of matched)add('condition'+rules.indexOf(r),'ChoraPointLayer',r.title,{predicate:r.title,field:r.field,equals:r.equals});
 if(/高亮|突出|标红/.test(text)&&!matched.length)return;
 const scopes=targets.map(({name,id})=>({name,id,source:areas?'areas':source.type}));
 return {source:source.type,key:source.key,areas,scopes,items,pick:items.map(i=>i.id)};
}

export function expandFocus(menu,request){
 if(!Array.isArray(request.pick)||Object.keys(request).some(k=>!['title','pick'].includes(k)))
   throw Error('请使用本轮候选 title 和 pick，定制地图请使用完整声明');
 const {source,key,items,areas,scopes}=menu;
 const selected=new Set(request.pick);
 if(!selected.has('positions')||selected.size!==request.pick.length||
   request.pick.some(k=>!items.some(c=>c.id===k)))throw Error('请保留位置图层，只能选择本轮不重复的候选项');
 const sources=[source],maps=[],layers=[],controls=[],nodes=[];
 if(areas)sources.push({kind:'zones',id:'areas'});
 for(const [i,scope] of scopes.entries()){
  const map='view'+i;
  maps.push({id:map,name:scope.name,source,focus:{source:scope.source,id:scope.id}});
  if(selected.has('borders'))layers.push({id:'boundary'+i,map,source:'areas',type:'Polygon',name:scope.name});
  for(const item of items.filter(c=>selected.has(c.id)&&c.component==='ChoraPointLayer')){
   const point={id:item.id+'_'+i,map,type:'Point',source,name:item.name};
   layers.push(item.predicate?{...point,predicate:item.predicate}:{...point,color:'#116b96'});
  }
  const tools=selected.has('selection')?['box','clear','fit']:['fit','zoom'];
  controls.push({id:'tools'+i,component:'ChoraMapControls',map,name:scope.name,side:'top',tools});
 }
 for(const item of items.filter(c=>selected.has(c.id)&&c.component==='ChoraInfoCard'))
  nodes.push({id:item.id,name:item.name,component:item.component,source,side:'right',config:{device:key}});
 return {title:request.title,app:{},sources,maps,layers,controls,nodes};
}

export function verifyFocus(menu,p,views){
 const object=p.sources.find(s=>s.type===menu.source);
 if(!object||p.maps.length!==menu.scopes.length||p.sources.some(s=>s!==object&&(!menu.areas||s.kind!=='zones')))
   throw Error('地图范围数量或主来源不符，请核对本轮对象与区域');
 return p.maps.map((map,index)=>{
  const scope=menu.scopes[index];
  const focus=p.sources.find(s=>s.id===map.focus?.source);
  if(!focus||map.focus.id!==scope.id||(menu.areas?focus.kind!=='zones':focus.id!==object.id))
    throw Error('请按本轮顺序在 maps.focus 指定来源和实际主键，不能用搜索框替代');
  const layers=p.layers.filter(l=>l.map===map.id&&l.source===object.id&&l.type==='Point'&&l.visible!==false);
  const pins=layers.find(l=>!l.where);
  if(!pins)throw Error('缺少可见的对象位置图层');
  const rows=views[pins.id].rows;
  if(!menu.areas&&(rows.length!==1||rows[0][object.key]!==scope.id))throw Error('指定对象未唯一定位');
  const counts={};
  for(const item of menu.items){
    if(item.id==='properties'&&!p.nodes.some(n=>n.component===item.component&&n.source===object.id&&
      n.config.device===object.key&&views[n.id].rows.length===1))throw Error('请用来源主键配置详情卡的 device 字段');
    if(item.id==='selection'&&!p.controls.some(c=>c.component===item.component&&c.map===map.id&&
      (!c.tools||c.tools.includes('clear')&&c.tools.includes('box'))))throw Error('每张地图都需要独立的圈选与清除工具');
    if(item.predicate){
      const marked=layers.find(l=>l.where===item.field&&l.equals===item.equals&&l.color!==pins.color);
      if(!marked||layers.indexOf(marked)<layers.indexOf(pins))throw Error('请在位置图层上方保留醒目的登记条件图层');
      counts[item.name]=views[marked.id].rows.length;
    }
  }
  return {map:map.id,name:scope.name,positions:rows.length,counts};
 });
}
