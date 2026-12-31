import {categoryProps,embeddedWidget,timeProps} from './embedded-widget.mjs';
import {categories,hours} from './traffic-sample.mjs';
import {t} from './locale.mjs';

const labels=[t('通勤','Commute'),t('校园','Campus'),t('休闲','Leisure')];
const el=id=>document.getElementById(id);
export function trafficCharts(filters,change){
  el('pie-title').textContent=t('出行类别 · 流量占比','Trip purpose · volume share');
  el('time-title').textContent=t('分时流量 · 北京时间','Volume by time · Beijing time');
  el('range-help').textContent=t('在折线上横拖或选择起止时段，包含两端。','Drag across the line or select start and end slots, inclusive.');
  el('from-label').textContent=t('从','From');el('to-label').textContent=t('至','To');
  el('clear-charts').textContent=t('清除全部筛选','Clear all filters');
  el('sample-csv').textContent=t('下载分时测试数据','Download sample observations');
  el('total-label').textContent=t('流量','Volume');
  const pie=embeddedWidget(el('purpose-pie'),'PieWidgetUI'),time=embeddedWidget(el('time-line'),'TimeSeriesWidgetUI');
  const total=embeddedWidget(el('traffic-total'),'FormulaWidgetUI');
  for(const id of ['from','to']){
    const select=el('range-'+id);hours.forEach((h,i)=>select.add(new Option(h,i)));
    select.onchange=()=>{filters[id]=Number(select.value);if(filters.from>filters.to)filters[id==='from'?'to':'from']=filters[id];change()};
  }
  el('clear-charts').onclick=()=>{Object.assign(filters,{category:null,binKey:null,from:0,to:hours.length-1});change()};
  return result=>{
    pie(categoryProps(categories.map((key,i)=>({key,count:result.pie[i],label:labels[i]})),filters.category,key=>{
      if(key!==filters.category){filters.category=key;change()}
    }));
    const keys=hours.map(h=>'2026-12-01 '+h);
    time(timeProps(keys.map((k,i)=>[k,result.timeline[i]]),(a,b)=>{
      const from=keys.indexOf(a),to=keys.indexOf(b);
      if(filters.from!==from||filters.to!==to){filters.from=from;filters.to=to;change()}
    },'hour'));
    total({data:result.total,animation:false});
    el('range-from').value=filters.from;el('range-to').value=filters.to;
  };
}
