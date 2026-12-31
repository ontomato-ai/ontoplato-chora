// Semantic roles describe the current definition, independently of the map's business vocabulary.
import {canonical,inputs} from '../src/multi/contract.mjs';
import {nameOf} from '../src/multi/model.mjs';

const roles=[
 ['count',/总数|个数|数量|有多少个|计数|数目|家数/],
 ['table',/明细表?|信息列表|详细信息|详情|清单|列表|表格|信息/],
 ['filter',/区间|范围|筛选器?|过滤器?|滑块/],
 ['metric',/指标卡?|数字卡?|统计卡|数值卡/],
 ['layer',/图层/],['map',/主地图|地图|底图/]
];
const clean=s=>s.replace(/[（(][^（）()]*[）)]/g,'').replace(/[“”「」\s]/g,'').toLowerCase();
function profile(p,o){
 const item=p[o.key][o.index-1],source=p.sources.find(v=>v.id===item.source);
 const kind=canonical(nameOf(item.component||'')),cfg=item.config??{};
 const fields=[cfg.dimension,cfg.measure,cfg.x,cfg.y,...(Array.isArray(cfg.displayColumns)?cfg.displayColumns:[])]
   .filter(k=>typeof k==='string').map(k=>source?.display?.labels?.[k]||k);
 const role=o.key==='maps'?'map':o.key==='layers'?'layer':kind==='ChoraTable'?'table':
   kind==='ChoraFormula'?(cfg.operation==='COUNT'||!cfg.operation&&!cfg.measure?'count':'metric'):
   Object.hasOwn(inputs,kind)?'filter':'chart';
 const positions=o.nick.filter(t=>/^(上面|下面|左边|右边)/.test(t));
 const purpose=({
   ChoraPlayback:'按时间拖动或回放，选择时刻',ChoraTable:'逐条查阅记录',ChoraPie:'按类别显示构成比例',
   ChoraDateRangeControl:'按起止日期筛选',ChoraTimeSeries:'按时间展示数值变化的折线趋势',
   ChoraTextControl:'输入文字搜索',ChoraRange:'拖动选择数值区间',ChoraBar:'比较各类别的数值大小'
 })[kind]||'';
 return {purpose,id:o.id,label:o.label,type:o.type||o.kind,role,fields,source:source?.name||'',
   operation:cfg.operation||'',position:positions[0]||item.side||'',positions};
}
function stem(text,role){
 let s=clean(text).replace(/^(?:当前|这个|那个|所有|全部|显示|关于)/,'');
 for(const [type,re] of roles)if(role===type||role==='count'&&type==='metric')s=s.replace(re,'');
 if(role==='count')s=s.replace(/数$/,'');
 return s.replace(/的|那个|这个/g,'');
}
export function spatialMap(p,list,phrase){
 const side=/^(左|右)(?:手)?(?:边|侧|面)?(?:的)?(?:那|这)?(?:张|幅|个)?(?:地?图)?$/.exec(phrase)?.[1];
 if(!side||p.maps.length<2)return;
 const maps=list.filter(o=>o.key==='maps');
 if(p.freeBoard)return maps.find(o=>o.nick.includes(side+'边地图'));
 if(p.maps.length===2)return maps[side==='左'?0:1];
}
function semanticMatches(candidates,phrase){
 const positional=candidates.filter(v=>v.positions.includes(phrase.replace(/那个|这个|那张|这张/g,'')));
 if(positional.length)return positional;
 const role=roles.find(([,re])=>re.test(phrase))?.[0];
 const pool=role?candidates.filter(v=>v.role===role||role==='metric'&&v.role==='count'):candidates;
 const subject=stem(phrase,role);
 if(!subject)return pool;
 const byLabel=pool.filter(v=>stem(v.label,v.role)===subject);
 if(byLabel.length)return byLabel;
 return pool.filter(v=>[...v.fields,v.source].some(key=>clean(key)===subject));
}

export function chatTarget(p,list,phrase,action,side,index,choice){
 const allowed=list.filter(o=>side?o.key!=='layers':
   /底图|深色|浅色|街道/.test(action)?o.key==='maps':
   /^(?:不透明度|透明度|线宽|半径|隐藏$|显示$)/.test(action)?o.key==='layers':true);
 if(!allowed.length)throw Error('当前地图没有支持此操作的对象。');
 const located=allowed.every(o=>o.key==='maps')&&spatialMap(p,allowed,phrase);
 const exact=located?[located]:allowed.filter(o=>clean(o.label)===clean(phrase));
 const named=exact.length?exact:allowed.filter(o=>o.nick.includes(phrase));
 const candidates=(named.length?named:allowed).map(o=>profile(p,o));
 const matched=named.length?candidates:semanticMatches(candidates,phrase);
 const options=matched.length?matched:candidates;
 const id=matched.length===1?matched[0].id:choice;
 if(id===undefined)return {index,phrase,action,unknown:!matched.length,options};
 if(!options.some(v=>v.id===id))throw Error('所选对象已变化，请重新确认。');
 const o=allowed.find(v=>v.id===id);
 return {o,...side?{side}:{action},line:o.label+' · '+action};
}
