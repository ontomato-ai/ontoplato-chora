import {credit} from '../ais.mjs';

// A deployment ID keeps the new physical names independent of unrelated or retired assets.
export const deployment='e3d882ed2d';
export const vessel='ais_vessel_'+deployment,position='ais_position_'+deployment,track='ais_track_'+deployment;
export const attribution=[credit.source,credit.url,credit.license,credit.licenseUrl,credit.changes].join(' ');
function definition(name,showName,notes,fields){
  const attrs=fields.map(([key,label,type='varchar'])=>({name:key,showName:label,desc:label,
    type,enable:true,bizzKey:false,primaryKey:key==='id'}));
  return {name,showName,desc:[showName,notes,attribution].join('\n'),attrs};
}
const identification=[['id','MMSI 船台编号'],['name','船名'],['category','船型']];
const metrics=[['lon','经度（°）','double'],['lat','纬度（°）','double'],['sog','对地航速（节，102.2 为下限）','double'],
  ['cog','对地航向（°）','double'],['heading','艏向（°）','double'],['status','自报航行状态'],['reported','报告时间 UTC']];
const reference=['mmsi','关联船台 MMSI'];
export const model={classDefs:[
  definition(vessel,'芬兰 AIS 船舶档案','按常规 MMSI 区分，静态信息独立计时，可能缺失。',[
    ...identification,['imo','IMO 编号','int'],['call_sign','呼号'],['ship_type','船型码','int'],['meta_time','资料时间 UTC']]),
  definition(track,'芬兰 AIS 历史位置逐次观测','一行对应一个船台的一次位置报告。编号由 MMSI 与报告毫秒组成。行数不代表船数。',[
    ['id','观测编号'],reference,...metrics,['snapshot','首次收录快照 UTC']]),
  definition(position,'芬兰 AIS 实时船位与单船航迹回放','最新完整快照，每个 MMSI 一行，含最近采样。方向为真北顺时针，航迹不插值。',[
    ...identification,...metrics,['destination','自报目的地'],['search','船名或 MMSI 搜索'],['snapshot','数据快照 UTC'],
    ['samples','单船轨迹采样序列','text']])
],relationshipDefs:{
  ['ais_observed_'+deployment]:{fromClass:track,fromField:'mmsi',toClass:vessel,toField:'id',desc:'历史位置属于船舶'},
  ['ais_locates_'+deployment]:{fromClass:position,fromField:'id',toClass:vessel,toField:'id',desc:'最新船位属于船舶'}
}};
