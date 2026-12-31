import {componentConfig} from '../../geo-agent/map-components.mjs';
import {checkPlan,plain} from '../../src/multi/model.mjs';

const stats=[
 ['AVG',/平均|均值/,'平均值'],['MAX',/最大值|最高值/,'最大值'],
 ['MIN',/最小值|最低值/,'最小值'],['SUM',/合计|总和/,'合计']
];
const count=/共有多少|一共有几|总数|记录数|总共多少|总量是多少/;
const detail=/逐条核查|逐个核对|逐项核实|核对明细/;
const split=/按(.+?)(?:分别|分组|统计|比较|对比|来看)/;
// 仅接受明确列出的已加载来源，避免把陌生对象并入当前图。
function parallelCounts(text,sources){
 const match=/^(?:再|还想知道|接着|那|那么|同时|请)?(.+?)(?:分别|各自|各)(?:一共|总共)?(?:有多少|有几|有多少条|的总数是多少)(?:条记录|条|个|处|家|座)?[？?]?$/.exec(text);
 if(!match)return;
 const names=match[1].split(/和|、|与|以及/);
 if(names.length<2)return;
 const chosen=names.map(name=>sources.filter(s=>s.name===name));
 if(!chosen.some(list=>list.length))return;
 if(chosen.some(list=>list.length!==1)||new Set(names).size!==names.length)
   return {kind:'clarify',message:'请核对各来源名称。只能在当前地图中分别统计已载入的不同来源。'};
 return {kind:'parallel',turns:chosen.map(([s])=>({
   kind:'analysis',source:s.id,component:'ChoraFormula',name:s.name+' · 记录数',config:{operation:'COUNT'}
 }))};
}
export function businessTurn(text,plan){
 if(!plan.sources?.length)return;
 if(/另起话题|另一个问题|新建|另做|不要|不用|保存|发布|删除|取消|改名|换成|不需要/.test(text))return;
 const parallel=parallelCounts(text,plan.sources);
 if(parallel)return parallel;
 const implicit=/^(?:那|那么|再看|再问)?(?:它们|这批|这些|它|其|其中|上述对象|刚才那些)?(?:的)?(?:一共|总共|共有|总计)?(?:有多少|有几|多少)(?:条记录|条|个|家|处|座)?(?:呢)?[？?]?$/.test(text);
 if(implicit)text='这批记录总数';
 if(!(/^(?:它们|那么|那|上述对象|刚才那些|还|再|另外|同时|接着|继续|这批|其中|这些|当前|在这|基于|我还)/.test(text)))return;
 if(/不要|不再|无需|不想|^别|保存|发布|如果|为什么|换个|另做|新建|仅限|只看|超过|低于|大于|小于|范围内|前\d|\d+公里/.test(text))return;
 const named=plan.sources.filter(s=>s.name&&text.includes(s.name));
 const candidates=named.length?named:plan.sources.length===1?plan.sources:[];
 const ops=stats.filter(([,pattern])=>pattern.test(text));
 const group=text.match(split)?.[1];
 const table=detail.test(text);
 if(!ops.length&&!table&&!count.test(text))return;
 if(!named.length&&!/它们|上述对象|刚才那些|这批|其中|这些|当前|这张|原来/.test(text))return;
 if(ops.length>1||table&&(ops.length||count.test(text))||ops.length&&count.test(text))return;
 if(candidates.length!==1)return {kind:'clarify',message:'请指明要继续分析的来源，每次只选一个。'};
 const [source]=candidates;
 const labels=Object.entries(source.display?.labels??{}).filter(([,v])=>v);
 const measures=labels.filter(([,v])=>text.includes(v)&&v!==group);
 if(ops.length&&measures.length!==1)return;
 const dimensions=labels.filter(([,v])=>v===group);
 if(group&&dimensions.length!==1||!group&&/按|分组|各类|分别/.test(text))return;
 const [operation,,caption]=ops[0]??['COUNT',null,'记录数'];
 const measure=ops.length?measures[0][0]:null;
 const config=table?{}:{operation,...measure&&{measure},...group&&{dimension:dimensions[0][0]}};
 const component=table?'ChoraTable':group?'ChoraBar':'ChoraFormula';
 const name=source.name+' · '+(table?'明细':(group?'按'+group+' · ':'')+(measure?measures[0][1]:'')+caption);
 return {kind:'analysis',source:source.id,component,config,name};
}

export function analysisProposal(state,turn,reuse=false){
 const p=plain(state.p),source=p.sources.find(s=>s.id===turn.source);
 const rows=state.data.value[turn.source];
 if(!source||!rows?.length)throw Error('当前没有可用记录，请重新打开地图。');
 const {component,name}=turn;
 const config=componentConfig(turn,new Set(Object.keys(source.display.labels)),rows);
 if(p.nodes.some(n=>n.source===source.id&&n.component===component&&
   ['dimension','operation','measure'].every(k=>(n.config[k]??(k==='operation'?'COUNT':null))===(config[k]??(k==='operation'?'COUNT':null)))))
   {
     if(reuse)return {existing:true,lines:['保留已有「'+name+'」']};
     throw Error('当前地图已包含「'+name+'」，无需重复添加。');
   }
 const ids=new Set([...p.sources,...p.nodes,...p.maps,...p.layers,...p.controls??[],...p.panels??[]].map(o=>o.id));
 let i=1;
 while(ids.has('follow'+i))i++;
 const id='follow'+i;
 const node={id,component,name,source:source.id,config,side:component==='ChoraFormula'?'top':component==='ChoraTable'?'bottom':'right'};
 const binding={from:id,scope:'source'};
 p.nodes.push(node);p.filterBindings.push(binding);
 checkPlan(p);
 return {base:JSON.stringify(state.p),node,binding,lines:['在当前地图加入「'+name+'」，沿用该来源的筛选条件']};
}
