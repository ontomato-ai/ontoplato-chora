// Cross-source identity is explicit. A shared spelling of an attribute is not a join.
const identities=new Map([
 ['beijing_air_high',{type:'beijing_air_station',key:'station_id',label:'监测站'}],
 ['beijing_air_low',{type:'beijing_air_station',key:'station_id',label:'监测站'}]
]);

export function identityOf(source){
 return identities.get(source.type)??{type:source.type,key:source.key,label:'对象'};
}
