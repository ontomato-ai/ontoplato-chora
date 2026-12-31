import {canonical,inputs} from '../src/multi/contract.mjs';
import {checkPlan,nameOf} from '../src/multi/model.mjs';

const kind=n=>canonical(nameOf(n.component));
const summary=new Set(['ChoraFormula',...Object.keys(inputs)]);
const chart=new Set(['ChoraCategory','ChoraPie','ChoraBar','ChoraComparativeCategory','ChoraComparativePie']);
const wide=new Set(['ChoraTable','ChoraTimeSeries']);
const sideLabel={left:'左',right:'右'};
const tableWords='(?:表格|清单|明细|列表|记录表|数据表)';
function requestedSide(question,side){
  const edge=sideLabel[side];
  if(!edge)return false;
  const position=edge+'(?:边|侧|栏|方)';
  const pattern=new RegExp(position+'.{0,12}'+tableWords+'|'+tableWords+'.{0,10}'+position);
  return question.split(/[，。；！,;\n]/).some(c=>pattern.test(c)&&!/(?:不要|别把|不放|无需|避免)/.test(c));
}

// Only arrange newly created maps. Existing drafts, edits and explicit comparison
// views retain their layout, node identity, bindings and original source order.
export function arrangePage(plan,question='',notes=[]){
  checkPlan(plan);
  if(!plan.nodes.length||plan.maps.length>1)return plan;
  const p=structuredClone(plan);
  p.panels??=[];
  const boxes=new Map(p.panels.map(b=>[b.id,b]));
  const ids=new Set([p.maps,p.sources,p.layers,p.controls??[],p.nodes].flat().map(x=>x.id));
  const changed=new Set();
  const groups={summary:[],trend:[],details:[]};
  const sideOf=n=>boxes.get(n.panel)?.side??n.side??'bottom';
  const focus=p.nodes.find(n=>['primary','split'].includes(n.layout));
  const preferred=focus??p.nodes.find(n=>kind(n)==='ChoraTable'&&requestedSide(question,sideOf(n)));
  for(const n of p.nodes){
    const type=kind(n),side=sideOf(n);
    if(boxes.get(n.panel)?.component==='ChoraFloatingPanel')continue;
    if(n===preferred){
      if(!focus)n.layout='split';
      continue;
    }
    if(wide.has(type)){
      if(side!=='bottom'||(n.panel&&n.layout!=='wide'))changed.add(n.name||n.id);
      n.layout='wide';
      groups[type==='ChoraTable'?'details':'trend'].push(n);
    }else if(summary.has(type)){
      if(side!=='top')changed.add(n.name||n.id);
      groups.summary.push(n);
    }else if(chart.has(type)&&!n.panel&&!['left','right'].includes(n.side)){
      n.side='right';
    }
  }
  const moved=new Set(Object.values(groups).flat());
  const used=new Set([...p.nodes.filter(n=>!moved.has(n)),...p.controls??[]].map(n=>n.panel));
  p.panels=p.panels.filter(b=>used.has(b.id)||!plan.nodes.some(n=>n.panel===b.id));
  for(const panel of p.panels)ids.add(panel.id);
  function group(key,component,side){
    if(!groups[key].length)return;
    const prefix='report_'+key;
    let id=prefix,i=0;
    while(ids.has(id))id=prefix+'_'+(++i);
    ids.add(id);
    p.panels.push({id,component,side,columns:1});
    for(const n of groups[key]){delete n.side;n.panel=id}
  }
  group('summary','ChoraControlBar','top');
  group('trend','ChoraDockPanel','bottom');
  group('details','ChoraDockPanel','bottom');
  if(changed.size)notes.push('已调整展示位置：'+[...changed].join('、')+'。指标和筛选置顶，趋势和明细通栏显示。');
  return checkPlan(p);
}

// Report only what was actually laid out. Never infer the position from the question.
export function detailHint(plan){
  const dock=plan.panels?.find(b=>b.component==='ChoraDockPanel'&&b.side==='bottom'&&b.columns===1&&
    plan.nodes.some(n=>n.panel===b.id&&n.layout==='wide'&&kind(n)==='ChoraTable'));
  if(!dock)return '';
  const tables=plan.nodes.filter(n=>n.panel===dock.id);
  if(tables.some(n=>kind(n)!=='ChoraTable'||n.layout!=='wide')||plan.controls?.some(c=>c.panel===dock.id))return '';
  return tables.length>1?'明细在地图下方通栏展示，点击标签切换表格。':'明细表在地图下方通栏展示。';
}
