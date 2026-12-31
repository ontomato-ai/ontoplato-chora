import * as z from 'zod';
import {checkConfig,checkPlan,cleanColor} from '../multi/model.mjs';
import {styleColors} from '../style-values.mjs';

const band=z.strictObject({name:z.string().trim().min(1),unit:z.string().trim().min(1),nodata:z.number().nullable(),
  values:z.array(z.array(z.number().nullable()).min(1)).min(1)});
const grid=z.strictObject({crs:z.literal('EPSG:4326'),bounds:z.tuple([z.number(),z.number(),z.number(),z.number()]),bands:z.array(band).min(1)});
export function rasterGrid(input){
  const parsed=grid.safeParse(input);
  if(!parsed.success)throw Error('需要 EPSG:4326 数值栅格及范围、波段、单位、无数据值');
  const {bounds,bands}=parsed.data,[w,s,e,n]=bounds;
  if(w< -180||s< -90||e>180||n>90||w>=e||s>=n)throw Error('栅格范围无效');
  const width=bands[0].values[0].length,height=bands[0].values.length;
  if(width*height>16384)throw Error('请先裁剪至 16384 个栅格以内');
  if(new Set(bands.map(b=>b.name)).size!==bands.length||bands.some(b=>b.values.length!==height||b.values.some(row=>row.length!==width)))throw Error('波段名重复或行列不一致');
  return parsed.data;
}
export function rasterResult(grid,name,position){
  const selected=grid?.bands.find(b=>b.name===name);
  if(!selected)throw Error('请导入数值栅格并选择波段');
  const {values,unit,nodata}=selected,[w,s,e,n]=grid.bounds;
  const dx=(e-w)/values[0].length,dy=(n-s)/values.length,colors=styleColors('Sunset',6);
  const valid=values.flat().filter(v=>v!=null&&v!==nodata);
  const min=Math.min(...valid),max=Math.max(...valid);
  const rows=values.flatMap((row,y)=>row.map((v,x)=>{
    const l=w+x*dx,r=w+(x+1)*dx,t=n-y*dy,b=n-(y+1)*dy;
    const missing=v==null||v===nodata;
    return {id:y+':'+x,band:name,unit,value:missing?null:v,color:missing?'#a0acb8':colors[Math.round((v-min)/(max-min||1)*5)],
      geometry:{type:'Polygon',coordinates:[[[l,t],[r,t],[r,b],[l,b],[l,t]]]}};
  }));
  let summary='点选栅格读取数值';
  if(position){
    const [x,y]=position;
    if(x<w||x>=e||y<=s||y>n)summary='位置超出栅格范围';
    else{
      const row=Math.min(values.length-1,Math.floor((n-y)/dy));
      const col=Math.min(values[0].length-1,Math.floor((x-w)/dx));
      const cell=rows[row*values[0].length+col];
      summary=name+' · '+(cell.value==null?'无数据':cell.value+' '+unit);
    }
  }
  return {rows,summary,fit:!position,legend:[...valid.length?colors.map((c,i)=>[(min+(max-min)*i/5).toFixed(2)+' '+unit,c]):[],['无数据','#a0acb8']]};
}

// 不拉取外部地址，只提取本地文件里的静态图层与样式。来源必须重新指定。
function inspect(value,depth=0,editor){
  if(depth>24)throw Error('文件层级过深');
  if(typeof value==='string'&&/(?:<\/?\w|javascript:|data:|https?:|bearer\s|(?:token|key|password)=)/i.test(value))throw Error('请移除脚本、地址及凭据');
  if(!value||typeof value!=='object')return;
  for(const [k,v] of Object.entries(value)){
    if(value===editor&&k==='features'&&Array.isArray(v)&&v.length===0)continue;
    if(/token|password|cookie|secret|api.?key|authorization|credentials|^(?!description$).*script|^on\w+|^(__proto__|constructor|prototype|rows|features|data|datasets|html|sql|query)$/i.test(k))throw Error('请移除脚本、行数据和凭据字段');
    inspect(v,depth+1,editor);
  }
}
export function inspectMap(input){
  const native=['chora-map-v1','carto-map-v1'].includes(input?.version);
  const cfg=input?.keplerMapConfig??input?.keplerGlConfig??input;
  const state=cfg?.config?.visState??cfg?.visState;
  inspect(input,0,!native&&cfg?.version==='v1'?state?.editor:undefined);
  if(native){checkConfig(input);checkPlan(input)}
  const layers=native?input.layers:state?.layers;
  if(!Array.isArray(layers)||!layers.length||layers.length>100)throw Error('请选择含图层的 Chora 或 Kepler 地图配置');
  const list=layers.map((item,index)=>{
    const c=native?item:item?.config;
    if(!c||typeof c!=='object'||typeof item.type!=='string')throw Error('第 '+(index+1)+' 个图层配置不完整');
    const type=native?item.type:({point:'Point',geojson:'GeoJSON',line:'Line',heatmap:'Heatmap',hexagonId:'H3',cluster:'Cluster'})[item.type];
    let color=c.color;
    if(Array.isArray(color)&&color.length===3&&color.every(i=>Number.isInteger(i)&&i>=0&&i<256))color='#'+color.map(i=>i.toString(16).padStart(2,'0')).join('');
    const pending=[];
    const convertible=['Point','Polygon','Line','GeoJSON'].includes(type);
    if(!convertible)pending.push('暂不转换 '+item.type);
    if(type==='GeoJSON')pending.push('核对重绑来源的几何类型');
    if(color!==undefined&&!cleanColor(color))pending.push('颜色格式');
    const mapped=native?['name','source','type','id','color','label']:['label','dataId','color','columns','visConfig'];
    for(const k of Object.keys(c))if(!mapped.includes(k))pending.push(k);
    if(!native){
      for(const k of Object.keys(item))if(!['id','type','config'].includes(k))pending.push(k);
      for(const k of Object.keys(c.visConfig??{}))if(k!=='radius')pending.push('visConfig.'+k);
      if(c.columns)pending.push('重新绑定坐标列');
    }else if(c.label)pending.push('重新绑定标签');
    const size=c.visConfig?.radius;
    if(size!==undefined&&(!['Point','GeoJSON'].includes(type)||!Number.isFinite(size)||size<=0||size>100))pending.push('点半径');
    return {name:String(native?c.name:c.label??item.id??index+1),source:String(native?c.source:c.dataId??'未绑定'),
      type:item.type,convertible,geometry:type,
      color:cleanColor(color)?color:undefined,size:['Point','GeoJSON'].includes(type)&&Number.isFinite(size)&&size>0&&size<=100?size:undefined,pending};
  });
  if(new Set(list.map(l=>l.name)).size!==list.length)throw Error('图层名称重复，请按唯一名称重新导入');
  const extras=Object.keys(native?input:state).filter(k=>k!=='layers');
  if(!native){
    extras.push(...Object.keys(cfg.config??cfg).filter(k=>k!=='visState'));
    if(cfg.config)extras.push(...Object.keys(cfg).filter(k=>k!=='config'));
    if(cfg!==input)extras.push(...Object.keys(input).filter(k=>input[k]!==cfg));
  }
  return {layers:list,notice:'按层预览，来源和字段须重新绑定。保留原文件并核对未转换的过滤、交互和布局。'+(extras.length?'待核对 '+extras.join('、'):'')};
}
