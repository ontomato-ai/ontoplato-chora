import {defineComponent,h,ref,toRef} from 'vue';
import {OfficialSurface} from '../../src/official-surface.mjs';
import {chartKinds,styleColors} from '../../src/display-style.mjs';
import {choice} from '../../src/timeline.mjs';
export {choice,hourLabel,Timeline} from '../../src/timeline.mjs';
export const Ranking=defineComponent({props:['counts','picked','palette','pick','display'],setup(props){
  const kind=props.display?toRef(props.display,'chartKind'):ref('Category');
  function select(names){
    const id=names.find(name=>name!==props.picked);
    if(id||props.picked)props.pick(id??props.picked);
  }
  function renderChart(data){
    const colors=styleColors(props.palette,data.length);
    const selected=props.picked?[props.picked]:[];
    const common={data,animation:false,maxItems:data.length,selectedCategories:selected,onSelectedCategoriesChange:select};
    const bars=data.filter(d=>d.value>0);
    const options=kind.value==='Bar'?{
      xAxisData:bars.map(d=>d.name),yAxisData:bars.map(d=>d.value),colors:[colors[0]],animation:false,filterable:true,
      selectedBars:bars.flatMap((d,i)=>selected.includes(d.name)?[i]:[]),
      onSelectedBarsChange:indices=>select(indices.map(i=>bars[i].name))
    }:kind.value==='Pie'?{...common,colors,order:'fixed'}:common;
    return h(OfficialSurface,{key:kind.value,type:kind.value+'WidgetUI',options,accent:colors[0]});
  }
  return ()=>{
    const data=[...props.counts].map(([name,value])=>({name,value})).sort((a,b)=>b.value-a.value||a.name.localeCompare(b.name));
    return h('aside',{class:'ix-rank ix-card'},[
      h('div',{class:'ix-heading'},[h('h3','设备上报排行'),choice('图表类型','chartKind',chartKinds,kind.value,v=>kind.value=v)]),
      h('div',{class:'ix-categories'},data.length&&(kind.value==='Category'||data.some(d=>d.value))?renderChart(data):h('p','当前范围暂无上报')),
      choice('设备','device',{'':'全部设备',...Object.fromEntries(data.map(d=>[d.name,d.name+' · '+d.value+' 条']))},
        props.picked??'',id=>props.pick(id||null))
    ]);
  };
}});
