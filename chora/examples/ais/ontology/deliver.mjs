import {isDeepStrictEqual} from 'node:util';
import {iso,digest} from '../archive.mjs';
import {vessel,position,track,model} from './model.mjs';
import {definition,execute} from './action.mjs';
import {snapshot,history} from './rows.mjs';

const fields=classname=>model.classDefs.find(c=>c.name===classname).attrs.map(f=>f.name);
const verified=(ok,code)=>{if(!ok)throw Error(code)};
export async function page(api,classname,filters=[],pagenum=1,pagecount=1000){
  const raw=await api('/api/data-query/data/getWholeClassDataByPage',{method:'POST',body:{classname,filters,pagenum,pagecount}});
  const r=Array.isArray(raw.data)?raw:raw.data;
  verified(r.cur_page===pagenum&&r.total_count>=0&&Array.isArray(r.data)&&
    fields(classname).every(f=>r.readable_fields.includes(f)),'invalid-page');
  return r;
}
async function readAll(api,classname,filters=[]){
  const r=await page(api,classname,filters);
  const rows=[...r.data];
  for(let i=2;i<=r.total_page;i++){
    const next=await page(api,classname,filters,i);
    verified(next.total_count===r.total_count,'page-changed');
    rows.push(...next.data);
  }
  verified(rows.length===r.total_count&&new Set(rows.map(r=>r.id)).size===rows.length,'invalid-count');
  return rows;
}
export function differences(type,expected,observed,changes=false){
  const keys=fields(type);
  const byId=new Map(observed.map(r=>[r.id,r]));
  const missing=[];
  for(const row of expected){
    const existing=byId.get(row.id);
    byId.delete(row.id);
    const bad=existing&&keys.find(k=>!isDeepStrictEqual(existing[k]??null,row[k]));
    if(bad&&!changes)throw Error('conflict-'+bad);
    if(!existing||bad)missing.push(row);
  }
  verified(!byId.size,'unexpected-rows');
  return missing;
}
export async function verifyAction(get,id){
  const a=await get('action/queryById',{id});
  const expected=definition();
  verified(a.status==='PUBLISHED'&&a.name===expected.name&&a.function.files.length===1&&
    a.function.files[0].content===expected.function.files[0].content&&
    isDeepStrictEqual([...a.frozenWriteClasses].sort(),[vessel,position,track].sort()),'action-changed');
}
function delivered(db,target,stamp,rows){
  db.prepare('INSERT INTO deliveries VALUES (?,?,?) ON CONFLICT(target) DO UPDATE SET stamp=excluded.stamp,receipt=excluded.receipt')
    .run(target,stamp,JSON.stringify({count:rows.length,hash:digest(rows)}));
}
const watermark=(db,name)=>db.prepare('SELECT stamp FROM deliveries WHERE target=?').get(name)?.stamp??0;
async function latest(db,api,write,s){
  const current=await readAll(api,position);
  verified(current.every(r=>Date.parse(r.snapshot)<=s.stamp),'newer-remote');
  const meta=await readAll(api,vessel);
  const delta=differences(vessel,s[vessel],meta,true);
  if(delta.length){
    await write('vessels',delta);
    verified(!differences(vessel,s[vessel],await readAll(api,vessel)).length,'profiles-incomplete');
  }
  if(!current.length||current.some(r=>r.snapshot!==iso(s.stamp))||current.length!==s[position].length)
    await write('positions',s[position]);
  verified(!differences(position,s[position],await readAll(api,position)).length,'positions-incomplete');
  delivered(db,position,s.stamp,s[position]);
}
async function sendHistory(db,api,write,until,limit){
  const jobs=db.prepare('SELECT stamp,added FROM batches WHERE stamp>? AND stamp<=? ORDER BY stamp LIMIT ?')
    .all(watermark(db,track),until,limit);
  let total=0;
  for(const {stamp,added} of jobs){
    const batch=history(db,stamp-1,stamp,0,added);
    verified(batch.length===added,'archive-changed');
    if(added){
      const lookup=()=>readAll(api,track,[{field:'snapshot',operator:'eq',value:iso(stamp)}]);
      const delta=differences(track,batch,await lookup());
      if(delta.length){
        await write('history',delta);
        verified(!differences(track,batch,await lookup()).length,'history-incomplete');
      }
      total+=delta.length;
    }
    delivered(db,track,stamp,batch);
  }
  return total;
}
export async function deliver(db,{api,get,id,log},limit=8){
  const s=snapshot(db);
  const write=async(type,rows)=>{
    log({stage:type,rows:rows.length});
    await execute(get,id,type,rows);
  };
  if(watermark(db,position)<s.stamp)await latest(db,api,write,s);
  const added=await sendHistory(db,api,write,s.stamp,limit);
  const synced=watermark(db,track);
  return {snapshot:iso(s.stamp),ships:s[position].length,vessels:s[vessel].length,added,historyThrough:iso(synced),pending:synced<s.stamp};
}
