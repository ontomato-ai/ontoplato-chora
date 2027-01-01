// Camera presets and illustrative assets. Identity comes from field semantics, never a class id.
export const mobileModels={
 aircraft:{label:'飞机',altitude:true,zoom:10.2,rate:5,scale:105,identity:/^(?:航班呼号|航班号|飞机编号|航空器标识|flightid|flightnumber|icao24)$/},
 car:{label:'车辆',zoom:17,rate:20,scale:9,identity:/^(?:车辆编号|车辆标识|车牌号|车辆ID|vehicleid|vehicle|taxiid|carid)$/i},
 truck:{label:'货车',zoom:16.6,rate:20,scale:6,identity:/^(?:货车编号|卡车编号|truckid)$/}
};
export function mobileProfile(labels,rows){
 const norm=s=>s.normalize('NFKC').replace(/[ _-]/g,'').toLowerCase();
 const found=[];
 const aviation=Object.keys(labels).some(k=>[k,labels[k]].some(v=>/^(?:altitude|气压高度|飞行高度)/.test(norm(v))));
 for(const [model,{identity}] of Object.entries(mobileModels)){
   const keys=Object.keys(labels).filter(k=>[k,labels[k]].some(v=>(identity.test(norm(v))||model==='aircraft'&&aviation&&norm(v)==='callsign'))&&
     rows.length&&rows.every(r=>typeof r[k]==='string'?!!r[k].trim():Number.isSafeInteger(r[k])));
   if(keys.length)found.push({model,name:keys[0],kinds:[model]});
 }
 return found.length===1?found[0]:undefined;
}
