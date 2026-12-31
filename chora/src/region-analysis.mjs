import inside from '@turf/boolean-point-in-polygon';

// Keep embedded geometry comfortably within the existing 200 KB project envelope.
export const boundaryLimit=32000;
function validRing(ring){
  if(!Array.isArray(ring)||ring.length<4)return false;
  if(!ring.every(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)&&Math.abs(p[0])<=180&&Math.abs(p[1])<=90))return false;
  const first=ring[0],last=ring.at(-1);
  return first[0]===last[0]&&first[1]===last[1]&&new Set(ring.map(p=>p.join(','))).size>=3&&
    ring.every((p,i)=>!i||Math.abs(p[0]-ring[i-1][0])<=180);
}
function validPolygon(rings){return Array.isArray(rings)&&rings.length>0&&rings.every(validRing)}
export function readBoundaries(fc){
  if(fc?.type!=='FeatureCollection'||!Array.isArray(fc.features)||!fc.features.length||fc.crs||JSON.stringify(fc).length>boundaryLimit)throw Error('boundary');
  const seen=new Set();
  return {type:'FeatureCollection',features:fc.features.map(f=>{
    const geom=f?.geometry;
    const id=f?.id??f?.properties?.id??f?.properties?.name;
    if(f?.type!=='Feature'||!['string','number'].includes(typeof id)||!String(id).trim()||seen.has(String(id)))throw Error('id');
    if(!(geom?.type==='Polygon'&&validPolygon(geom.coordinates))&&!(geom?.type==='MultiPolygon'&&Array.isArray(geom.coordinates)&&geom.coordinates.length&&geom.coordinates.every(validPolygon)))throw Error('geometry');
    seen.add(String(id));
    return {type:'Feature',id:String(id),properties:{name:String(f.properties?.name??id)},geometry:{type:geom.type,coordinates:geom.coordinates}};
  })};
}
export function regionCounts(rows,boundaries){
  const groups=(boundaries?.features??[]).map(feature=>({feature,devices:new Set(),reports:new Set()}));
  const matches=new Map();
  for(const {device,inspection} of rows){
    if(!device)continue;
    const {id,longitude,latitude}=device;
    if(!matches.has(id)){
      const valid=Number.isFinite(longitude)&&Math.abs(longitude)<=180&&Number.isFinite(latitude)&&Math.abs(latitude)<=90;
      matches.set(id,valid?groups.filter(g=>inside([longitude,latitude],g.feature)):[]);
    }
    for(const g of matches.get(id)){g.devices.add(id);if(inspection?.id)g.reports.add(inspection.id)}
  }
  const areas=groups.map(({feature,devices,reports})=>({region:feature.id,name:feature.properties.name,devices:devices.size,reports:reports.size,geometry:feature.geometry}));
  return {areas,matched:rows.filter(r=>matches.get(r.device?.id)?.length)};
}
