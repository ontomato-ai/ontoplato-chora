import {timestampMillis} from './beijing-time.mjs';
const typeName=/^[A-Za-z_][\w.:-]{0,127}$/;
const text=value=>typeof value==='string'&&value.trim().length>0;
const validType=value=>typeof value==='string'&&typeName.test(value);

function dateFormatter(timeZone){
  if(!text(timeZone))throw Error('日期时间列须指定时区');
  return new Intl.DateTimeFormat('sv-SE',{timeZone,year:'numeric',month:'2-digit',day:'2-digit',
    hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
}
function timestamp(value,format){
  const millis=timestampMillis(value);
  return Number.isFinite(millis)?format.format(millis):String(value);
}

// Existing string arrays remain valid. No expression, URL or executable action.
export function tableColumns(displayColumns,available){
  const items=displayColumns===undefined?available:JSON.parse(displayColumns);
  if(!Array.isArray(items)||!items.length)throw Error('请至少选择一个展示列');
  const seen=new Set();
  return items.map(item=>{
    const col=typeof item==='string'?{field:item}:item;
    if(!col||!text(col.field)||seen.has(col.field)||available&&!available.includes(col.field))throw Error('展示列绑定无效或重复');
    seen.add(col.field);
    const keys=['field','title','empty','type'];
    if(col.type==='datetime'){
      keys.push('timeZone');
      dateFormatter(col.timeZone);
    }else if(col.type==='object'){
      keys.push('objectType','objectTypeField');
      if(Object.hasOwn(col,'objectType')===Object.hasOwn(col,'objectTypeField')||
        ('objectType' in col?!validType(col.objectType):!text(col.objectTypeField)||available&&!available.includes(col.objectTypeField)))
        throw Error('请为对象列指定有效的本体类型或类型字段');
    }else if(col.type!==undefined&&col.type!=='text')throw Error('不支持的表格列类型');
    if(Object.keys(col).some(k=>!keys.includes(k))||['title','empty'].some(k=>k in col&&!text(col[k])))throw Error('表格列选项无效');
    return col;
  });
}

import {businessValue,displayHeading,distanceLabel,formattedAnalysis} from './business-labels.mjs';
// Legacy maps may carry offset-bearing ISO strings without an explicit format.
// Keep the wall time and the original offset. No browser timezone conversion.
function observedTime(value){
  if(typeof value!=='string')return null;
  const parts=/^(\d{4}-\d\d-\d\d)T([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d)(\.\d+)?)?(Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.exec(value);
  if(!parts||!Number.isFinite(Date.parse(value)))return null;
  const [,date,hour,minute,seconds,fraction,zone]=parts;
  if(new Date(date+'T00:00:00Z').toISOString().slice(0,10)!==date)return null;
  const tail=seconds&&(seconds!=='00'||fraction)?':'+seconds+(fraction??''):'';
  return {date,time:hour+':'+minute+tail,zone:zone==='Z'?'UTC':'UTC'+zone};
}
function sourceTimeColumn(column,records,spec,empty){
  const values=records.map(r=>r[spec.field]).filter(v=>v!=null&&v!=='');
  if(!values.length)return;
  const times=values.map(observedTime);
  if(times.some(v=>!v))return;
  const zone=times.every(v=>v.zone===times[0].zone)?times[0].zone:null;
  if(zone&&!column.headerName.includes(zone))column.headerName+=' ('+zone+')';
  column.formatter=value=>{
    if(value==null||value==='')return empty;
    const t=observedTime(value);
    return t?t.date+' '+t.time+(t.zone===zone?'':' '+t.zone):String(value);
  };
}
export function tableView(config,metadata,records,referenceCell,actions={}){
  const fields=tableColumns(config.displayColumns,metadata.map(c=>c.key));
  const originals=new WeakMap();
  const columns=fields.map((spec,index)=>{
    const meta=metadata.find(c=>c.key===spec.field);
    const column={field:'c'+index,headerName:displayHeading(meta.originalLabel,spec.title,meta.label??spec.field)};
    const empty=spec.empty??'—';
    const format=spec.type==='datetime'?dateFormatter(spec.timeZone):null;
    const ref=spec.type==='object'||(spec.type===undefined&&validType(meta.objectType));
    if(ref){
      column.formatter=value=>value;
      column.component=({id,type})=>{
        if(id==null||id==='')return empty;
        if(!validType(type)||!(typeof id==='string'||Number.isSafeInteger(id))||
          !String(id).trim()||String(id).length>256||/[~\u0000-\u001f]/.test(id))return String(id).trim()||empty;
        return referenceCell({id:String(id),type});
      };
    }else if(format||spec.empty||formattedAnalysis(meta.originalLabel)||distanceLabel(meta.originalLabel)||businessValue(meta.originalLabel,0)!==0)column.formatter=value=>{
      if(value==null||value==='')return empty;
      return format?timestamp(value,format):String(businessValue(meta.originalLabel,value));
    };
    if(!ref&&!spec.type&&/(时间|时刻|日期|(?:^|_)(?:time|timestamp|datetime|at)$)/i.test(column.headerName+' '+spec.field))
      sourceTimeColumn(column,records,spec,empty);
    return column;
  });
  // CARTO matches names case-insensitively and passes just one value to a cell.
  // Keep the exact source row for map events, even with dynamic object types.
  const rows=records.map(record=>{
    const row={};
    fields.forEach((spec,i)=>{
      const id=record[spec.field];
      row['c'+i]=columns[i].component?{id,type:spec.objectTypeField?record[spec.objectTypeField]:
        spec.objectType??metadata.find(c=>c.key===spec.field).objectType}:id;
    });
    originals.set(row,record);
    return row;
  });
  const handlers=Object.fromEntries(Object.entries(actions).map(([key,fn])=>[key,row=>fn(originals.get(row))]));
  return {...handlers,columns,rows,dense:true};
}
