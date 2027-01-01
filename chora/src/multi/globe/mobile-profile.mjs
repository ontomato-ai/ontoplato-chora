import {ships,shipType} from './ship-types.mjs';
import {mobileProfile} from './mobility.mjs';
const norm=s=>s.normalize('NFKC').replace(/[ _-]/g,'').toLowerCase();

export function fleetFields(source,rows){
 if(!source?.display?.labels||!rows?.length)return;
 const entries=Object.entries(source.display.labels);
 const matches=re=>entries.filter(([k,v])=>re.test(norm(k))||re.test(norm(v))).map(([k])=>k);
 const codes=matches(/^(?:ais)?(?:shiptype|vesseltype|船型|船舶类型)(?:code|码|编码)?$/)
   .filter(k=>rows.some(r=>Number.isInteger(r[k]))&&rows.every(r=>r[k]==null||Number.isInteger(r[k])&&r[k]>=0&&r[k]<=99));
 const vessel=matches(/^(?:mmsi|海上移动通信业务标识|船名|船舶名称|船型码|ais船型码)$/).length||
   codes.length&&/船舶|船队|船位|ais|vessel|ship/i.test(source.name);
 const mobile=mobileProfile(source.display.labels,rows);
 if(!vessel)return mobile;
 if(mobile)return;
 const names=matches(/^(?:船名(?:或mmsi)?|船舶名称|shipname|vesselname)$/);
 const typeField=codes.length===1?codes[0]:undefined;
 const model=typeField?'auto':'generic';
 const kinds=[...new Set(rows.map(row=>shipType({row},{model,typeField})))];
 return {model,typeField,kinds,name:names.length===1?names[0]:undefined};
}

// Only for rendering older layers. The saved contract keeps its numeric typeField.
const byName=new Map(Object.entries(ships).map(([key,[label]])=>[label,key]));
export function renderProfile(source,rows){
 const result=fleetFields(source,rows);
 if(result?.model!=='generic')return result;
 const keys=Object.entries(source.display.labels).filter(pair=>pair.some(
   text=>/^(shiptype|vesseltype|船型|船舶类型)$/.test(norm(text)))).map(([k])=>k);
 return keys.length===1?{...result,labelField:keys[0]}:result;
}
export function modelKind(item,profile){
 return profile?.labelField?byName.get(item.row[profile.labelField])??'generic':shipType(item,profile);
}
