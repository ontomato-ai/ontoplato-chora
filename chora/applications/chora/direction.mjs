import bearing from '@turf/bearing';
import distance from '@turf/distance';

const compass=['北','东北','东','东南','南','西南','西','西北'];
const coordinate=([x,y])=>Number.isFinite(x)&&Number.isFinite(y)&&Math.abs(x)<=180&&Math.abs(y)<=90;
const missing=reason=>({available:false,reason});
const fieldSource='retail_demand.zone';
const invalidZone='分区字段缺失、重复或无法读取，请核对数据，或改用中心点。';

export function sector(angle,parts){
 if(![4,8].includes(parts)||!Number.isFinite(angle))throw Error('方位角或分区规则无效');
 const step=360/parts;
 return compass[Math.floor(((angle%360+360+step/2)%360)/step)*(8/parts)];
}
export function validRule(rule){
 return rule&&Array.isArray(rule.center)&&rule.center.length===2&&coordinate(rule.center)&&
   Math.abs(rule.center[1])<90&&[4,8].includes(rule.parts)&&Number.isFinite(rule.radius)&&rule.radius>=0;
}
function position(points,rule){
 if(!points.length||points.some(p=>!coordinate(p)||p[0]!==points[0][0]||p[1]!==points[0][1]))return null;
 const point=points[0],center=rule.center;
 if(distance(center,point,{units:'meters'})<=rule.radius)return '中心';
 if(point[1]===-center[1]&&Math.abs(point[0]-center[0])===180)return null;
 return sector(bearing(center,point),rule.parts);
}

export function partition(grids,rule,zones){
 if(rule&&!validRule(rule))return missing('请输入有效的 WGS84 中心点、非负半径和分区规则。');
 if(!grids.size)return missing('当前选区没有命中网格。');
 const buckets=new Map();
 for(const [id,points] of grids){
   const label=rule?position(points,rule):zones?.get(id);
   if(!label)return missing(rule?'网格起点坐标缺失、冲突或方位不可确定。':invalidZone);
   if(!buckets.has(label))buckets.set(label,[]);
   buckets.get(label).push(id);
 }
 const order=['中心',...compass];
 const groups=[...buckets].map(([label,ids])=>({label,ids:ids.sort(),count:ids.length}));
 if(rule)groups.sort((a,b)=>order.indexOf(a.label)-order.indexOf(b.label));
 const basis=rule?{method:'bearing',source:'retail_flow.longitude/latitude',...rule,
   convention:'WGS84 起点，球面距离不超过半径为中心，其余按初始方位角自正北顺时针等分，边界归顺时针下一扇区。'}:
   {method:'field',source:fieldSource,join:'retail_flow.grid_id = retail_demand.id'};
 return {available:true,...basis,groups};
}

export function fieldBinding(schema){
 const demand=schema?.classes?.find(c=>c.className==='retail_demand');
 const keys=demand?.attrs?.filter(a=>a.primaryKey===true);
 const edges=schema?.relationships?.filter(r=>r.fromclass==='retail_flow'&&r.toclass==='retail_demand'&&r.fromField==='grid_id');
 return keys?.length===1&&keys[0].name==='id'&&demand.attrs.some(a=>a.name==='zone')&&
   edges?.length===1&&edges[0].toField==='id';
}
export async function readZones(api,ids,stale){
 const post=(path,body)=>api('/api/data-query/'+path,{method:'POST',body});
 const schema=await post('ontology/query/schema',{classNames:['retail_flow','retail_demand']});
 if(!fieldBinding(schema.data??schema))return missing('当前账号无可用的网格分区字段或关联，请指定中心点。');
 const zones=new Map(),ordered=[...ids].sort();
 let total,received=0;
 for(let page=1;!stale();page++){
   const raw=await post('data/getWholeClassDataByPage',{classname:'retail_demand',pagenum:page,pagecount:500,
     filters:[{field:'id',operator:'gte',value:ordered[0]},{field:'id',operator:'lte',value:ordered.at(-1)}]});
   const r=Array.isArray(raw.data)?raw:raw.data;
   if(!r?.readable_fields?.includes('zone')||!r.readable_fields.includes('id'))return missing(invalidZone);
   total??=r.total_count;
   if(r.cur_page!==page||!Number.isSafeInteger(total)||total!==r.total_count||!Array.isArray(r.data)||!r.data.length)
     return missing('网格分页不完整，请刷新后重试。');
   for(const {id,zone} of r.data){
     if(!ids.has(id))continue;
     if(zones.has(id)||typeof zone!=='string'||!zone.trim()||zone.length>64||/[\u0000-\u001f]/u.test(zone))return missing(invalidZone);
     zones.set(id,zone.trim());
   }
   received+=r.data.length;
   if(received>=total||page>=r.total_page)return received===total&&zones.size===ids.size?{zones}:missing(invalidZone);
 }
 return missing('选区已变化。');
}
