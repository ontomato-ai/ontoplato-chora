import {execFileSync} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
import assert from 'node:assert/strict';
import {snapshotInbox} from '../../../chora/tools/data-feed/snapshot.mjs';
assert.equal(process.env.DOCKER_CONTEXT,'colima-chora-m15');
const run=(...args)=>execFileSync('docker',args,{encoding:'utf8',timeout:30000}).trim();
const id=run('run','--pull=never','--rm','-d','--network','none','-e','POSTGRES_HOST_AUTH_METHOD=trust','pgvector/pgvector:pg18');
assert(/^[a-f0-9]{64}$/.test(id));
try{
 for(let i=0;i<30;i++){
   if(run('exec',id,'sh','-c','pg_isready -h 127.0.0.1 -U postgres || true').includes('accepting connections'))break;
   await delay(500);
 }
 const sql=query=>run('exec',id,'psql','-U','postgres','-XAtq','-v','ON_ERROR_STOP=1','-c',query);
 const {install,rollback}=snapshotInbox({target:'gauges',inbox:'gauge_input',stamp:'utc',key:'station',columns:['station','reading','utc'],limit:80});
 sql('CREATE TABLE gauges(station text PRIMARY KEY,reading integer CHECK(reading>0),utc text)');
 sql(install);
 const insert=(utc,reading)=>"INSERT INTO gauge_input VALUES ('"+utc+"','"+JSON.stringify([{station:'A',reading,utc}])+"')";
 sql(insert('2025-01-01T00:00:00.000Z',1));
 assert.throws(()=>sql(insert('2025-01-02T00:00:00.000Z',-1)),/check constraint/);
 assert.equal(sql('SELECT reading FROM gauges'),'1');
 sql(insert('2025-01-03T00:00:00.000Z',2));
 assert.throws(()=>sql(insert('2025-01-02T00:00:00.000Z',3)),/ERROR/);
 sql(rollback);
 assert.equal(sql('SELECT reading FROM gauges'),'2');
 console.log('commit, invalid batch rollback, stale batch refusal, uninstall verified');
}finally{run('rm','-f',id)}
