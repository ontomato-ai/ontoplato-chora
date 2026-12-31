import {sourceLabel,fieldLabel,itemLabel} from '../src/business-labels.mjs';
import {h} from 'vue';
import {byId,scoped} from '../src/multi/model.mjs';
import {formatCardNumber} from '../src/widget-values.mjs';
import {boardCards,pairsFor,reading,portion} from './dashboard.mjs';

const operations={SUM:'求和',COUNT:'记录数',DISTINCT:'去重计数',AVG:'平均值',MAX:'最大值',MIN:'最小值'};
const number=v=>Number.isFinite(v)?formatCardNumber(v):'—';
const bar=ratio=>ratio==null?null:h('div',{class:'ce-track','aria-hidden':true},[
  h('i',{style:{width:ratio*100+'%'}})
]);

function pairValues(plan,pair,views){
  const values=pair.map(n=>reading(n,views));
  const [left,right]=values.map(r=>r.value);
  const diff=left==null||right==null?null:right-left;
  const label=diff==null?'—':(diff>0?'+':'')+number(diff);
  const positive=left!=null&&right!=null&&Math.min(left,right)>=0;
  const scale=positive?Math.max(left,right):null;
  const name=itemLabel(byId(plan.sources,pair[0].source),pair[0]);
  return {name,label,positive,scale,left,right};
}

// Preserve the actual widgets in their chosen panels. The comparison is derived,
// so changing the layout never relocates or duplicates a bound widget.
export function comparisonStrip(s){
  const p=s.p;
  if(p.maps.length!==2)return null;
  const pairs=pairsFor(p,boardCards(p));
  if(!pairs.length)return null;
  const scope=p.maps.map(m=>m.name||m.id);
  const title='差值 = '+scope[1]+' − '+scope[0];
  const items=pairs.map(pair=>{
    if(pair.some(n=>s.errors[n.source]||!s.rows[n.source]))return null;
    let values;
    try{values=pairValues(p,pair,s.views.value)}
    catch(error){return h('span',{role:'alert',key:pair[0].id},'无法计算差值。'+error.message)}
    const {name,label,positive,scale,left,right}=values;
    const text=scope[0]+' '+number(left)+' · '+scope[1]+' '+number(right);
    const suffix=/[（(][%％][）)]/.test(name)&&label!=='—'?' 个百分点':'';
    return h('section',{key:pair[0].id,class:'ce-pair',title:text,'aria-label':name+' '+text},[
      h('span',name),h('strong',{'data-difference':pair[0].id},label+suffix),
      positive?h('div',{class:'ce-bars','aria-hidden':true},[bar(scale?left/scale:0),bar(scale?right/scale:0)]):null
    ]);
  });
  if(!items.some(Boolean))return null;
  return {taken:new Set(),summary:h('div',{class:'ce-compare-strip'},[h('span',title),...items])};
}

function comparison(plan,pair,views,view){
  const {name,label,positive,scale,left,right}=pairValues(plan,pair,views);
  return h('section',{key:pair[0].id,class:'ce-pair','aria-label':name},[
    h('h3',name),
    ...pair.map((n,i)=>h('div',{class:['ce-reading',i?'ce-right':'ce-left']},[
      h('span',plan.maps[i].name||plan.maps[i].id),view(n),
      bar(positive?scale?[left,right][i]/scale:0:null)
    ])),
    h('div',{class:'ce-difference'},[
      h('span','差值'),h('strong',{'data-difference':pair[0].id},label)
    ])
  ]);
}

function currentCard(plan,node,views,initial,view){
  const current=reading(node,views),base=reading(node,initial);
  const ratio=portion(current,base);
  const source=byId(plan.sources,node.source);
  const measure=current.field&&fieldLabel(source,current.field);
  const caption=[sourceLabel(source),measure,operations[current.operation]].filter(Boolean).join(' · ');
  return h('section',{key:node.id,class:'ce-metric','aria-label':itemLabel(source,node)},[
    node.type?[h('h3',itemLabel(source,node)),h('strong',number(current.value))]:view(node),
    h('small',caption),bar(ratio),
    h('div',{class:'ce-baseline'},[
      h('span','初始范围 '+number(base.value)),
      ratio==null?null:h('b','占 '+number(ratio*100)+'%')
    ])
  ]);
}

export function boardView(s,view){
  const {p}=s,cards=boardCards(p),taken=new Set(cards.map(n=>n.id));
  const message=(text,role)=>({taken:new Set(),summary:h('p',{role},text)});
  if(p.sources.some(a=>s.errors[a.id]))return message('来源读取不完整，无法核对指标。','alert');
  if(p.sources.some(a=>!s.rows[a.id]))return message('正在读取应用…','status');
  try{
    const pairs=pairsFor(p,cards),paired=new Set(pairs.flat());
    const singles=cards.length?cards.filter(c=>!paired.has(c)):p.layers.filter(l=>l.visible!==false);
    const views=s.views.value;
    const initial=singles.length&&s.filters.size?scoped(p,s.data.value,[]):views;
    const title=pairs.length?'指标对比':cards.length?'指标概览':'图层记录';
    const pointNote=pairs.some(([n])=>/[（(][%％][）)]/.test(n.name))?'，百分数差值以百分点计':'';
    const scope=pairs.length?'差值 = '+(p.maps[1].name||p.maps[1].id)+' − '+(p.maps[0].name||p.maps[0].id)+pointNote:
      s.filters.size?'已筛选 · 与初始范围对照':'初始范围 · 按当前可读数据统计';
    return {taken,summary:h('section',{class:'ce-summary','aria-label':title},[
      h('header',[h('h2',title),h('span',scope)]),
      pairs.length?h('div',{class:'ce-metrics'},pairs.map(pair=>comparison(p,pair,views,view))):null,
      singles.length?h('div',{class:'ce-metrics'},singles.map(node=>currentCard(p,node,views,initial,view))):null,
      !pairs.length&&!singles.length?h('p','当前没有可见图层。'):null
    ])};
  }catch(e){
    return message('无法核对指标，已保留原图表。'+e.message,'alert');
  }
}
