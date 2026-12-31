import {planet} from '../../src/base.mjs';

// Only the fixed public TileJSON URL is warmed. No map position, custom
// provider, application credentials or user-supplied URL enters this request.
let warming;
export function warmPublicBase(maps){
 if(!maps.some(m=>!m.provider||m.provider==='planet')||navigator.connection?.saveData)return;
 if(!warming)warming=fetch(planet,{credentials:'omit',referrerPolicy:'no-referrer',
   signal:AbortSignal.timeout(5000),priority:'low'})
   .then(async r=>{if(!r.ok)throw Error('底图目录暂不可用');await r.arrayBuffer();return true})
   .catch(()=>false).finally(()=>{warming=undefined});
 return warming;
}
