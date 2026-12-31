import {computed,defineComponent,h,inject,ref,watch} from 'vue';
import {useMember,useMemberOutput,usePanelContext} from '@ontomato/sdk/panel';
import {OfficialSurface} from './official-surface.mjs';
import {chartSeries,periodShare} from './metric-series.mjs';

const messages={
  fields:['请选择不同的维度列和数值列。','Select distinct dimension and measure columns.'],
  values:['维度须为文本，数值须为非负有限数字。','Expected a text dimension and finite nonnegative measures.'],
  duplicate:['每个分组应有一行，请先按维度汇总指标。','Aggregate the metric to one row per key.'],
  time:['时间列须使用 ISO 日期或带时区的时间。','Use ISO dates or timestamps with a timezone.'],
  loading:['正在读取指标…','Loading metric…'],failed:['无法读取指标，请检查绑定和读取权限。','Check the metric binding and read access.'],
  empty:['当前条件没有记录。','No records match.'],partial:['当前指标仅返回部分记录。','Partial metric result.'],
  distribution:['分类占比','Category share'],timeline:['分时统计','Time distribution']
};

function chart(name,temporal){
  return defineComponent({name,emits:['select'],setup(_,ctx){
    const panel=usePanelContext(),member=useMember(),data=member.data.use('metric'),selected=ref(null);
    const linkedSelection=temporal?null:inject("inspectionDeviceSelection",null);
    if(linkedSelection)watch(linkedSelection,key=>{selected.value=key});
    const output=computed(()=>{
      if(data.value.status!=='ready')return null;
      const config=member.projection.config??{};
      return temporal?chartSeries(data.value.value,config,true):periodShare(data.value.value,config,member.inputs.value.selectedPeriod);
    });
    const t=k=>messages[k][(document.documentElement.lang||localStorage.getItem('app-locale')||'zh').startsWith('zh')?0:1];
    function publish(key){
      selected.value=key;
      if(!member.scoped)panel.instance.output(member.key,'selection',key);
      ctx.emit('select',key);
    }
    if(!temporal)watch(()=>member.inputs.value.selectedCategory,key=>{
      if(key!==undefined&&key!==selected.value)publish(key);
    },{immediate:true});

    useMemberOutput('selectedKey',()=>selected.value);
    watch(output,current=>{if(selected.value!==null&&!current?.series?.some(d=>d.key===selected.value)){publish(null)}});
    return ()=>{
      const result=output.value;
      if(!result)return h('p',{role:'status'},data.value.status==='loading'?t('loading'):data.value.status==='empty'?t('empty'):t('failed'));
      if(result.error||!result.series.length)return h('p',{role:'status'},t(result.error||'empty'));
      const rows=result.series,title=name==='CategoryList'?'分类列表':name==='PieChart'?'饼图':t(temporal?'timeline':'distribution');
      const surface=(type,options)=>h(OfficialSurface,{type,options});
      const categoryOptions={data:rows.map(r=>({name:r.key,value:r.value})),selectedCategories:selected.value==null?[]:[selected.value],
        animation:false,maxItems:rows.length,onSelectedCategoriesChange:keys=>publish(keys.find(key=>key!==selected.value)??null)};
      return h('section',{'aria-label':title},[h('h3',title),data.value.value.truncation?h('p',{role:'status'},t('partial')):null,
        temporal?surface('TimeSeriesWidgetUI',{data:rows.map(r=>({name:r.instant,value:r.value})),height:'210px',stepSize:'hour',animation:false,
          onTimelineUpdate:i=>publish(rows[i]?.key??null),onTimeWindowUpdate:dates=>publish(rows.find(r=>r.instant>=+dates[0]&&r.instant<=+dates.at(-1))?.key??null),onStop:()=>publish(null)}):null,
        !temporal&&name!=='CategoryList'?surface('PieWidgetUI',categoryOptions):null,
        !temporal&&name!=='PieChart'?surface('CategoryWidgetUI',categoryOptions):null]);
    };
  }});
}
export const CategoryList=chart('CategoryList',false);
export const PieChart=chart('PieChart',false);
export const CategoryShare=chart('CategoryShare',false);
export const TimeDistribution=chart('TimeDistribution',true);
