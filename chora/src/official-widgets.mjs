import {computed,defineComponent,h,inject,onBeforeUnmount,onMounted,ref,watch,watchEffect} from 'vue';
import {useMember,usePanelContext} from '@ontomato/sdk/panel';
import {tableView} from './table-columns.mjs';
import {mountOfficial,objectReferenceCell} from '../package/dist/chora-react.mjs';
import {aggregate,buckets,filteredRows,numbers,formatCardNumber,binLabeler} from './widget-values.mjs';
import {chartSeries} from './metric-series.mjs';

function mountComparison(host,messages){
  const charts=[];
  const pageSize=4; // two rows on wide cards, scroll on narrow cards
  const pager=document.createElement('div');
  const back=document.createElement('button'),next=document.createElement('button'),status=document.createElement('span');
  back.type=next.type='button';
  back.textContent='上一页';
  next.textContent='下一页';
  pager.append(back,status,next);
  let offset=0;
  const clear=()=>{
    for(const chart of charts.splice(0))chart.view.unmount();
    host.replaceChildren();
  };
  function render(props,accent){
    const all=pieGroups(props);
    if(offset>=all.length)offset=0;
    const groups=all.slice(offset,offset+pageSize);
    back.disabled=offset===0;
    next.disabled=offset+pageSize>=all.length;
    back.onclick=()=>{offset-=pageSize;render(props,accent)};
    next.onclick=()=>{offset+=pageSize;render(props,accent)};
    status.textContent=' '+(offset+1)+'–'+(offset+groups.length)+' / '+all.length+' ';
    pager.hidden=all.length<=pageSize;
    if(groups.length!==charts.length){
      clear();
      const grid=document.createElement('div');
      grid.style.cssText='display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,280px),1fr));gap:6px;max-height:340px;overflow:auto';
      host.append(pager,grid);
      for(let i=0;i<groups.length;i++){
        const box=document.createElement('div'),label=document.createElement('strong'),body=document.createElement('div');
        box.style.cssText='min-width:0;text-align:center;overflow-wrap:anywhere';
        box.append(label,body);
        grid.append(box);
        charts.push({label,view:mountOfficial(body,'ComparativePieWidgetUI',messages)});
      }
    }
    groups.forEach((group,i)=>{
      charts[i].label.textContent=group.names[0];
      charts[i].view.render(group,accent);
    });
  }
  return {render,clear,unmount:clear};
}

export {ChoraPlayback} from './playback.mjs';
import {objectColors} from './style-values.mjs';
import {chartKinds,styleColors} from './display-style.mjs';
import {pieGroups,chartProperties} from './comparative-widget-data.mjs';
const additional={Bar:'柱状图',ScatterPlot:'散点图',ComparativeCategory:'分类对比',ComparativeFormula:'指标对比',ComparativePie:'饼图对比'};
const mapMessages={
  'c4r.widgets.table.rowsPerPage':'每页条数',
  'c4r.widgets.table.of':'第 {from}–{to} 条，共 {count} 条',
  'c4r.widgets.table.moreThan':'超过',
  'c4r.widgets.chartLegend.next':'下一页',
  'c4r.widgets.chartLegend.prev':'上一页',
  'c4r.widgets.category.all':'全部类别',
  'c4r.widgets.category.apply':'应用',
  'c4r.widgets.category.clear':'清除',
  'c4r.widgets.category.cancel':'取消',
  'c4r.widgets.category.search':'搜索',
  'c4r.widgets.category.searchInfo':'在 {elements} 项中查找',
  'c4r.widgets.category.noResults':'没有匹配的类别',
  'c4r.widgets.category.noResultsMessage':'未找到“{searchValue}”',
  'c4r.widgets.category.selectedItems':'已选 {items} 类',
  'c4r.widgets.category.lock':'锁定',
  'c4r.widgets.category.unlock':'解锁',
  'c4r.widgets.timeSeries.speed':'播放速度',
  'c4r.widgets.timeSeries.clear':'清除',
  'c4r.widgets.histogram.all':'点一根柱子查看对应位置',
  'c4r.widgets.histogram.selectedItems':'已选 {items} 条',
  'c4r.widgets.histogram.clear':'清除',
  'c4r.widgets.bar.all':'点一个类别查看对应位置',
  'c4r.widgets.bar.selectedItems':'已选 {items} 类',
  'c4r.widgets.bar.clear':'清除',
  'c4r.widgets.pie.allSelected':'点一块查看对应位置',
  'c4r.widgets.pie.selectedItems':'已选 {items} 类',
  'c4r.widgets.pie.clear':'清除',
  'c4r.widgets.range.clear':'清除',
  'c4r.widgets.range.minValue':'最小值',
  'c4r.widgets.range.maxValue':'最大值',
  'c4r.widgets.range.minLimit':'下限',
  'c4r.widgets.range.maxLimit':'上限'
};
const titles={...additional,Formula:'指标值',Category:'分类列表',Pie:'饼图',Histogram:'直方图',Range:'数值范围',TimeSeries:'时间序列',Table:'数据表'};
function readList(value,validate){
  if(value==null)return [];
  const list=JSON.parse(value);
  if(!Array.isArray(list)||!list.every(validate))throw Error('筛选端口收到无效数据');
  return list;
}
function scopedRows(data,cfg,inputs){
  const cats=readList(inputs.selectedCategories,v=>typeof v==='string');
  const ids=inputs.selectedIds==null?null:readList(inputs.selectedIds,v=>typeof v==='string');
  if(ids!==null&&!cfg.category)throw Error('地图联动需要绑定主键列');
  const spans=readList(inputs.selectedBins,v=>v&&Number.isFinite(v.low)&&Number.isFinite(v.high)&&v.low<=v.high&&typeof v.closed==='boolean');
  const times=readList(inputs.selectedTimes,Number.isFinite);
  if((cats.length&&!cfg.category)||(spans.length&&!cfg.measure)||(times.length&&!cfg.period))throw Error('请绑定对应的筛选列');
  return filteredRows(data,cfg,inputs).filter(row=>{
    const value=row[cfg.measure],time=Date.parse(row[cfg.period]);
    return (ids===null||ids.includes(String(row[cfg.category])))&&(!cats.length||cats.includes(row[cfg.category]))&&(!spans.length||spans.some(b=>Number.isFinite(value)&&value>=b.low&&(b.closed?value<=b.high:value<b.high)))&&
      (!times.length||time>=times[0]&&time<=times.at(-1));
  });
}
const encode=list=>list.length?JSON.stringify(list):null;
export function official(kind,legacy=false){

  return defineComponent({name:'Chora'+kind,setup(){
    const member=useMember(),panel=usePanelContext(),metric=member.data.use('metric');
    const openObject=inject('analysisOpenObject',null);
    const host=ref(null),error=ref(''),categories=ref([]),bars=ref([]),range=ref(null),page=ref(0),size=ref(legacy?25:10);
    let mounted,stop;
    function send(port,value){if(!member.scoped)panel.instance.output(member.key,port,value)}
    function choose(list){
      if(encode(categories.value)===encode(list))return;
      categories.value=[...list];send('selection',encode(list));
    }
    if(['Category','Pie','Bar','ComparativeCategory','ComparativePie'].includes(kind))watch(()=>member.inputs.value.selectedCategories,v=>{if(v!==undefined){const next=readList(v,k=>typeof k==='string');if(member.managed)categories.value=next;else choose(next)}},{immediate:true});
    const dataset=computed(()=>metric.value.status==='ready'?metric.value.value:null);
    const cfg=member.projection.config??{};
    const rows=computed(()=>dataset.value?scopedRows(dataset.value,cfg,member.inputs.value):[]);
    const paged=kind==='Table'&&member.managed&&!member.unpaged;
    if(kind==='Table')watch(rows,()=>{page.value=0});
    function pagination(){
      const count=rows.value.length,start=page.value*size.value;
      const move=(step,label,disabled)=>h('button',{type:'button',disabled,'aria-label':label,
        title:disabled?(step<0?'已是第一页':'已是最后一页'):label,onClick:()=>{page.value+=step}},step<0?'‹':'›');
      return h('div',{class:'ce-pages',role:'group','aria-label':'表格分页'},[
        h('select',{value:size.value,'aria-label':'每页条数',onChange:event=>{
          page.value=0;size.value=Number(event.target.value);
        }},[10,25,50,100].map(n=>h('option',{value:n},n+' 条/页'))),
        h('span',{'aria-live':'polite'},(start+1)+'–'+Math.min(count,start+size.value)+' / '+count),
        move(-1,'上一页',!page.value),move(1,'下一页',start+size.value>=count)
      ]);
    }
    if(!member.managed)watch(dataset,()=>{if(kind==='Histogram'){bars.value=[];send('selection',null)}if(kind==='Range'){range.value=null;send('minimum',null);send('maximum',null)}});
    function properties(data,kind){
      if(Object.hasOwn(additional,kind))return chartProperties(kind,data,cfg,categories.value,choose);
      if(kind==='Formula')return {data:aggregate(rows.value,cfg.measure,cfg.operation??'SUM')??'—',animation:false,
        ...member.managed?{formatter:formatCardNumber}:{}};
      if(kind==='Table'){
        const actions=member.managed&&cfg.targetLayer?{
          onRowMouseEnter:row=>send('rowHover',row),onRowMouseLeave:()=>send('rowHover',null),
          onRowClick:row=>send('rowClick',row)}:{};
        const full=member.unpaged===true;
        const records=full?rows.value:rows.value.slice(page.value*size.value,(page.value+1)*size.value);
        const view=tableView(cfg,data.columns,records,ref=>objectReferenceCell(ref,openObject),actions);
        if(full||paged)return view;
        return {...view,pagination:true,totalCount:rows.value.length,
          rowsPerPage:size.value,rowsPerPageOptions:legacy?[10,25,50]:[10,25,50,100],page:page.value,onSetPage:n=>page.value=n,onSetRowsPerPage:n=>size.value=n};
      }
      if(kind==='Range'||kind==='Histogram'){
        const values=numbers(data.rows,cfg.measure);
        if(!values.length)throw Error('当前没有可用数值');
        const bins=buckets(values,Number(cfg.bins??10)),min=bins[0].low,max=bins.at(-1).high;
        if(kind==='Range'){
          const saved=member.managed?member.inputs.value.selectedRange:undefined;
          const data=saved===undefined?range.value??[min,max]:[min,max].map((limit,i)=>
            Number.isFinite(saved?.[i])?saved[i]:limit);
          return {min,max,data,onSelectedRangeChange:pair=>{
            if(saved===undefined)range.value=pair;
            send('minimum',pair[0]===min?null:pair[0]);send('maximum',pair[1]===max?null:pair[1]);
          }};
        }
        return {data:bins.map(b=>b.count),ticks:bins.slice(1).map(b=>b.low),min,max,xAxisFormatter:binLabeler(bins),
          animation:false,selectedBars:bars.value,onSelectedBarsChange:indices=>{
          const previous=bars.value;bars.value=[...indices];const selected=indices.map(i=>{const {low,high,closed}=bins[i];return {low,high,closed}});
          if(legacy){
            const index=indices.find(i=>!previous.includes(i));
            bars.value=index===undefined?[]:[index];
            send('selection',index===undefined?null:JSON.stringify(selected[indices.indexOf(index)]));
          }else send('selection',encode(selected));
        }};
      }
      const temporal=kind==='TimeSeries',result=chartSeries(data,cfg,temporal);
      if(result.error)throw Error('请检查分类、时段或数值的列绑定');
      if(temporal)return {data:result.series.map(r=>({name:r.instant,value:r.value})),stepSize:cfg.stepSize??'hour',height:'210px',animation:false,showControls:true,onStop:()=>send('selection',null),
        onTimelineUpdate:i=>send('selection',encode(i==null?[]:[result.series[i].instant])),
        onTimeWindowUpdate:dates=>send('selection',encode(dates.map(Number)))};
      // CARTO needs an explicit reduction for the collapsed tail. Non-additive
      // aggregates stay separate; a sum of averages or distinct counts is invalid.
      const tail=kind!=='Category'?{}:['SUM','COUNT'].includes(cfg.operation??'SUM')
        ?{aggregationType:'sum'}:{maxItems:Math.max(1,result.series.length)};
      return {data:result.series.map(r=>({name:r.key,value:r.value})),...tail,animation:false,selectedCategories:categories.value,onSelectedCategoriesChange:choose};
    }
    const changeable=Object.hasOwn(chartKinds,kind);
    const current=computed(()=>changeable?member.inputs.value.chartKind??kind:kind);
    let rendered;
    onMounted(()=>{
      stop=watchEffect(()=>{
        try{
          if(!dataset.value)throw Error(({loading:'正在取数…',empty:'当前没有记录'})[metric.value.status]??'无法读取数据');
          const active=current.value;
          if(changeable&&!Object.hasOwn(chartKinds,active))throw Error('未知的图表类型');
          let data=dataset.value;
          if(changeable&&member.inputs.value.selectedTimes!=null){
            const times=readList(member.inputs.value.selectedTimes,Number.isFinite);
            if(!cfg.replayTime||!times.length)throw Error('回放需要绑定时间列');
            data={...data,rows:data.rows.filter(row=>{
              const t=Date.parse(row[cfg.replayTime]);return t>=times[0]&&t<=times.at(-1);
            })};
            if(!data.rows.length)throw Error('当前时间没有对象');
          }
          if(changeable&&member.inputs.value.selectedIds!=null){
            const ids=new Set(readList(member.inputs.value.selectedIds,k=>typeof k==='string'));
            data={...data,rows:data.rows.filter(row=>ids.has(String(row[cfg.dimension])))};
            if(!data.rows.length)throw Error('选区内没有对象');
          }
          const props=properties(data,active);
          // CARTO defaults to a fixed square. A narrow board cell must constrain both chart wrappers.
          if(active==='Pie'&&host.value.closest('.fb-body'))props.width='100%';
          if(active==='ScatterPlot'&&member.managed)props.onScatterPoint=pair=>send('scatterPoint',pair);
          let accent;
          if(changeable&&member.inputs.value.palette!=null){
            const colors=styleColors(member.inputs.value.palette,dataset.value.rows.length);
            if(active==='Pie'){
              const tints=objectColors(member.inputs.value.palette,dataset.value.rows,cfg.dimension,cfg.measure);
              Object.assign(props,{colors:props.data.map(d=>tints.get(d.name)),order:'fixed',maxItems:Math.max(1,props.data.length)});
            }
            if(active==='Bar')props.colors=[colors[0]];
            if(active==='Category'){accent=colors[0];props.maxItems=Math.max(1,props.data.length)}
          }
          const split=active==='ComparativePie'&&props.data.length>1;
          const mode=split?'pieGroups':active;
          if(rendered!==mode){
            mounted?.unmount();
            const messages=member.managed?mapMessages:undefined;
            mounted=split?mountComparison(host.value,messages):mountOfficial(host.value,active+'WidgetUI',messages);
            rendered=mode;
          }
          error.value='';mounted.render(props,accent);
        }catch(e){error.value=e.message;mounted?.clear()}
      });
    });
    onBeforeUnmount(()=>{stop?.();mounted?.unmount()});
    return ()=>h('section',{'aria-label':'Chora · '+titles[current.value],'data-chora-widget':current.value+'WidgetUI'},[
      member.unpaged?null:h('h3',titles[current.value]),dataset.value?.truncation?h('p','仅统计本次返回的记录'):null,error.value?h('p',{role:'status'},error.value):null,
      h('div',{ref:host,style:{minWidth:0}}),paged&&dataset.value&&!error.value&&rows.value.length?pagination():null]);
  }});
}
export const ChoraFormula=official('Formula'),ChoraCategory=official('Category'),ChoraPie=official('Pie'),ChoraHistogram=official('Histogram'),
  ChoraRange=official('Range'),ChoraTimeSeries=official('TimeSeries'),ChoraTable=official('Table');

export const ChoraBar=official('Bar');
export const ChoraScatterPlot=official('ScatterPlot');
export const ChoraComparativeCategory=official('ComparativeCategory');
export const ChoraComparativeFormula=official('ComparativeFormula');
export const ChoraComparativePie=official('ComparativePie');
