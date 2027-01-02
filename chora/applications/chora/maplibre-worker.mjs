import {unpackAsset} from './unpack-asset.mjs';
import * as maplibre from '../../node_modules/maplibre-gl/dist/maplibre-gl.mjs';
import workerScript from 'chora-maplibre-worker-source';

const paintWaitLimit=75;

function yieldToPaint(){
  return new Promise(resolve=>{
    if(document.hidden){setTimeout(resolve,0);return;}
    const finish=()=>{
      clearTimeout(fallback);
      cancelAnimationFrame(frame);
      setTimeout(resolve,0);
    };
    const frame=requestAnimationFrame(finish);
    const fallback=setTimeout(finish,paintWaitLimit);
  });
}

// Let the preview paint before registering the worker. The workspace can
// mount as soon as its worker URL is registered.
if(!document.querySelector('.chora-history-shot [aria-expanded="true"]'))await yieldToPaint();
maplibre.setWorkerUrl(URL.createObjectURL(new Blob([unpackAsset(workerScript)],{type:'text/javascript'})));

export * from '../../node_modules/maplibre-gl/dist/maplibre-gl.mjs';
export default maplibre;
