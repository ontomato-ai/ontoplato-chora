import {platformTheme} from './platform-theme.mjs';
import {registerPreprocessor} from 'echarts/core';
import {chartValues} from './value-labels.mjs';
registerPreprocessor(chartValues);
import React from 'react';
import {createRoot} from 'react-dom/client';
import {IntlProvider} from 'react-intl';
import {ThemeProvider} from '@mui/material/styles';
import {theme} from '@carto/react-ui/src/theme/carto-theme.js';
import CategoryWidgetUI from '@carto/react-ui/src/widgets/CategoryWidgetUI/CategoryWidgetUI.js';
import FormulaWidgetUI from '@carto/react-ui/src/widgets/FormulaWidgetUI/FormulaWidgetUI.js';
import PieWidgetUI from '@carto/react-ui/src/widgets/PieWidgetUI/PieWidgetUI.js';
import RangeWidgetUI from '@carto/react-ui/src/widgets/RangeWidgetUI/RangeWidgetUI.js';
import HistogramWidgetUI from '@carto/react-ui/src/widgets/HistogramWidgetUI/HistogramWidgetUI.js';
import TableWidgetUI from '@carto/react-ui/src/widgets/TableWidgetUI/TableWidgetUI.js';
import TimeSeriesWidgetUI from '@carto/react-ui/src/widgets/TimeSeriesWidgetUI/TimeSeriesWidgetUI.js';
import LegendWidgetUI from '@carto/react-ui/src/widgets/legend/LegendWidgetUI.js';
import FeatureSelectionWidgetUI from '@carto/react-ui/src/widgets/FeatureSelectionWidgetUI/FeatureSelectionWidgetUI.js';
import RectangleIcon from '@mui/icons-material/esm/CropSquare.js';
import PolygonIcon from '@mui/icons-material/esm/PolylineOutlined.js';
export const selectionModes=[
  {id:'DrawRectangleMode',label:'Rectangle',icon:React.createElement(RectangleIcon)},
  {id:'DrawPolygonMode',label:'Polygon',icon:React.createElement(PolygonIcon)}
];
import BarWidgetUI from '@carto/react-ui/src/widgets/BarWidgetUI/BarWidgetUI.js';
import ScatterPlotWidgetUI from '@carto/react-ui/src/widgets/ScatterPlotWidgetUI/ScatterPlotWidgetUI.js';
import ComparativeCategoryWidgetUI from '@carto/react-ui/src/widgets/comparative/ComparativeCategoryWidgetUI/ComparativeCategoryWidgetUI.js';
import ComparativeFormulaWidgetUI from '@carto/react-ui/src/widgets/comparative/ComparativeFormulaWidgetUI/ComparativeFormulaWidgetUI.js';
import ComparativePieWidgetUI from '@carto/react-ui/src/widgets/comparative/ComparativePieWidgetUI.js';
import {FeatureInfo,TooltipData} from './feature-info.mjs';
const types={FeatureInfo,TooltipData,ComparativePieWidgetUI,ComparativeFormulaWidgetUI,ComparativeCategoryWidgetUI,ScatterPlotWidgetUI,BarWidgetUI,LegendWidgetUI,FeatureSelectionWidgetUI,CategoryWidgetUI,FormulaWidgetUI,PieWidgetUI,RangeWidgetUI,HistogramWidgetUI,TableWidgetUI,TimeSeriesWidgetUI};
export function mountOfficial(host,type,messages){
  const root=createRoot(host);
  const locale=document.documentElement.lang||'zh-CN';
  let chart,selectPoint,redraw;
  const home=host.closest('.chora-home,.sdk-panel-member')??(getComputedStyle(host).getPropertyValue('--sdk-bg-color').trim()?host:null);
  const observer=home?new MutationObserver(()=>redraw?.()):null;
  if(observer){
    for(const node of [document.documentElement,home]){
      observer.observe(node,{attributes:true,attributeFilter:['class','style','data-theme']});
    }
  }
  const point=event=>{
    if(event.seriesType==='scatter'&&Array.isArray(event.value))selectPoint?.(event.value);
  };
  function release(){
    if(chart&&!chart.isDisposed())chart.off('click',point);
    chart=null;
  }
  // Lazy charts mount after React renders. Bind before the canvas dispatches its first click.
  function bind(event){
    if(!selectPoint)return;
    const element=event.target.closest?.('[_echarts_instance_]');
    const active=element&&getInstanceByDom(element);
    if(active===chart)return;
    release();
    chart=active;
    chart?.on('click',point);
  }
  if(type==='ScatterPlotWidgetUI')host.addEventListener('click',bind,true);
  function draw(props,accent){
      const base=home&&!host.closest('.ci-box[data-follow-theme=false]')?platformTheme(theme,getComputedStyle(home)):theme;
      const activeTheme=accent?{...base,palette:{...base.palette,secondary:{...base.palette.secondary,main:accent,dark:accent}}}:base;
      root.render(React.createElement(IntlProvider,{locale,defaultLocale:'en',messages:/^zh\b/i.test(locale)?messages:undefined},
        React.createElement(ThemeProvider,{theme:activeTheme},React.createElement(types[type],props))));
  }
  return {
    render(props,accent){
      selectPoint=props.onScatterPoint;
      redraw=()=>draw(props,accent);
      redraw();
    },
    clear(){redraw=null;release();selectPoint=null;root.render(null)},
    unmount(){observer?.disconnect();redraw=null;host.removeEventListener('click',bind,true);release();selectPoint=null;root.unmount()}
  };
}

export function objectReferenceCell(value,openObject){
  const id=String(value.id);
  return openObject?React.createElement('button',{type:'button',onClick:event=>{event.stopPropagation();openObject(value.type,id)}},id):
    React.createElement('a',{href:'/#/browser/views?selected='+encodeURIComponent(value.type+'~'+id),target:'_blank',rel:'noopener'},id);
}

// Use the actual chart scale, including its responsive axis margins.
import {getInstanceByDom} from 'echarts/core';
export function timeAtPointer(canvas,clientX,clientY){
  const host=canvas.closest('[_echarts_instance_]');
  const chart=host&&getInstanceByDom(host);
  if(!chart)return null;
  const bounds=host.getBoundingClientRect();
  return chart.convertFromPixel({seriesIndex:0},[clientX-bounds.left,clientY-bounds.top])?.[0]??null;
}
