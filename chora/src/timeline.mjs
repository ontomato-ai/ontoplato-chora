import {defineComponent,h} from 'vue';
import {OfficialSurface} from './official-surface.mjs';
import {timeAtPointer} from '../package/dist/chora-react.mjs';
export function choice(label,key,choices,value,change){
  return h('label',{class:'ix-choice'},[label,h('select',{'aria-label':label,'data-control':key,value,
    onChange:e=>change(e.target.value)},Object.entries(choices).map(([value,text])=>h('option',{value},text)))]);
}
export function hourLabel(time){
  return new Date(time+8*3600000).toISOString().slice(5,16).replace('T',' ');
}
function singleBucket({series,period,change,step,unit}){
  const [{name,value}]=series;
  const stamp=new Date(name+8*3600000).toISOString();
  const date=stamp.slice(0,10);
  const label=step==='day'?date:step==='month'?date.slice(0,7):step==='week'?date+' 起的一周':
    date+' '+stamp.slice(11,16);
  const selected=period?.[0]===name&&period[1]===name;
  return h('div',{class:'ix-single'},[
    h('button',{type:'button','aria-pressed':!!selected,'data-bucket':name,
      onClick:()=>change(selected?null:[name,name])},[
      h('time',{datetime:stamp},label),h('strong',String(value)),h('span',unit??'条')
    ])
  ]);
}
export const Timeline=defineComponent({props:['series','period','change','accent','title','unit','step','changeStep','compact','expanded'],setup(props){
  let start=null,tip;
  function nearest(e){
    const t=timeAtPointer(e.target,e.clientX,e.clientY);
    if(t==null||!Number.isFinite(t))return null;
    return props.series.reduce((best,d)=>Math.abs(d.name-t)<Math.abs(best-t)?d.name:best,props.series[0].name);
  }
  function hover(e){
    if(e.target.tagName!=='CANVAS'){tip.hidden=true;return}
    const time=nearest(e);
    if(time==null)return;
    const rect=e.currentTarget.getBoundingClientRect();
    tip.hidden=false;
    tip.textContent=hourLabel(time)+' · '+props.series.find(d=>d.name===time).value+(props.unit??' 条');
    tip.style.left=Math.max(4,Math.min(rect.width-tip.offsetWidth-4,e.clientX-rect.left+12))+'px';
  }
  function down(e){
    if(e.button!==0||e.target.tagName!=='CANVAS')return;
    start=nearest(e);e.target.setPointerCapture(e.pointerId);
  }
  function up(e){
    if(start==null)return;
    const end=nearest(e),first=start;start=null;tip.hidden=true;
    if(end==null)return;
    const range=[Math.min(first,end),Math.max(first,end)];
    props.change(props.period?.every((x,i)=>x===range[i])?null:range);
  }
  return ()=>{
    const {series,period,change,accent}=props;
    if(!series.length)return h('p','当前没有可用时段');
    const label=period?[...new Set(period)].map(hourLabel).join(' – '):'全部时段';
    const single=series.length===1;
    const activeHours=series.filter(d=>single||d.value||period?.includes(d.name));
    return h('section',{class:'ix-time ix-card','aria-label':'分时统计'},[
      h('div',{class:'ix-heading'},[h('h3',props.title??'分时统计'),h('small',single?'北京时间 · 当前仅一个时段':'北京时间 · 单击选时，拖动选区间'),
        period?h('button',{class:'ix-chip',onClick:()=>change(null)},label+' ×'):null,
        props.changeStep?choice('粒度','step',{minute:'按分钟',hour:'按小时',day:'按天',week:'按周',month:'按月'},props.step,props.changeStep):null,
        choice('时段','hour',{'':period&&period[0]!==period[1]?label:'全部时段',
          ...Object.fromEntries(activeHours.map(({name,value})=>[name,hourLabel(name)+' · '+value+(props.unit??' 条')]))},
          period&&period[0]===period[1]?String(period[0]):'',v=>change(v?[+v,+v]:null))]),
      single?singleBucket(props):h('div',{class:'ix-line',onPointermove:hover,onPointerleave:()=>tip.hidden=true,onPointerdownCapture:down,onPointerupCapture:up,onPointercancel:()=>start=null},[
        h(OfficialSurface,{type:'TimeSeriesWidgetUI',accent,options:{
          ...series[0].category?{categories:[...new Set(series.map(d=>d.category))],showLegend:false}:{},
          data:series,tooltip:false,height:props.compact?'105px':props.expanded?'300px':'145px',timeAxisSplitNumber:props.expanded?undefined:6,stepSize:props.step??'hour',animation:false,filterable:false,showControls:false,
          timeWindow:period?[...new Set(period)]:[],colors:[accent]
        }}),h('span',{class:'ix-tip',hidden:true,ref:el=>tip=el})
      ])
    ]);
  };
}});
