import {setTimeout as wait} from 'node:timers/promises';
import {openFeed} from './store.mjs';

// Single writer. Skip missed ticks instead of overlapping writes or inventing history.
export async function runFeed({read,path,intervalMs,historyMs,limit=Infinity,signal,log}){
  if(!Number.isSafeInteger(intervalMs)||intervalMs<1000||intervalMs>historyMs)throw Error('invalid-period');
  const store=openFeed(path,historyMs);
  let due=performance.now(),failures=0;
  try{
    for(let tick=0;tick<limit&&!signal.aborted;tick++){
      try{
        const frame=await read(AbortSignal.any([signal,AbortSignal.timeout(intervalMs-100)]));
        signal.throwIfAborted();
        const result=store.commit(frame,Date.now());
        log({...result,tick,recoveredAfter:failures});
        failures=0;
      }catch(error){
        if(signal.aborted)break;
        log({tick,state:'failed',kind:error.name,failures:++failures});
      }
      if(tick+1>=limit)break;
      do{due+=intervalMs}while(due<performance.now());
      await wait(due-performance.now(),null,{signal});
    }
  }catch(error){if(!signal.aborted)throw error}
  finally{store.close()}
}
