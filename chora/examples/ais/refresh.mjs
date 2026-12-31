import {origin,profiles,frameOf} from './ais.mjs';

const dayMs=24*60*60*1000;
export const refreshMs=60000;
export async function fetchFrame(now,fetcher,signal){
  const since=now-dayMs;
  async function read(resource){
    const response=await fetcher(origin+resource+'?from='+since,{credentials:'omit',referrerPolicy:'no-referrer',signal});
    if(!response.ok)throw Error('Digitraffic 返回 HTTP '+response.status);
    return response.json();
  }
  const [points,ships]=await Promise.all([read('locations'),read('vessels')]);
  return frameOf(points,profiles(ships));
}
