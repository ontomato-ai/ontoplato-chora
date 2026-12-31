import {defaultMapConfig} from './default-map-config.mjs';
import {exportProject,importProject} from './workflow-project.mjs';
import {namedBookmarks} from './named-bookmarks.mjs';
import {parseBookmark} from './device-bookmark.mjs';
import {selectionDrawing} from './device-selection.mjs';
import {regionCounts} from './region-analysis.mjs';
import {gridLayer} from './grid-layer.mjs';
import {categoryColors} from './category-colors.mjs';
import {executeFlow} from './workflow.mjs';
import {markerIcon,iconDialog} from './marker-icons.mjs';
import {categoryProps,embeddedWidget,timeProps} from './embedded-widget.mjs';
import {initialDesign,validDesign,fields,graphRows} from './panel-design.mjs';
import {openDesigner} from './panel-designer.mjs';
import {reportMinute,reportTime} from './device-crossfilter.mjs';
import {barFilter} from './bar-filter.mjs';
import * as libre from 'maplibre-gl';
import {baseStyle} from './base.mjs';
import {createMap} from './basemap.mjs';

import {language,t,normalize,mapLocale} from './locale.mjs';
const el=id=>document.getElementById(id);
const text=(id,zh,en)=>{el(id).textContent=t(zh,en)};
text('config','地图配置与样例','Map configuration and examples');
text('subtitle','/ 空间分析','/ Spatial analysis');text('devices','设备地图','Device map');text('kepler','设备图层编辑','Edit device layers');text('sample','站点流向样例','Station flow sample');
text('heading','本体设备','Ontology devices');text('source','数据来源 · 当前域的对象实例','Source · Object instances in your current domain');text('refresh','刷新设备','Refresh devices');text('detail','查看本体对象详情','View ontology record');text('recordTitle','本体对象详情','Ontology record');text('close','关闭','Close');
document.title=t('本体设备地图','Ontology device map');
const map=createMap(libre,{container:'map',style:baseStyle(),locale:mapLocale},()=>{first=true;render(true)});
let selectedRegion=null,selectionArea=null,actionRequest=null;
const viewportFilter=el('viewport-filter');
text('viewport-label','按当前视野筛选','Filter by current map view');
viewportFilter.onchange=()=>render(true);
map.on('moveend',()=>{if(viewportFilter.checked&&loaded&&mode==='devices')render(true)});
text('draw-box','矩形圈选','Draw rectangle');text('clear-box','清除圈选','Clear selection');
text('draw-polygon','多边形圈选','Draw polygon');text('finish-polygon','完成圈选','Finish polygon');text('undo-vertex','撤销顶点','Undo vertex');
const drawing=selectionDrawing(map,{box:el('draw-box'),polygon:el('draw-polygon'),finish:el('finish-polygon'),undo:el('undo-vertex'),clear:el('clear-box'),status:el('draw-status')},id=>markers.get(id)?.getLngLat().toArray(),corners=>{
  selectionArea=corners?{features:[{type:'Feature',id:'selection',properties:{name:'selection'},geometry:{type:'Polygon',coordinates:[corners]}}]}:null;
  render();
});
const regionLabel=document.createElement('label'),regionSelect=document.createElement('select');
regionLabel.id='region-control';regionLabel.hidden=true;regionLabel.textContent=t('地图区域','Map region');
regionLabel.append(regionSelect);el('list').before(regionLabel);
function chooseRegion(value){selectedRegion=value||null;render()}
regionSelect.onchange=()=>chooseRegion(regionSelect.value);
const updateGrid=gridLayer(map,chooseRegion);
map.addControl(new libre.NavigationControl());
let rows=[],selected,objectType,serial=0,listRequest,detailRequest,mode,child,first=true,loaded=false;
const markers=new Map();
const position=r=>Number.isFinite(r.longitude)&&Number.isFinite(r.latitude)&&Math.abs(r.longitude)<=180&&Math.abs(r.latitude)<=85;
const title=r=>String(r.name||r.id);
let statusFilter=null,reports=[],available=false;
const localStatus=key=>({CLEARED:t('已解除','Cleared'),NORMAL:t('正常','Normal'),ALARM:t('告警','Alarm'),WARNING:t('预警','Warning')}[key]||key||t('未填写','Unspecified'));
const statusChart=barFilter(el('status-chart'),t('当前告警状态 · 设备数','Current alarm status · devices'),t('点击扇区或状态条筛选泵和巡检上报。','Select a sector or status bar to filter pumps and reports.'),key=>{statusFilter=key;render()});
const pieHost=document.createElement('div');
el('status-chart').querySelector('.filter-bars').before(pieHost);
const statusPie=embeddedWidget(pieHost,'PieWidgetUI');
text('time-title','巡检上报时间','Inspection report time');
text('time-help','按北京时间选择起止分钟，包含两端。地图显示期间有上报的设备。','Choose an inclusive range in Beijing time. The map shows devices with reports in that period.');
text('start-label','从','From');text('end-label','至','Through');text('clear-time','全部时间','All time');
let design=structuredClone(initialDesign),inspectionRows=null;
const pendingPanel=new Map();
function panelRequest(kind,payload){
  const request=ask(kind,payload);
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{pendingPanel.delete(request);reject(Error(t('请求超时，请重新打开编辑器核对。','Request timed out. Reopen the editor to check.')))},65000);
    pendingPanel.set(request,msg=>{clearTimeout(timer);if(msg.failed||msg.conflict)reject(Error(t('保存或读取未确认。请关闭并重新打开编辑器以载入最新版本。','Read or save not confirmed. Reopen to load the latest version.')));else resolve(msg)});
  });
}
const restoreBookmark=namedBookmarks(panelRequest,()=>parseBookmark({version:1,center:map.getCenter().wrap().toArray(),zoom:map.getZoom(),bearing:map.getBearing(),pitch:map.getPitch(),
      viewport:viewportFilter.checked,selection:drawing.current(),filters:{category:statusFilter,region:selectedRegion,start:el('start').value,end:el('end').value}}),state=>{
    first=false;viewportFilter.checked=state.viewport;
    map.jumpTo({center:state.center,zoom:state.zoom,bearing:state.bearing,pitch:state.pitch});
    statusFilter=state.filters.category;selectedRegion=state.filters.region;
    for(const id of ['start','end']){
      const value=state.filters[id],input=el(id);
      if(value&&![...input.options].some(option=>option.value===value))input.add(new Option(value,value));
      input.value=value;
    }
    drawing.restore(state.selection);
});
async function readPanel(shared=false){
  if(!shared){
  const saved=await panelRequest('panel-layout');
  if(saved.design){if(!validDesign(saved.design))throw Error(t('面板配置无效','Invalid panel design'));design=saved.design;applyLayout();return}
  }
  const msg=await panelRequest('load-map');
  const doc=msg.config?JSON.parse(msg.config):null;
  const conf=doc?.config?.ontoPlatoPanel??structuredClone(initialDesign);
  if(!validDesign(conf))throw Error(t('面板配置格式不受支持','Unsupported panel configuration'));
  design=conf;applyLayout();return {doc,revision:msg.revision};
}
function applyLayout(){
  statusFilter=null;selectedRegion=null;
  for(const [key,id] of [['pie','status-chart'],['time','activity']]){
    const visible=[...design.layout.left,...design.layout.right].includes(key);
    el(id).style.display=visible?'':'none';
  }
  for(const side of ['left','right']){
    for(const key of design.layout[side])el('panel-'+side).append(el(key==='pie'?'status-chart':'activity'));
  }
  el('panel-right').hidden=!design.layout.right.length;
  const name={alarm_state:t('当前告警状态','Alarm status'),name:t('设备名称','Device name'),id:t('设备编号','Device ID')}[design.pieField];
  el('status-chart').querySelector('h2').textContent=name+t(' · 设备数',' · Device count');
  prepare(inspectionRows);render()
}
text('panel-edit','编辑域面板','Edit domain panel');text('personal-edit','编辑我的视图','Edit my view');
async function editPanel(shared){
  const button=el(shared?'panel-edit':'personal-edit');button.disabled=true;
  try{
    const previous=design;const original=await readPanel(shared);const editing=design;
    if(shared){design=previous;applyLayout()}
    el('panel-state').textContent='';
    openDesigner(editing,async next=>{
      const clean=importProject(exportProject(next));
      if(shared){
        const doc=structuredClone(original.doc??defaultMapConfig(rows.find(position),true));
        doc.config.ontoPlatoPanel=clean;
        await panelRequest('save-map',{config:JSON.stringify(doc),previous:original.revision,revision:crypto.randomUUID()});
      }else await panelRequest('save-layout',{design:clean});
      design=clean;applyLayout();
    },()=>{el('panel-state').textContent=shared?t('已保存到当前域本体','Saved to domain ontology'):t('已保存到我的设备地图','Saved to my device map')},
    {rows,inspections:inspectionRows},'layout',shared);
  }catch(e){el('panel-state').textContent=e.message}
  finally{button.disabled=false}
}
el('panel-edit').onclick=()=>editPanel(true);
el('personal-edit').onclick=()=>editPanel(false);
const series=el('time-series');
const timeWidget=embeddedWidget(series,'TimeSeriesWidgetUI');
function drawSeries(points){
  series.hidden=!points.length;
  timeWidget(timeProps(points,(start,end)=>{
    if(el('start').value!==start||el('end').value!==end){el('start').value=start;el('end').value=end;render()}
  },design.bucket));
}
function prepare(inspections){
  available=Array.isArray(inspections);
  const ids=new Set(rows.map(row=>row.id));
  reports=(inspections||[]).filter(r=>ids.has(r.device)).map(r=>({...r,minute:reportMinute(r.time)})).filter(r=>r.minute).map(r=>({...r,minute:r.minute.slice(0,{minute:16,hour:13,day:10}[design.bucket])}));
  if(design.workflow)reports=executeFlow(design,rows,inspections).reports;
  const minutes=[...new Set(reports.map(r=>r.minute))].sort();
  for(const id of ['start','end']){
    const select=el(id);select.replaceChildren(new Option(t('不限','Any time'),''));
    minutes.forEach(m=>select.add(new Option(m,m)));
    select.onchange=()=>{if(el('start').value&&el('end').value&&el('start').value>el('end').value)el(id==='start'?'end':'start').value=select.value;render()};
  }
}
el('clear-time').onclick=()=>{el('start').value=el('end').value='';render()};
text('reports-title','巡检上报明细','Inspection reports');
text('order-help','点击工单编号在新标签页查看，关闭工单即可返回当前筛选。','Open a work order in a new tab. Close it to return to these filters.');
function showReports(records,visible){
  const list=el('report-list');
  el('report-details').hidden=!visible;
  list.replaceChildren();
  if(!visible)return;
  el('order-help').hidden=!records.some(r=>r.order);
  for(const record of records.sort((a,b)=>reportTime(a.time).localeCompare(reportTime(b.time)))){
    const item=document.createElement('li'),stamp=document.createElement('strong'),note=document.createElement('p');
    stamp.textContent=reportTime(record.time)+' · '+record.device;
    note.textContent=record.note||t('无巡检说明','No inspection note');
    item.append(stamp,note);
    if(record.order){
      const link=document.createElement('a');
      link.href='/#/browser/views?selected='+encodeURIComponent('pump_demo_order~'+record.order);
      link.target='_blank';link.rel='noopener';link.textContent=record.order;
      item.append(link);
    }else item.append(t('未关联工单','No linked work order'));
    list.append(item);
  }
}
function devicesInView(devices){
  const {clientWidth,clientHeight}=map.getContainer();
  const center=map.getCenter().lng;
  return devices.filter(row=>{
    if(!position(row))return false;
    const lng=row.longitude+360*Math.round((center-row.longitude)/360);
    const {x,y}=map.project([lng,row.latitude]);
    return x>=0&&x<=clientWidth&&y>=0&&y<=clientHeight;
  });
}
function render(keepSelection=false){
  const start=el('start').value,end=el('end').value;
  const inArea=selectionArea?regionCounts(rows.map(device=>({device})),selectionArea).matched.map(r=>r.device):rows;
  const scoped=viewportFilter.checked?devicesInView(inArea):inArea;
  const scopeIds=(viewportFilter.checked||selectionArea)?new Set(scoped.map(row=>row.id)):null;
  const scopedInspections=scopeIds?inspectionRows?.filter(r=>scopeIds.has(r.device)):inspectionRows;
  const scopedReports=scopeIds?reports.filter(r=>scopeIds.has(r.device)):reports;
  const flow=design.workflow&&executeFlow(design,scoped,scopedInspections,statusFilter,start,end,selectedRegion);
  updateGrid(flow?.grid??[]);
  const areaMap=design.workflow?.nodes.map?.inputs.source==='region';
  regionLabel.hidden=!areaMap;
  if(areaMap){
    regionSelect.replaceChildren(new Option(t('全部区域','All regions'),''));
    for(const area of flow.grid)regionSelect.add(new Option(area.name,area.region));
    regionSelect.value=selectedRegion??'';
  }
  const view=k=>flow?flow[k]:graphRows(design,scoped,scopedReports,k,statusFilter,start,end);
  const states=new Map();
  for(const row of view('pie')){const key=String(row[fields[design.pieField]]??'');states.set(key,(states.get(key)||0)+1)}
  const timeIds=flow?null:new Set(view('time').map(r=>r.id)),timelineData=new Map();const matching=[];
  for(const r of flow?flow.reports:scopedReports){if(timeIds&&!timeIds.has(r.device))continue;timelineData.set(r.minute,(timelineData.get(r.minute)||0)+1);if((!start||r.minute>=start)&&(!end||r.minute<=end))matching.push(r)}
  const result={visible:view('map'),timeline:timelineData,count:matching.length};
  const keyOf=row=>String(row[fields[design.pieField]]??'');
  const scale=categoryColors(rows.map(keyOf),design.palette);
  const color=key=>scale.get(key)??'#778080';
  const bins=Array.from(states,([key,count])=>({key,count,color:color(key),label:design.pieField==='alarm_state'?localStatus(key):key}));
  drawing.setPointLegend(bins);
  statusChart.setData(bins,statusFilter);
  statusPie({...categoryProps(bins,statusFilter,key=>{statusFilter=key;render()}),colors:bins.map(b=>b.color)});
  el('activity').hidden=!loaded;el('time-controls').hidden=!reports.length;
  el('activity-total').textContent=available?t('选中范围内的巡检上报','Reports in selected range')+' · '+result.count:t('巡检记录读取失败，请检查权限后刷新。','Could not read inspections. Check access and refresh.');
  showReports(matching,available&&Boolean(start||end));
  drawSeries([...result.timeline].sort(([a],[b])=>a.localeCompare(b)));
  if(!keepSelection||!selected||!result.visible.some(row=>row.id===selected.id)){
    actionRequest=null;detailRequest=null;selected=null;el('device-actions').replaceChildren();el('selection').hidden=true;
    if(el('record').open)el('record').close();
  }
  clearMarkers();populate(result.visible,row=>color(keyOf(row)));
  if(selected)markers.get(selected.id)?.getElement().setAttribute('aria-pressed','true');
}
let typeIcon=null,iconActions={},saveRequest;
text('type-icon','类型默认图标','Type default icon');text('device-icon','单台图标','Device icon');
const editIcon=iconDialog(el('icon-dialog'),(scope,id,key)=>new Promise((resolve,reject)=>{
  const request=ask('save-icon',{scope,id,key});
  const timeout=setTimeout(()=>{saveRequest=null;reject(Error(t('保存结果未知，请刷新设备核对。','Save outcome unknown. Refresh devices to verify.')))},55000);
  saveRequest={request,resolve,reject,timeout};
}));
el('type-icon').onclick=()=>editIcon('type',objectType,typeIcon,!!iconActions.type);
el('device-icon').onclick=()=>editIcon('device',selected.id,selected.icon||'inherit',!!iconActions.device);
function paintIcons(){
  for(const row of rows){
    const key=row.icon||typeIcon;
    for(const node of [markers.get(row.id)?.getElement(),listNodes.get(row.id)]){
      if(!node)continue;
      node.querySelector('img')?.remove();
      if(key)node.prepend(markerIcon(key));
    }
  }
}
const listNodes=new Map();
function ask(kind,payload={}){const request=++serial;parent.postMessage({kind,request,...payload},location.origin);return request}
function load(){
  detailRequest=null;selected=null;el('selection').hidden=true;el('record').close();rows=[];loaded=false;statusFilter=null;prepare(null);render();clearMarkers();el('list').replaceChildren();
  text('state','正在读取本体设备…','Loading ontology devices…');listRequest=ask('device-list');
}
function clearMarkers(){for(const marker of markers.values())marker.remove();markers.clear()}
function select(row){
  actionRequest=ask('device-actions',{id:row.id});text('device-actions','正在读取可用 Action…','Loading available actions…');
  selected=row;el('selection').hidden=false;el('selected').textContent=title(row);el('key').textContent=t('对象主键','Primary key')+' · '+row.id;
  for(const [id,m] of markers)m.getElement().setAttribute('aria-pressed',String(row.id===id));
  if(position(row))map.jumpTo({center:[row.longitude,row.latitude],zoom:Math.max(map.getZoom(),15)});
}
function populate(visibleRows,color){
  const list=document.createDocumentFragment(),bounds=new libre.LngLatBounds();
  listNodes.clear();
  for(const row of visibleRows){
    const b=document.createElement('button');b.textContent=title(row)+' · '+row.id;b.onclick=()=>select(row);listNodes.set(row.id,b);list.append(b);
    if(!position(row))continue;
    const pin=document.createElement('button');pin.className='device-pin';pin.dataset.deviceId=row.id;pin.style.borderColor=color(row);pin.textContent=row.id;pin.setAttribute('aria-label',title(row)+' · '+row.id);pin.onclick=()=>select(row);
    markers.set(row.id,new libre.Marker({element:pin}).setLngLat([row.longitude,row.latitude]).addTo(map));bounds.extend([row.longitude,row.latitude]);
  }
  el('list').replaceChildren(list);paintIcons();
  el('state').textContent=rows.length?(!viewportFilter.checked&&!selectionArea&&statusFilter===null&&!el('start').value&&!el('end').value?t('已读取','Loaded'):t('筛选后','Filtered'))+' '+visibleRows.length+t(' 个对象，已定位 ',' objects · mapped ')+markers.size:t('当前身份未读取到设备','No devices visible to this account');
  if(first&&!bounds.isEmpty()){first=false;map.fitBounds(bounds,{padding:75,maxZoom:15,duration:0})}
}
function showRecord(row){
  const body=el('fields');body.replaceChildren();
  if(!row){body.textContent=t('未找到该对象或当前无权读取','Record unavailable for this account');return}
  const dl=document.createElement('dl');
  for(const [label,value] of [[t('本体类型','Object type'),objectType],[t('对象主键','Primary key'),row.id],[t('设备名称','Name'),row.name],[t('经度','Longitude'),row.longitude],[t('纬度','Latitude'),row.latitude],[t('设备状态','Status'),row.status]]){
    const dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=label;dd.textContent=value??'—';dl.append(dt,dd)
  }
  body.append(dl);
}
let editorRequest;
function show(view){
  mode=view;document.querySelector('main').hidden=view!=='devices';el('other').hidden=view==='devices';
  for(const id of ['devices','kepler','sample','config'])el(id).setAttribute('aria-pressed',String(view===id));
  if(view==='devices'){map.resize();return}
  if(view==='kepler'&&!loaded){show('devices');return}
  const file=view==='kepler'?'./editor.html':view==='config'?'./config.html':'./stations.html';
  if(child?.dataset.view===view)return;
  child=document.createElement('iframe');child.dataset.view=view;child.title=el(view).textContent;
  const url=new URL(file,location.href);url.searchParams.set('lang',language);
  if(view==='kepler')url.searchParams.set('source','ontology');
  child.src=url.href;el('other').replaceChildren(child);
}
window.addEventListener('message',event=>{
  if(event.origin!==location.origin)return;
  const msg=event.data||{};
  if(event.source===child?.contentWindow&&msg.kind==='editor-ready'&&mode==='kepler'){
    editorRequest=ask('load-map');return
  }
  if(event.source===child?.contentWindow&&msg.kind==='editor-save'&&mode==='kepler'){
    editorRequest=ask('save-map',{config:msg.config,previous:msg.previous,revision:msg.revision});return
  }
  if(event.source!==parent)return;
  if(pendingPanel.has(msg.request)&&['load-map','save-map','panel-layout','save-layout','read-bookmark','save-bookmark'].includes(msg.kind)){const finish=pendingPanel.get(msg.request);pendingPanel.delete(msg.request);finish(msg);return}
  if(['load-map','save-map'].includes(msg.kind)&&msg.request===editorRequest&&mode==='kepler'&&child?.dataset.view==='kepler'){
    child.contentWindow.postMessage({...msg,rows:rows.filter(position),type:objectType},location.origin);return
  }
  if(msg.kind==='platform-locale'&&normalize(msg.locale)!==language){const url=new URL(location.href);url.searchParams.set('lang',msg.locale);location.replace(url);return}
  if(msg.kind==='device-list'&&msg.request===listRequest){
    objectType=msg.type;el('type').textContent=objectType;
    if(msg.failed){text('state','读取失败，请检查当前身份的设备读取权限并重试。','Read failed. Check device access and retry.');return}
    rows=msg.rows;typeIcon=msg.typeIcon;iconActions=msg.iconActions||{};el('type-icon').hidden=!typeIcon;loaded=true;inspectionRows=msg.inspections;prepare(inspectionRows);render();
    el('personal-edit').disabled=el('panel-edit').disabled=true;
    readPanel().then(restoreBookmark).catch(e=>{el('panel-state').textContent=e.message}).finally(()=>{el('personal-edit').disabled=el('panel-edit').disabled=false});
  }
  if(msg.kind==='save-icon'&&saveRequest&&msg.request===saveRequest.request){
    const pending=saveRequest;saveRequest=null;clearTimeout(pending.timeout);
    if(msg.failed)pending.reject(Error(t('保存或回读失败，请检查动作权限并刷新设备核对。','Save or read-back failed. Check action access and refresh devices.')));
    else{if(msg.scope==='type')typeIcon=msg.value;else{const row=rows.find(r=>r.id===msg.id);if(row)row.icon=msg.value}
      paintIcons();pending.resolve();}
  }
  if(msg.kind==='device-actions'&&msg.request===actionRequest&&selected?.id===msg.id){
    const host=el('device-actions');host.replaceChildren();
    if(msg.failed)host.textContent=t('Action 读取失败，请重新选择设备重试。','Could not read actions. Select the device to retry.');
    else if(!msg.readable)host.textContent=t('当前对象不可读','Device unavailable');
    else if(!msg.names.length)host.textContent=t('当前设备没有可用 Action','No available actions for this device');
    else{const list=document.createElement('ul');for(const name of msg.names){const item=document.createElement('li');item.textContent=name;list.append(item)}host.append(t('可用 Action','Available actions'),list)}
  }
  if(msg.kind==='device-detail'&&msg.request===detailRequest){if(msg.failed)text('fields','对象详情读取失败，请重试。','Could not read the record. Retry.');else showRecord(msg.row)}
});
el('refresh').onclick=()=>{if(child?.dataset.view==='kepler'){child.remove();child=null}load()};
el('detail').onclick=()=>{text('fields','正在按主键查询…','Looking up primary key…');el('record').showModal();detailRequest=ask('device-detail',{id:selected.id})};
el('close').onclick=()=>el('record').close();
for(const id of ['devices','kepler','sample','config'])el(id).onclick=()=>show(id);
show('devices');if(parent!==window)load();else text('state','请通过 OntoPlato 应用入口读取本体设备。','Open the OntoPlato application to read device instances.');
addEventListener('pagehide',()=>{clearMarkers();map.remove()},{once:true});

el('spatial-create').textContent=t('从空间分析模板新建','Create a spatial app');
el('spatial-create').onclick=()=>{location.assign(new URL('./spatial.html',location.href))};
