// Fintraffic AIS REST v1. Report timestamps are UTC milliseconds, not the AIS "timestamp" second.
export const origin='https://meri.digitraffic.fi/api/ais/v1/';
export const credit={
  source:'Fintraffic / digitraffic.fi',url:'https://www.digitraffic.fi/en/marine-traffic/',
  license:'CC BY 4.0',licenseUrl:'https://creativecommons.org/licenses/by/4.0/',
  changes:'按 MMSI 关联，筛选船台，校验坐标，去重，标记缺测，按船型分组。仅供可视化，未经导航核验。'
};
export const types={
  '货船':'#008760','液货船':'#df4849','客船':'#195de3','拖轮及拖带':'#ba6c05',
  '其他船舶':'#9142c1','船型未知':'#657487'
};
const navigation=['机动航行','锚泊','失控','操纵受限','吃水受限','系泊','搁浅','捕鱼作业','帆航',
  null,null,'船尾拖带','推顶或旁拖','保留','应急信标','未定义'];
const range=(v,min,max)=>Number.isFinite(v)&&v>=min&&v<=max?v:null;
const text=v=>typeof v==='string'?v.replace(/[@\s]+$/g,'').trim()||null:null;
const integer=(v,a,b)=>Number.isInteger(v)?range(v,a,b):null;
const validMmsi=v=>Number.isSafeInteger(v)&&/^[2-7]\d{8}$/.test(String(v));
export const timeText=ms=>new Date(ms).toISOString().replace('T',' ').slice(0,19);
export const speedText=n=>n===null?'—':(n===102.2?'≥':'')+n.toFixed(1);
export function category(code){
  if(!integer(code,1,99)||code<20)return '船型未知';
  if(code>=60&&code<=69)return '客船';
  if(code>=70&&code<=79)return '货船';
  if(code>=80&&code<=89)return '液货船';
  return [31,32,52].includes(code)?'拖轮及拖带':'其他船舶';
}
export function profiles(raw){
  if(!Array.isArray(raw)||!raw.length)throw Error('船舶资料缺失');
  const byId=new Map();
  for(const item of raw){
    if(!validMmsi(item?.mmsi)||!Number.isSafeInteger(item.timestamp)||item.timestamp<=0)continue;
    const prev=byId.get(item.mmsi);
    if(prev&&prev.metaTime>=item.timestamp)continue;
    const shipType=integer(item.shipType,0,99);
    byId.set(item.mmsi,{name:text(item.name),imo:integer(item.imo,1000000,9999999),callSign:text(item.callSign),
      destination:text(item.destination),shipType,category:category(shipType),metaTime:item.timestamp});
  }
  if(!byId.size)throw Error('没有有效的船舶资料');
  return byId;
}
export const unknownProfile={name:null,imo:null,callSign:null,destination:null,shipType:null,category:'船型未知',metaTime:null};
export function pointFromReport(feature){
  const {properties:p,geometry:g}=feature??{};
  if(feature?.type!=='Feature'||g?.type!=='Point'||!Array.isArray(g.coordinates)||!p)return;
  const [lon,lat]=g.coordinates;
  if(range(lon,-180,180)===null||range(lat,-90,90)===null||
    !integer(p.timestampExternal,1,8640000000000000)||feature.mmsi!=null&&p.mmsi!==feature.mmsi)return;
  const navStat=integer(p.navStat,0,15);
  return {mmsi:String(p.mmsi),lon,lat,reported:p.timestampExternal,
    sog:range(p.sog,0,102.2),cog:range(p.cog,0,359.9),heading:integer(p.heading,0,359),
    navStat,status:navigation[navStat]??'未知'};
}
export function frameOf(raw,metadata){
  const time=Date.parse(raw?.dataUpdatedTime);
  if(raw?.type!=='FeatureCollection'||!Array.isArray(raw.features)||!Number.isFinite(time)||
     !/(Z|[+-]\d\d:\d\d)$/.test(raw.dataUpdatedTime))throw Error('船位快照格式或时间无效');
  const seen=new Map(),stats={raw:raw.features.length,invalid:0,nonShip:0,duplicates:0,matched:0};
  for(const f of raw.features){
    const id=f?.properties?.mmsi;
    if(!validMmsi(id)){if(integer(id,100000000,999999999))stats.nonShip++;else stats.invalid++;continue}
    const point=pointFromReport(f);
    if(!point){stats.invalid++;continue}
    const previous=seen.get(id);
    if(previous){
      stats.duplicates++;
      if(previous.reported===point.reported&&(previous.lon!==point.lon||previous.lat!==point.lat))
        throw Error('同船同一时刻出现冲突坐标');
      if(previous.reported>=point.reported)continue;
    }
    seen.set(id,point);
  }
  if(!seen.size)throw Error('未收到有效船位');
  const rows=Array.from(seen,([id,point])=>{
    const profile=metadata.get(id);
    if(profile)stats.matched++;
    return {...point,...profile??unknownProfile};
  });
  return {time,stats,rows};
}
// Track vertices are independent observations. Never connect two polling times as if they were fixes.
export function observations(frames,mmsi){
  const byTime=new Map();
  for(const frame of frames){
    const row=frame.rows.find(r=>r.mmsi===mmsi);
    if(!row)continue;
    const prior=byTime.get(row.reported);
    if(prior&&(prior.lon!==row.lon||prior.lat!==row.lat))throw Error('观测时间与坐标冲突，无法连线');
    byTime.set(row.reported,row);
  }
  return [...byTime.values()].sort((a,b)=>a.reported-b.reported);
}
export function geojson(frame){
  return {type:'FeatureCollection',dataUpdatedTime:new Date(frame.time).toISOString(),attribution:credit,
    features:frame.rows.map(({lon,lat,reported,metaTime,...fields})=>({
      type:'Feature',id:fields.mmsi,geometry:{type:'Point',coordinates:[lon,lat]},
      properties:{...fields,reportedUTC:new Date(reported).toISOString(),metadataUTC:metaTime?new Date(metaTime).toISOString():null}
    }))};
}
