import {validFlow} from './workflow.mjs';
export const nodes=['device','filter','pie','time','map'];
export const fields={alarm_state:'status',name:'name',id:'id'};
export const initialDesign={
  version:1,layout:{left:['pie','time'],right:[]},pieField:'alarm_state',timeField:'created_at',bucket:'minute',
  publish:{pie:true,time:true},match:{field:'alarm_state',value:''},
  inputs:{filter:'device',pie:'filter',time:'filter',map:'filter'},
  positions:{device:[3,40],filter:[36,40],pie:[72,7],time:[72,40],map:[72,74]}
};
export function validDesign(d){
  if(d?.palette!==undefined&&!['Bold','Prism','Safe'].includes(d.palette))return false;
  if(d?.workflow&&!validFlow(d.workflow))return false;
  if(!d||d.version!==1||!Object.hasOwn(fields,d.pieField)||!Object.hasOwn(fields,d.match?.field)||typeof d.match.value!=='string'||d.match.value.length>160||d.timeField!=='created_at'||!['minute','hour','day'].includes(d.bucket))return false;
  if(!['left','right'].every(k=>Array.isArray(d.layout?.[k])))return false;
  const cards=[...d.layout.left,...d.layout.right];
  if(cards.some(k=>!['pie','time'].includes(k))||new Set(cards).size!==cards.length)return false;
  if(!['pie','time'].every(k=>typeof d.publish?.[k]==='boolean'))return false;
  if(!['device',null].includes(d.inputs?.filter)||!['pie','time','map'].every(k=>[null,'filter','device'].includes(d.inputs[k])))return false;
  return nodes.every(k=>Array.isArray(d.positions?.[k])&&d.positions[k].length===2&&d.positions[k].every(n=>Number.isFinite(n)&&n>=0&&n<=80));
}
export function placeCard(d,card,zone,before){
  for(const k of ['left','right'])d.layout[k]=d.layout[k].filter(i=>i!==card);
  if(zone){const i=d.layout[zone].indexOf(before);d.layout[zone].splice(i<0?d.layout[zone].length:i,0,card)}
}
export function graphRows(d,rows,reports,view,category,start,end){
  const input=d.inputs[view];
  if(!input||(input==='filter'&&!d.inputs.filter))return [];
  if(input==='device')return rows;
  const shown=[...d.layout.left,...d.layout.right];
  const timed=view!=='time'&&shown.includes('time')&&d.publish.time&&(start||end);
  const ids=timed?new Set(reports.filter(r=>(!start||r.minute>=start)&&(!end||r.minute<=end)).map(r=>r.device)):null;
  return rows.filter(r=>(!d.match.value||String(r[fields[d.match.field]]??'')===d.match.value)
    &&(view==='pie'||!shown.includes('pie')||!d.publish.pie||category===null||String(r[fields[d.pieField]]??'')===category)
    &&(!ids||ids.has(r.id)));
}
