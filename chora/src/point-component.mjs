import {infoStyles} from './info-card.mjs';
import {useMapInfo} from './map-info.mjs';
import {OfficialSurface} from './official-surface.mjs';
import {computed,defineComponent,h,inject,onBeforeUnmount,onMounted,ref,watch} from 'vue';
import {useMember} from '@ontomato/sdk/panel';
import * as maplibregl from 'maplibre-gl';
import {pointFeatures} from './point-data.mjs';
import {baseStyle} from './base.mjs';
import {createMap} from './basemap.mjs';

export const DevicePoints=defineComponent({name:'DevicePoints',props:{mapOnly:Boolean},setup(props){
  const member=useMember(),metric=member.data.use('metric'),container=ref(null),failed=ref(false);
  const result=inject('choraPointResult',null)??computed(()=>metric.value.status==='ready'?pointFeatures(metric.value.value,member.projection.config,member.inputs.value.selectedPeriod,member.inputs.value.selectedDevice):null);
  const t=(zh,en)=>(document.documentElement.lang||localStorage.getItem('app-locale')||'zh').startsWith('zh')?zh:en;
  const previewStyle=inject('choraPreviewMapStyle',null);
  const drawing=inject('inspectionDrawing',null);

  const regions=inject('inspectionRegions',null);
  const markers=new Map();
  const info=useMapInfo(member,metric,result,markers);
  const labels=inject('inspectionLabels',null);
  const magnitude=inject('inspectionMagnitude',null);
  function label(element,id){
    const text=labels?.value?.get(id)??id;
    element.dataset.label=text;
    element.setAttribute('aria-label',(styling&&!labels?'选择对象 ':'选择设备 ')+text);

    if(magnitude){
      const size=magnitude.value.get(id);
      if(size)element.style.width=element.style.height=size+'px';
    }
  }
  if(labels)watch(labels,()=>{for(const [id,m] of markers)label(m.getElement(),id)});
  function syncMarkers(features){
    const current=new Set(features.map(f=>String(f.properties.device)));
    for(const [id,marker] of markers)if(!current.has(id)){marker.remove();markers.delete(id)}
    for(const f of features){
      const id=String(f.properties.device);
      if(markers.has(id)){
        const current=markers.get(id),xy=f.geometry.coordinates;
        const {lng,lat}=current.getLngLat();
        if(lng!==xy[0]||lat!==xy[1])current.setLngLat(xy);
        continue;
      }
      const element=document.createElement('button');
      element.type='button';element.className='device-pin';element.dataset.deviceId=id;
      element.style.cssText='border:2px solid white;border-radius:50%;width:18px;height:18px;padding:0;background:#126e67;cursor:pointer';
      label(element,id);
      if(!labels&&styling)element.style.background='transparent';
      info.events(element,id);
      markers.set(id,new maplibregl.Marker({element}).setLngLat(f.geometry.coordinates).addTo(map));
    }
  }
  const styling=inject('choraDisplay',null);
  let map,observer,applyStyle,regionBounds;
  function repaint(){
    if(!map?.getSource('devices'))return;
    const display=styling?.display.value??{};
    const features=result.value?.features??[];
    const points=!display.mapKind||display.mapKind==='points';
    syncMarkers(points?info.visible.value:[]);
    info.sync();
    if(!points)map.getSource('devices').setData({type:'FeatureCollection',features});
    applyStyle?.(points?info.visible.value:features,display);
  }
  if(styling)watch(styling.display,repaint);
  if(regions)watch(regions.selected,id=>{
    if(map?.getLayer('region-fill'))map.setPaintProperty('region-fill','fill-opacity',
      id?['case',['==',['get','zone'],id],0.22,0.035]:0.13);
  });
  let lastExtent='';
  function draw(force=false){
    const source=map?.getSource('devices');if(!source)return;
    const features=info.visible.value;source.setData({type:'FeatureCollection',features});

    repaint();
    const extent=JSON.stringify(features.map(f=>f.geometry.coordinates));
    if(!force&&(extent===lastExtent||info.active.value))return;
    lastExtent=extent;
    if(!regions&&features.length){const bounds=new maplibregl.LngLatBounds();features.forEach(f=>bounds.extend(f.geometry.coordinates));map.fitBounds(bounds,{maxZoom:15,padding:48,duration:0})}
  }
  onMounted(()=>{
    try{
      const style=previewStyle??baseStyle(true);
      map=createMap(maplibregl,{container:container.value,style},()=>{
        if(regionBounds)map.fitBounds(regionBounds,{padding:24,duration:0});else draw(true);
      });

      map.addControl(new maplibregl.NavigationControl({showCompass:false}),'top-right');
      map.on('load',()=>{
        if(regions){
          const data=regions.boundaries;
          map.addSource('regions',{type:'geojson',data});
          map.addLayer({id:'region-fill',source:'regions',type:'fill',paint:{'fill-color':'#218a83','fill-opacity':0.13}});
          map.addLayer({id:'region-edge',source:'regions',type:'line',paint:{'line-color':'#167c74','line-width':2}});
          map.on('click','region-fill',event=>{if(event.originalEvent.target.closest('.device-pin'))return;const id=event.features?.[0]?.properties?.zone;if(id)regions.select(id)});
          const bounds=new maplibregl.LngLatBounds();
          for(const f of data.features)for(const point of f.geometry.coordinates[0])bounds.extend(point);
          regionBounds=bounds;map.fitBounds(bounds,{padding:24,duration:0});
        }
        map.addSource('devices',{type:'geojson',data:{type:'FeatureCollection',features:[]}});
        map.addLayer({id:'device-points',source:'devices',type:'circle',paint:{'circle-radius':7,'circle-color':'#126e67','circle-stroke-color':'#fff','circle-stroke-width':2}});
        if(styling){applyStyle=styling.create(map);map.on('basemapchange',repaint)}
        info.attach(map);
        draw()
      });
      if(drawing)drawing(map);
      observer=new ResizeObserver(()=>{
        map.resize();
        if(regionBounds)map.fitBounds(regionBounds,{padding:24,duration:0});
        else if(labels)draw(true);
      });observer.observe(container.value);
    }catch{failed.value=true}
  });
  watch([result,info.visible],()=>draw());onBeforeUnmount(()=>{observer?.disconnect();map?.remove()});
  return ()=>{
    const r=result.value,devices=r?.features?.map(f=>f.properties.device)??[];
    const countLabel=styling&&!labels?t('对象数 ','Objects '):t('设备数 ','Devices ');
    const state=metric.value.status;
    const status=r?.error?t('检查设备、经纬度和时段列绑定','Check device, coordinate and period bindings'):
      state==='loading'?t('正在读取点位','Loading points'):state==='ready'||state==='empty'?countLabel+devices.length:t('无法读取点位','Unable to read points');
    return h('section',{class:'ci-layer','aria-label':t('设备位置','Device locations')},[
      h('style',infoStyles),
      previewStyle?null:h('link',{rel:'stylesheet',href:new URL('./site/libre.css',import.meta.url).href}),
      h('div',{class:'ci-map',onKeydown:e=>{if(e.key==='Escape'&&info.active.value&&!e.target.closest('.rectangle-input'))info.dismiss()}},[
        h('div',{ref:container,style:{height:'320px',position:'relative'}}),info.render()
      ]),h('div',{role:'status'},!r?.error&&['empty','ready'].includes(state)?(props.mapOnly?status:h(OfficialSurface,{type:'FormulaWidgetUI',options:{data:devices.length,animation:false,formatter:n=>countLabel+n}})):status),
      failed.value?h('p',t('地图渲染失败','Map rendering failed')):null,
      r?.invalid?h('p',t('无有效编号或坐标的记录：','Rows missing ID or coordinates: ')+r.invalid):null,
      metric.value.value?.truncation?h('p',t('仅显示指标返回的部分记录','Partial metric result')):null,
      h('ul',devices.map(id=>h('li',{key:id},String(id))))]);
  };
}});
