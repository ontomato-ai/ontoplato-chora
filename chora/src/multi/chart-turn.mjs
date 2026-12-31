import {nameOf} from './model.mjs';

function binding(s){
 const bars=s.p.nodes.filter(n=>nameOf(n.component)==='ChoraBar'&&n.config?.dimension);
 const bar=bars[0];
 if(bars.length!==1||s.p.sources.length!==1||!s.p.nodes.some(n=>nameOf(n.component)==='ChoraTable'&&n.source===bar.source))return;
 const rows=s.data.value[bar.source];
 if(rows?.length)return {bar,rows,field:bar.config.dimension};
}
const aliases={
 '骑入':/骑进来|骑进望京|从外面骑进/,'骑出':/骑出去|骑出望京|往外骑/,'街道内部':/内部周转|内部骑行|望京内部/,
 '出发较多':/出发比到达多|骑走的比还回来的多|净流出/,'到达较多':/到达比出发多|还回来的比骑走的多|净流入/,'相同':/一样多|收支平衡/
};
function hour(text){
 const m=text.match(/(凌晨|早上|上午|下午|晚上|傍晚|早晨|早|晚)?(\d{1,2}|二十[一二三]?|十[一二三四五六七八九]?|[一二三四五六七八九零两])(?:点|时|:00)/);
 if(!m)return;
 const digit=c=>'零一二三四五六七八九'.indexOf(c==='两'?'二':c);
 const [a,b]=m[2].split('十');
 let h=/^\d+$/.test(a)?Number(a):b===undefined?digit(a):(a?digit(a):1)*10+(b?digit(b):0);
 if(/下午|晚/.test(m[1])&&h<12)h+=12;
 return h;
}
export function chartCommand(s,input){
 const b=binding(s);
 if(!b||typeof input!=='string')return;
 const text=input.replace(/\s/g,'');
 const reset=/取消筛选|清除筛选|恢复全|回到全|看全部|显示全部/.test(text);
 if(/新建|重新生成|新做|做张|生成一张|改成红色/.test(text))return;
 if(!reset&&!/只看|单看|仅看|就看|只留|只显示|只保留|单独看|筛出|筛选|换成|切到|换到|换看|改看|再看|聚焦/.test(text))return;
 const {bar,rows,field}=b;
 const options=[...new Set(rows.map(r=>r[field]))];
 const match=options.filter(v=>field==='start_hour'?Number(v)===hour(text):
   typeof v==='string'&&v.length>0&&(text.includes(v)||field==='direction'&&Object.hasOwn(aliases,v)&&aliases[v].test(text)));
 const conflict=/不要|别看|不看|不筛|排除|去掉|除了|不换|先别|不改|不用|不是|点半|点到|点至/.test(text);
 if(conflict||reset&&match.length||!reset&&match.length!==1)
   return /筛选|只看|只保留|切到|换成/.test(text)||match.length?{type:'unclearChart'}:undefined;
 return {type:'chartTurn',selection:reset?null:{id:bar.id,value:match[0]}};
}
export function currentChart(s){
 const b=binding(s);
 if(!b)return;
 const f=s.filters.get(b.bar.id);
 if(s.filters.size>(f?1:0)||f&&f.values?.length!==1)throw Error('请先清除其他选择，再按图表分类追问。');
 return f?{id:b.bar.id,value:f.values[0]}:null;
}
export function restoreChart(s,selection){
 if(selection===undefined)return;
 const b=binding(s);
 if(!b||selection!==null&&(selection.id!==b.bar.id||!['number','string'].includes(typeof selection.value)||!b.rows.some(r=>r[b.field]===selection.value)))
   throw Error('当轮分类与数据不一致');
 const {bar,field}=b;
 s.set(bar.id,selection?{owner:bar.id,label:bar.name,source:bar.source,field,values:[selection.value]}:null);
}
export function chartResult(s){
 const b=binding(s);
 if(!b)return;
 const selection=currentChart(s);
 const label=selection?String(selection.value)+(b.field==='start_hour'?' 时':''):'全部';
 const table=s.p.nodes.find(n=>nameOf(n.component)==='ChoraTable');
 const rows=s.views.value[table.id].rows;
 const facts={filter:label,count:rows.length};
 let text=label+'，共 '+rows.length+' 条明细。';
 const sum=k=>rows.reduce((acc,r)=>acc+Number(r[k]),0);
 const numeric=k=>rows.length&&rows.every(r=>r[k]!=null&&Number.isFinite(Number(r[k])));
 if(numeric('trips')){
   facts.trips=sum('trips');facts.totalTrips=b.rows.reduce((v,r)=>v+Number(r.trips),0);
   text+=`骑行 ${facts.trips} 次，占全部骑行的 ${facts.totalTrips?(100*facts.trips/facts.totalTrips).toFixed(1):0}%。明细按起终点组合汇总，飞线表示联系方向，不代表实际路线。`;
 }else if(numeric('origins')&&numeric('destinations')){
   facts.origins=sum('origins');facts.destinations=sum('destinations');
   const diff=facts.destinations-facts.origins;
   text+=`出发 ${facts.origins} 次，到达 ${facts.destinations} 次。`+(diff?`净${diff>0?'流入':'流出'} ${Math.abs(diff)} 次，建议优先核查${diff>0?'停车容量':'补车需求'}。`:'总量平衡。')+'骑行差额不能直接当作库存。';
 }else if(b.rows.some(r=>Object.hasOwn(r,'wind_kt'))){
   const speeds=rows.filter(r=>r.wind_kt!==null&&r.wind_kt!==''&&Number.isFinite(Number(r.wind_kt))).map(r=>Number(r.wind_kt));
   if(speeds.length){
     facts.maxWindKt=Math.max(...speeds);facts.validWind=speeds.length;facts.atLeast100Kt=speeds.filter(v=>v>=100).length;
     text+=`有风速记录的 ${speeds.length} 个观测点中，最高 ${facts.maxWindKt} 节，达到或超过 100 节的有 ${facts.atLeast100Kt} 个。可优先回放这些时段，观测点数不等于持续小时数。`;
   }
 }
 return {facts,text,rows};
}
export function chartFacts(s){
 if(!binding(s)||!s.filters.size)return;
 try{return chartResult(s)?.facts}catch{return undefined}
}
