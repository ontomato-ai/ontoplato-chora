import {sampleAsset} from './sample-asset.mjs';
import {LitColumnLayer} from './column-lighting.mjs';
import {flatGeoFill} from './flat-fill.mjs';
import {compareRows} from './attention.mjs';
import {metricRange,metricPaint} from './metric-focus.mjs';
import {age,glyph} from './motion.mjs';
import {styleTriggers} from './style-triggers.mjs';
import {ScatterplotLayer,GeoJsonLayer,TextLayer,IconLayer,BitmapLayer,PathLayer} from '@deck.gl/layers';
import {HeatmapLayer} from '@deck.gl/aggregation-layers';
import {VectorTileLayer} from '@deck.gl/carto';
import {TileLayer} from '@deck.gl/geo-layers';
import {MaskExtension} from '@deck.gl/extensions';
import {MVTLoader} from '@loaders.gl/mvt';
import {FlowArcLayer} from '../flow-arcs.mjs';
import {styleColors} from '../style-values.mjs';
import {visibleLabels} from '../analysis/symbols.mjs';
import {kinds,extensions,tiles,cleanColor} from './model.mjs';
const rgb=c=>(cleanColor(c)?c:'#2169b4').slice(1).match(/../g).map(s=>parseInt(s,16));
function paint(l,data,categoryColor){
  const colors=styleColors(l.palette||'Prism',6).map(rgb);
  const keys=new Map();
  let lo=Infinity,hi=-Infinity;
  for(const d of data){
    if(!keys.has(d.row[l.category]))keys.set(d.row[l.category],keys.size);
    lo=Math.min(lo,d.value);hi=Math.max(hi,d.value);
  }
  return d=>{
    if(d.active&&l.highlight!==false)return [255,137,12];
    if(!l.palette&&!l.category)return rgb(l.color);
    if(l.category&&categoryColor)return rgb(categoryColor(d.row[l.category]));
    const i=l.category?keys.get(d.row[l.category])%colors.length:Math.round((d.value-lo)/(hi-lo||1)*(colors.length-1));
    return colors[i];
  };
}
const pos=d=>d.position;
// A prepacked mask avoids asynchronous SVG decoding when changing symbols.
const iconMapping={
  rest:{x:96,y:0,width:32,height:32,mask:true},
  diamond:{x:0,y:0,width:32,height:32,mask:true},
  arrow:{x:64,y:0,width:32,height:32,mask:true},
  pin:{x:32,y:0,width:32,height:32,mask:true}
};
let atlas;
function iconAtlas(){
  if(atlas)return atlas;
  const canvas=document.createElement('canvas');
  canvas.width=128;canvas.height=32;
  const ctx=canvas.getContext('2d');
  ctx.fill(new Path2D('M16 1L31 16 16 31 1 16Z'));
  ctx.translate(32,0);
  ctx.fill(new Path2D('M16 31C12 25 4 18 4 12A12 12 0 1 1 28 12C28 18 20 25 16 31Z'));
  ctx.translate(32,0);
  ctx.fill(new Path2D('M16 1L26 29L16 24L6 29Z'));
  ctx.translate(32,0);
  ctx.beginPath();ctx.arc(16,16,11,0,Math.PI*2);ctx.fill();
  ctx.clearRect(12,12,8,8);
  atlas=canvas;
  return atlas;
}
function point({l,base,tint}){
  if(l.metricFocus){
    const f=l.metricFocus,range=metricRange(base.data.map(d=>d.row),f);
    const compared=f.criteria&&compareRows(base.data.map(d=>d.row),f.criteria,f.logic);
    const hits=new Set(compared?.hits),valid=new Set(compared?.valid);
    const triggers=[f.logic,JSON.stringify(f.criteria),f.field,f.order,f.theme,range?.min,range?.max,l.highlight];
    const paint=d=>!compared?metricPaint(d.row,f,range):
      hits.has(d.row)?{color:'#c53924',size:17}:valid.has(d.row)?{color:'#3980b6',size:9}:{color:'#9ca3af',size:5};
    return new ScatterplotLayer({...base,getPosition:pos,radiusUnits:'pixels',getRadius:d=>paint(d).size+(d.active?3:0),
      getFillColor:d=>rgb(paint(d).color),stroked:true,lineWidthUnits:'pixels',getLineWidth:d=>d.active?4:2,
      getLineColor:d=>d.active?[255,190,50]:[255,255,255],updateTriggers:{getRadius:triggers,getFillColor:triggers,getLineWidth:triggers,getLineColor:triggers}});
  }
  const size=d=>(l.size??7)*(l.sized?Math.sqrt(Math.max(0,d.value)):1)+(d.active&&l.highlight!==false?3:0);
  if(l.bearing||l.velocity){
    const heading=d=>Object.hasOwn(d,'observedBearing')?d.observedBearing:d.row[l.bearing];
    return new IconLayer({...base,id:l.id+':bearing',getPosition:pos,iconAtlas:iconAtlas(),iconMapping,
      billboard:false,getIcon:d=>Object.hasOwn(d,'observedBearing')?(Number.isFinite(heading(d))?'arrow':'diamond'):glyph(l,d.row),
      getAngle:d=>-(heading(d)??0),getSize:d=>size(d)*(Number.isFinite(heading(d))?2.7:1.4),getColor:tint});
  }
  if(l.icon)return new IconLayer({...base,id:l.id+':icon',getPosition:pos,iconAtlas:iconAtlas(),iconMapping,getIcon:()=>l.icon,getSize:d=>size(d)*3,getColor:tint});
  return new ScatterplotLayer({...base,getPosition:pos,radiusUnits:'pixels',getRadius:size,
    getFillColor:tint,stroked:true,getLineWidth:l.width??1.5,lineWidthUnits:'pixels',getLineColor:rgb(l.stroke??'#ffffff')});
}
const outline=l=>d=>d.active&&l.highlight!==false?[255,137,12]:rgb(l.stroke??'#ffffff');
function geo({l,base,tint}){
  const line=l.type==='Line';
  return new GeoJsonLayer({...base,...(!l.height?{_subLayerProps:flatGeoFill}:{}),filled:l.fill!==false,stroked:true,getFillColor:tint,
    getLineColor:line?tint:outline(l),
    getLineWidth:l.width??1,lineWidthUnits:'pixels',extruded:!!l.height,getElevation:d=>(l.height??0)*d.value});
}
function arc({l,base,tint}){
  return new FlowArcLayer({...base,phase:0,getSourcePosition:pos,getTargetPosition:d=>d.target,
    getSourceColor:tint,getTargetColor:rgb(l.stroke??'#f6a735'),getWidth:l.width??3,getHeight:l.height??0.55});
}
// deck.gl scans every weight texel to normalize the heatmap after a camera change.
const synchronizedHeatmapTextureSize=512;
function heat({base,l,synchronized}){
  return new HeatmapLayer({...base,pickable:false,getPosition:pos,getWeight:d=>Math.max(0,d.value),radiusPixels:l.radius??40,
    ...(synchronized?{weightsTextureSize:synchronizedHeatmapTextureSize}:{}),
    colorRange:styleColors(l.palette||'Sunset',6).map(rgb)});
}
function column({base,l,tint}){
  return new LitColumnLayer({...base,radius:l.radius??35,getPosition:pos,getFillColor:tint,
    getElevation:d=>Math.max(0,d.value),elevationScale:l.height??12,diskResolution:20});
}
function tile({base,l,source,notice,mask,reader}){
  if(!/^[a-z][a-z0-9-]{0,63}$/.test(source.type))throw Error('请绑定授权瓦片源');
  // Workbench previews run inside an opaque, scripts-only srcdoc frame.
  const embedded=location.href==='about:srcdoc';
  const host=embedded?new URL(document.baseURI):location;
  if(!/^https?:$/.test(host.protocol))throw Error('请在授权平台中打开瓦片图层');
  const local=typeof CHORA_INDEPENDENT!=='undefined'&&CHORA_INDEPENDENT?false:
    source.type==='sample'&&['http://127.0.0.1:3000','http://127.0.0.1:4878'].includes(host.origin);
  const root=(typeof CHORA_INDEPENDENT!=='undefined'&&CHORA_INDEPENDENT?host.origin:
    local?'http://127.0.0.1:4878':host.origin)+'/chora-tiles/'+source.type;
  const read=async(url,signal)=>{
    if(reader)return reader.read(url,signal);
    const address=source.type==='sample'&&typeof CHORA_SAMPLE_XYZ!=='undefined'
      ?sampleAsset(url,import.meta.url,host.origin,CHORA_SAMPLE_XYZ):url;
    const response=await fetch(address,{credentials:local||embedded?'omit':'same-origin',redirect:'error',referrerPolicy:'no-referrer',
      signal:AbortSignal.any([signal??new AbortController().signal,AbortSignal.timeout(10000)])});
    if(!response.ok)throw Error('瓦片请求失败');
    return response;
  };
  const {data,...shared}=base;
  const common={...shared,onTileError:()=>notice(l,'瓦片不可用，请检查服务或读取权限')};
  if(l.type==='VectorTile')return new VectorTileLayer({...common,
    ...(reader?{lineWidthUnits:'pixels',lineWidthMinPixels:1,getLineWidth:l.width??2}:{}),
    data:{tiles:[root+'/{z}/{x}/{y}.mvt?formatTiles=mvt'],minzoom:0,maxzoom:18},
    fetch:async(url,{signal})=>MVTLoader.parse(await (await read(url,signal)).arrayBuffer(),{mvt:{coordinates:'local',shape:'binary'}}),
    pointRadiusUnits:'pixels',getPointRadius:l.size??5,getFillColor:rgb(l.color),getLineColor:rgb(l.stroke)});
  return new TileLayer({...common,pickable:false,data:root+'/{z}/{x}/{y}.png',maxZoom:18,
    getTileData:async({url,signal})=>createImageBitmap(await (await read(url,signal)).blob()),
    onTileUnload:t=>t.content?.close?.(),
    renderSubLayers:props=>{
      const {west,south,east,north}=props.tile.bbox;
      return new BitmapLayer(props,{data:null,image:props.data,bounds:[west,south,east,north],
        ...(mask?{maskId:mask,extensions:[new MaskExtension()]}:{})});
    }});
}
const renderers={Point:point,Cluster:point,Polygon:geo,Line:geo,Choropleth:geo,H3:geo,Quadbin:geo,
  Column:column,Heatmap:heat,Arc:arc,VectorTile:tile,RasterTile:tile};
export const registry=Object.fromEntries(Object.entries(kinds).map(([type,title])=>[type,{
  title,component:'Chora'+type+'Layer',render:renderers[type],geometry:tiles(type)?'tile':
    ['Line','Polygon','Choropleth'].includes(type)?'geometry':'position',
  pick:!['Heatmap','RasterTile'].includes(type)
}]));
export function drawLayer(l,description,notice,mask,reader){
  const {source}=description;
  const aggregates=l.adaptive?description.data.filter(d=>d.group):[];
  const data=aggregates.length?description.data.filter(d=>!d.group):description.data;
  const spec=extensions.get(l.type)??registry[l.type];
  const base={id:l.id,data,pickable:spec.pick&&(l.click!==false||l.infoHover!=='off'),opacity:l.opacity??0.85,
    parameters:{depthWriteEnabled:false,depthCompare:'always'}};
  if(l.type==='Point'&&data.some(d=>d.modelOffset))base.data=data.filter(d=>!d.modelOffset);
  const colors=paint(l,data,description.categoryColor);
  const tint=d=>description.fadeMs&&!d.active&&(age(d.row,l,description.at)??Infinity)>description.fadeMs?[127,139,151,100]:colors(d);
  const layers=[spec.render({l,base:{...base,updateTriggers:styleTriggers(l)},tint,source,notice,mask,reader,
    synchronized:description.synchronized})];
  if(l.type==='Point'&&(l.bearing||l.velocity)&&!l.metricFocus){
    const marker=layers[0];
    layers.unshift(marker.clone({id:l.id+':halo',pickable:false,getColor:[255,255,255],
      getSize:d=>marker.props.getSize(d)+4}));
  }
  if(aggregates.length){
    const grouped={...base,data:aggregates};
    layers.push(new ScatterplotLayer({...grouped,id:l.id+':groups',getPosition:pos,radiusUnits:'pixels',
      getRadius:d=>10+Math.log2(d.ids.length)*1.5,getFillColor:[18,80,120],getLineColor:[245,253,255],
      stroked:true,lineWidthUnits:'pixels',getLineWidth:2,opacity:0.96}));
    layers.push(new TextLayer({...grouped,id:l.id+':counts',pickable:false,getPosition:pos,
      getText:d=>String(d.ids.length),getColor:[255,255,255],getSize:12,fontWeight:700,opacity:1}));
  }
  // GeoJsonLayer skips polygon strokes when extruded. Keep explicit grid
  // outlines at the same height as the top face without intercepting picks.
  if(l.height&&['H3','Quadbin'].includes(l.type)&&(l.width!=null||l.stroke)&&(l.width??1)>0){
    layers.push(new PathLayer({...base,id:l.id+':rim',pickable:false,widthUnits:'pixels',
      getPath:d=>d.geometry.coordinates[0].map(([x,y])=>[x,y,l.height*d.value]),
      getColor:outline(l),getWidth:l.width??1,
      updateTriggers:{getPath:[l.height],getColor:[l.stroke,l.highlight]}}));
  }
  if(description.context?.length)layers.unshift(new ScatterplotLayer({id:l.id+':context',data:description.context,
    getPosition:d=>[d.x,d.y],getFillColor:d=>rgb(d.color),radiusUnits:'pixels',getRadius:12,opacity:0.52,pickable:false}));
  if(description.zones?.length)layers.unshift(new GeoJsonLayer({id:l.id+':zones',pickable:false,
    data:description.zones.map(z=>({type:'Feature',properties:{},geometry:z.geometry})),getFillColor:[23,145,137,20],
    getLineColor:[15,132,129],lineWidthUnits:'pixels',getLineWidth:2}));
  if(description.stops?.length)layers.push(new ScatterplotLayer({id:l.id+':stops',data:description.stops,
    getPosition:d=>d.point,filled:false,stroked:true,getLineColor:[167,73,195],getLineWidth:3,lineWidthUnits:'pixels',
    radiusUnits:'pixels',getRadius:10,pickable:false}));
  if(description.pathsByObject?.length)layers.unshift(new PathLayer({id:l.id+':object-tracks',data:description.pathsByObject,
    getPath:d=>d.path,getColor:d=>rgb(d.color),getWidth:3,widthUnits:'pixels',pickable:false,opacity:0.94}));
  if(description.trails?.length)layers.unshift(new PathLayer({id:l.id+':track',data:description.trails,
    getPath:path=>path,getColor:rgb(l.color),getWidth:3,widthUnits:'pixels',pickable:false,opacity:0.8}));
  if(!description.hideLabels&&(l.label||l.type==='Cluster')){
    const label=d=>d.group?String(d.ids.length):String(d.row[l.label]??'');
    const position=d=>d.position??(d.geometry.type==='Polygon'?d.geometry.coordinates[0][0]:d.geometry.coordinates.flat(4).slice(0,2));
    // Coincident observations remain distinct for selection and aggregation.
    const seen=new Set();
    const labels=description.project?visibleLabels(data,d=>description.project(position(d)),label,l.fontSize??12):data.filter(item=>{
      const key=JSON.stringify([position(item),label(item)]);
      if(seen.has(key))return false;
      seen.add(key);return true;
    });
    layers.push(new TextLayer({...base,data:labels,id:l.id+':labels',pickable:false,characterSet:'auto',
      getPosition:position,getText:label,updateTriggers:{getText:[l.label],getPixelOffset:[l.size,l.observed]},getColor:rgb(l.labelColor??'#142f47'),
      getSize:l.fontSize??12,getPixelOffset:d=>[0,-(d.modelOffset??((l.size??7)+(l.observed?16:10)))],
      ...l.voyage?{background:true,getBackgroundColor:[4,20,37,201],backgroundPadding:[6,3],fontWeight:600}:
        l.observed?{background:true,getBackgroundColor:[255,255,255,225],backgroundPadding:[4,2],fontWeight:600}:{}}));
  }
  return layers;
}
export const maskLayer=(id,geometry)=>new GeoJsonLayer({_subLayerProps:flatGeoFill,id,operation:'mask',data:[{type:'Feature',properties:{},geometry}]});
