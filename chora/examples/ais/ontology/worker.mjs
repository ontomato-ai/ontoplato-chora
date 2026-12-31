// The deployment supplies an authenticated HTTPS adapter. No credentials enter the archive.
import {setTimeout as wait} from 'node:timers/promises';
import {openArchive,status} from '../archive.mjs';
import {verifyAction,deliver} from './deliver.mjs';

const watchMs=5000,backfillPauseMs=1000,heartbeatMs=300000,oneShotPasses=10;
export async function runWriter(path,request,{watch=false,signal}={}){
  const db=openArchive(path);
  try{
    await verifyAction(request.get,request.id);
    let passes=0;
    do{
      signal?.throwIfAborted();
      const started=Date.now(),result=await deliver(db,request);
      request.log(result);
      if(!watch){
        if(!result.pending||++passes>=oneShotPasses)return result;
        continue;
      }
      // Poll only local state between snapshots. External writes are serial and acknowledged.
      do{
        await wait(result.pending?backfillPauseMs:watchMs,undefined,{signal});
      }while(!result.pending&&status(db).snapshot===result.snapshot&&Date.now()-started<heartbeatMs);
    }while(true);
  }finally{db.close()}
}
