// The archive also acts as a durable outbox. A snapshot watermark is independent
// of the observation timestamp, and is advanced only inside the same transaction.
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';

export const iso=ms=>new Date(ms).toISOString();
export const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const coordinate=(v,limit)=>Number.isFinite(v)&&Math.abs(v)<=limit;
const time=t=>Number.isSafeInteger(t)&&t>0&&t<=8640000000000000;
export function checkFrame({time:stamp,rows}){
  if(!time(stamp)||!Array.isArray(rows)||!rows.length)throw Error('invalid-frame');
  const ids=new Set();
  for(const r of rows){
    if(typeof r?.mmsi!=='string'||!/^[2-7][0-9]{8}$/.test(r.mmsi)||ids.has(r.mmsi)||
       !coordinate(r.lon,180)||!coordinate(r.lat,90)||!time(r.reported)||
       r.metaTime!==null&&!time(r.metaTime)||
       [[r.sog,102.2],[r.cog,359.9],[r.heading,359]].some(([v,limit])=>v!==null&&(!coordinate(v,limit)||v<0)))
      throw Error('invalid-report');
    ids.add(r.mmsi);
  }
}
export function openArchive(path){
  const db=new DatabaseSync(path,{timeout:5000});
  db.exec(`PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS batches (stamp INTEGER PRIMARY KEY, fetched TEXT, hash TEXT, size INTEGER, added INTEGER);
    CREATE TABLE IF NOT EXISTS fixes (mmsi TEXT, reported INTEGER, stamp INTEGER, row TEXT, PRIMARY KEY(mmsi,reported)) WITHOUT ROWID;
    CREATE INDEX IF NOT EXISTS by_batch ON fixes(stamp);
    CREATE TABLE IF NOT EXISTS latest (mmsi TEXT PRIMARY KEY, stamp INTEGER, row TEXT);
    CREATE TABLE IF NOT EXISTS deliveries (target TEXT PRIMARY KEY, stamp INTEGER, receipt TEXT);`);
  return db;
}
function writeRows(db,stamp,rows){
  const save=db.prepare('INSERT OR IGNORE INTO fixes VALUES (?,?,?,?)');
  const prior=db.prepare('SELECT row FROM fixes WHERE mmsi=? AND reported=?');
  const last=db.prepare('INSERT INTO latest VALUES (?,?,?) ON CONFLICT(mmsi) DO UPDATE SET stamp=excluded.stamp,row=excluded.row WHERE excluded.stamp>latest.stamp');
  let added=0;
  for(const row of rows){
    const {mmsi,reported,lon,lat}=row,body=JSON.stringify(row);
    const result=save.run(mmsi,reported,stamp,body);
    if(!result.changes){
      const before=JSON.parse(prior.get(mmsi,reported).row);
      if(before.lon!==lon||before.lat!==lat)throw Error('conflicting-position');
    }
    added+=result.changes;
    last.run(mmsi,stamp,body);
  }
  return added;
}
export function append(db,frame,fetched){
  checkFrame(frame);
  const {time:stamp,rows}=frame,hash=digest([...rows].sort((a,b)=>Number(a.mmsi)-Number(b.mmsi)));
  db.exec('BEGIN IMMEDIATE');
  try{
    const prior=db.prepare('SELECT hash FROM batches WHERE stamp=?').get(stamp);
    if(prior&&prior.hash!==hash)throw Error('conflicting-snapshot');
    const added=prior?0:writeRows(db,stamp,rows);
    if(!prior)db.prepare('INSERT INTO batches VALUES (?,?,?,?,?)').run(stamp,iso(fetched),hash,rows.length,added);
    db.exec('COMMIT');
    return {snapshot:iso(stamp),ships:rows.length,added,duplicate:!!prior,hash};
  }catch(error){db.exec('ROLLBACK');throw error}
}
export function status(db){
  const r=db.prepare('SELECT max(stamp) AS stamp,count(*) AS frames,sum(added) AS fixes FROM batches').get();
  if(!r.frames)return {frames:0};
  const {size,added,fetched}=db.prepare('SELECT * FROM batches WHERE stamp=?').get(r.stamp);
  return {...r,snapshot:iso(r.stamp),ships:size,added,fetched};
}
