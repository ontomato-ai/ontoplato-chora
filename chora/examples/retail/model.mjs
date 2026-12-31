const field=(name,showName,type='varchar',desc=showName)=>({name,showName,type,desc,enable:true,primaryKey:name==='id',bizzKey:name==='name'});
const integer=(name,label,desc)=>field(name,label,'int',desc);
const decimal=(name,label,desc)=>field(name,label,'double',desc);
const area=field('area_id','商圈编号');
const loc=[decimal('longitude','经度','WGS84 经度，度'),decimal('latitude','纬度','WGS84 纬度，度')];
const rent=integer('rent_month','新增月租（元）','模拟月租，人民币元/月');
const gain=integer('gain_day','新增覆盖需求（单/日）','扣除已有覆盖和重复覆盖的模拟日需求');
const total=integer('total_day','模拟总需求（单/日）');
const budget=integer('budget_month','月租预算（元）');
const polygon=(label)=>field('geometry',label,'text','WGS84 GeoJSON Polygon 或 MultiPolygon，经度在前');
const entity=(name,showName,fields)=>({name:'retail_'+name,showName,desc:showName,classToCard:false,instanceToCard:false,inStarChart:false,
 attrs:[field('id','对象主键','varchar','唯一对象标识'),field('name','名称'),...fields]});
const classDefs=[
 entity('area','商圈',[polygon('商圈边界'),decimal('area_km2','商圈面积（平方公里）'),total,integer('base_radius_m','主情景半径（米）'),budget,integer('max_new','新增网点上限'),field('scenario_note','模拟说明','text')]),
 entity('store','现有网点',[area,...loc]),
 entity('demand','需求网格',[area,...loc,field('zone','网格分区'),integer('demand_day','模拟需求（单/日）'),decimal('nearest_m','距最近现有网点（米）'),integer('covered_base','主情景现状已覆盖','按商圈主情景半径判定，1 已覆盖，0 盲区')]),
 entity('candidate','候选网点',[area,...loc,rent,{...gain,desc:'主情景单独新增该网点时的净新增覆盖需求，单/日'}]),
 entity('plan','选址方案',[area,integer('radius_m','服务半径（米）'),integer('site_count','新增网点数'),field('site_codes','新增网点组合','varchar','候选编号用 + 连接，BASE 为现状'),budget,rent,
 integer('feasible','预算内','1 预算内，0 超预算'),integer('rank_no','预算内方案排名','同一半径下按新增需求降序、月租升序和编号升序。0 表示现状或超预算'),
 total,integer('covered_day','已覆盖需求（单/日）'),gain,integer('overlap_day','候选间重复覆盖的原盲区需求（单/日）'),integer('blind_day','未覆盖需求（单/日）'),
 decimal('demand_pct','需求覆盖率（%）'),decimal('area_pct','面积覆盖率（%）'),decimal('blind_km2','剩余盲区面积（平方公里）'),polygon('剩余盲区')]),
 entity('plan_site','方案网点明细',[field('plan_id','方案编号'),field('candidate_id','候选网点编号')])
];
const relationshipDefs={};
function ref(from,to,desc){
 relationshipDefs['retail_'+from+'_to_'+to]={fromClass:'retail_'+from,toClass:'retail_'+to,desc,fromField:to+'_id',toField:'id'};
}
for(const c of ['store','demand','candidate','plan'])ref(c,'area',c==='plan'?'适用商圈':'所属商圈');
ref('plan_site','plan','对应选址方案');
ref('plan_site','candidate','选用候选网点');
export const delta={classList:classDefs.map(c=>c.name),classDefs,relationshipDefs};

// Optional read-only projection. Keep the original six-table installation intact.
const flow=entity('flow','需求服务流向',[
  field('plan_id','选址方案编号'),field('grid_id','起点网格编号'),field('site_id','终点网点编号'),
  field('site_name','目标网点名称'),decimal('longitude','起点经度'),decimal('latitude','起点纬度'),
  decimal('target_longitude','终点经度'),decimal('target_latitude','终点纬度'),
  integer('demand_day','潜在需求（单/日）','潜在日需求（单/日）'),
  decimal('distance_m','球面距离（米）')
]);
export const flowDelta={classList:[flow.name],classDefs:[flow],relationshipDefs:Object.fromEntries([
  ['plan','plan_id','流向所属方案'],['demand','grid_id','流向起点网格'],['candidate','site_id','流向终点网点']
].map(([target,fromField,desc])=>['retail_flow_to_'+target,{
  fromClass:flow.name,toClass:'retail_'+target,fromField,toField:'id',desc
}]))};
