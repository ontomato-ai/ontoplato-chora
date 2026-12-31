import {iso,status} from '../archive.mjs';
import {model,position,track,vessel} from './model.mjs';

// Bound the interactive payload, never the historical fact table.
export const previewPoints=30;
function dynamic(r){
  return {lon:r.lon,lat:r.lat,sog:r.sog,cog:r.cog,heading:r.heading,status:r.status,reported:iso(r.reported)};
}
function identity(r){return {id:r.mmsi,name:r.name,category:r.category}}
function metadata(r){
  return {...identity(r),imo:r.imo,call_sign:r.callSign,ship_type:r.shipType,meta_time:r.metaTime?iso(r.metaTime):null};
}
function observation({row,stamp}){
  const r=JSON.parse(row);
  return {id:r.mmsi+'-'+r.reported,mmsi:r.mmsi,...dynamic(r),snapshot:iso(stamp)};
}
function recent(q,r){
  const samples=q.all(r.mmsi,r.reported,previewPoints).map(({row})=>{
    const {reported,lon,lat,cog,sog}=JSON.parse(row);
    return [reported,lon,lat,cog,sog];
  }).reverse();
  if(samples.at(-1)?.[0]!==r.reported)throw Error('missing-current-observation');
  return JSON.stringify(samples);
}
export function current(db,stamp){
  const q=db.prepare('SELECT row FROM fixes WHERE mmsi=? AND reported<=? ORDER BY reported DESC LIMIT ?');
  const records=db.prepare('SELECT row FROM latest WHERE stamp=? ORDER BY mmsi').all(stamp);
  return records.map(({row})=>{
    const r=JSON.parse(row);
    return {...identity(r),...dynamic(r),destination:r.destination,search:[r.name,r.mmsi].filter(Boolean).join(' '),
      snapshot:iso(stamp),samples:recent(q,r)};
  });
}
export function snapshot(db){
  db.exec('BEGIN');
  try{
    const {stamp,ships}=status(db);
    const rows=current(db,stamp);
    if(rows.length!==ships)throw Error('incomplete-snapshot');
    const vessels=db.prepare('SELECT row FROM latest ORDER BY mmsi').all().map(r=>metadata(JSON.parse(r.row)));
    return {stamp,[vessel]:vessels,[position]:rows};
  }finally{db.exec('COMMIT')}
}
export function history(db,since,until,offset,limit){
  return db.prepare('SELECT row,stamp FROM fixes WHERE stamp>? AND stamp<=? ORDER BY stamp,mmsi,reported LIMIT ? OFFSET ?')
    .all(since,until,limit,offset).map(observation);
}
export function assertRows(type,rows){
  const {attrs}=model.classDefs.find(c=>c.name===type);
  const ids=new Set();
  for(const row of rows){
    if(!row.id||ids.has(row.id)||Object.keys(row).length!==attrs.length)throw Error('invalid-key-or-shape');
    ids.add(row.id);
    for(const f of attrs){
      const value=row[f.name];
      if(value===null)continue;
      if(!(f.type==='double'?Number.isFinite(value):f.type==='int'?Number.isInteger(value):typeof value==='string'))
        throw Error('field-mismatch-'+f.name);
    }
    if(type===track&&row.id!==row.mmsi+'-'+Date.parse(row.reported))throw Error('observation-key');
  }
  return rows;
}
