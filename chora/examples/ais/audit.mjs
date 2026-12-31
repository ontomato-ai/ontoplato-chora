import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {checkPlan} from '../../src/multi/model.mjs';

const dir=resolve(process.argv[2]),read=async name=>JSON.parse(await readFile(join(dir,name),'utf8'));
const {frames}=await read('frames.json'),source=await read('provenance.json');
const ships=await read('positions.geojson'),lines=await read('tracks.geojson');
const native=await read('chora-snapshot.json');
const plan=checkPlan(await read('chora-map.json'));
for(const {file,sha256} of source.evidence){
  const response=await readFile(join(dir,'source',file));
  assert.equal(createHash('sha256').update(response).digest('hex'),sha256);
}
const reports=new Map(),times=new Set();
for(const {time,rows,stats} of frames){
  assert.ok(!times.has(time));times.add(time);
  assert.equal(rows.length+stats.nonShip+stats.invalid+stats.duplicates,stats.raw);
  assert.equal(new Set(rows.map(r=>r.mmsi)).size,rows.length);
  assert.equal(rows.filter(r=>r.metaTime!==null).length,stats.matched);
  for(const r of rows){
    assert.match(r.mmsi,/^[2-7]\d{8}$/);
    assert.ok(Number.isFinite(r.lon)&&Math.abs(r.lon)<=180&&Number.isFinite(r.lat)&&Math.abs(r.lat)<=90);
    if(!reports.has(r.mmsi))reports.set(r.mmsi,new Map());
    const observations=reports.get(r.mmsi);
    const coordinate=[r.lon,r.lat];
    if(observations.has(r.reported))assert.deepEqual(observations.get(r.reported),coordinate);
    observations.set(r.reported,coordinate);
  }
}
const last=frames.at(-1),p=plan.sources[0];
assert.equal(ships.features.length,last.rows.length);
assert.equal(native[p.id].rows.length,last.rows.length);
for(const [i,row] of last.rows.entries()){
  const f=ships.features[i],s=native[p.id].rows[i];
  assert.equal(row.mmsi,s[p.key]);assert.equal(f.id,row.mmsi);
  assert.deepEqual(f.geometry.coordinates,[row.lon,row.lat]);assert.deepEqual([s[p.x],s[p.y]],[row.lon,row.lat]);
  assert.equal(Date.parse(f.properties.reportedUTC),row.reported);
}
for(const f of lines.features){
  const sequence=[...reports.get(f.id)].sort(([a],[b])=>a-b);
  assert.deepEqual(sequence.map(([,c])=>c),f.geometry.coordinates);
  assert.deepEqual(sequence.map(([t])=>t),f.properties.reportedUTC.map(v=>Date.parse(v)));
  assert.ok(new Set(sequence.map(([,c])=>c.join(','))).size>=2);
}
const all=[...reports.values()];
const totals={ships:reports.size,observations:all.reduce((sum,v)=>sum+v.size,0),
  multipleReports:all.filter(m=>m.size>=2).length,
  withDisplacement:all.filter(m=>new Set([...m.values()].map(c=>c.join(','))).size>=2).length};
assert.deepEqual(totals,source.summary);
assert.equal(new Set(lines.features.map(f=>f.id)).size,totals.withDisplacement);
const groups=Object.groupBy(last.rows,r=>r.category);
const result={rawFiles:source.evidence.length,frameCount:frames.length,firstUTC:new Date(frames[0].time).toISOString(),
  lastUTC:new Date(last.time).toISOString(),elapsedSeconds:(last.time-frames[0].time)/1000,...totals,
  latest:{stations:last.stats.raw,vessels:last.rows.length,matched:last.stats.matched,unmatched:last.rows.length-last.stats.matched,
    within30min:last.rows.filter(r=>r.reported<=last.time&&r.reported>=last.time-30*60000).length,
    byCategory:Object.fromEntries(Object.entries(groups).map(([name,rows])=>[name,rows.length]))}};
await writeFile(join(dir,'counts.json'),JSON.stringify(result,null,2));
console.log(result);
