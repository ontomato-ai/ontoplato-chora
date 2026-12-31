export const stations = [
  ['中关村',116.316,39.983,84],['五道口',116.337,39.992,63],
  ['苏州街',116.305,39.977,48],['海淀黄庄',116.318,39.975,72],
  ['知春里',116.329,39.976,55],['人民大学',116.321,39.966,39],
  ['北京大学东门',116.315,39.993,67],['知春路',116.341,39.976,58]
].map(([name,lon,lat,value])=>({name,lon,lat,value,position:[lon,lat]}));
export const flows = stations.slice(1).map(s=>({source:stations[0].position,target:s.position,name:'中关村 → '+s.name,value:s.value}));
export const initial = {longitude:116.323,latitude:39.981,zoom:13.1,pitch:32,bearing:-12};
export const defaults = {layers:[
  {'@@type':'ArcLayer',id:'flows',visible:true,getSourceColor:[18,140,142],getTargetColor:[255,154,70],getWidth:4},
  {'@@type':'ScatterplotLayer',id:'stations',visible:true,getFillColor:[255,164,71],radiusScale:1}
]};
export function validated(spec) {
  if(!spec || Object.keys(spec).join()!=='layers' || !Array.isArray(spec.layers) || spec.layers.length!==2) throw Error('需要包含 flows 和 stations 的 layers 数组。');
  for (const [i,layer] of spec.layers.entries()) {
    const template=defaults.layers[i];
    if(!layer || Object.keys(layer).sort().join()!==Object.keys(template).sort().join() || layer.id!==template.id || layer['@@type']!==template['@@type']) throw Error('图层类型、顺序或字段不符合样例契约。');
    for(const [key,value] of Object.entries(layer)) {
      if(key.includes('Color') && !(Array.isArray(value)&&value.length===3&&value.every(x=>Number.isInteger(x)&&x>=0&&x<=255))) throw Error(key+' 需要 0–255 的 RGB 三元组。');
    }
    if(typeof layer.visible!=='boolean') throw Error('visible 需要布尔值。');
    const size=i===0?layer.getWidth:layer.radiusScale;
    if(!Number.isFinite(size)||size<=0||size>12) throw Error('宽度和半径倍率需要大于 0 且不超过 12。');
  }
  return spec;
}
