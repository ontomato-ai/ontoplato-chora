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

// Separate the browser's same-origin URL registration from both module
// evaluation and the workbench's component mount. The URL lives with the page.
await yieldToPaint();
maplibre.setWorkerUrl(URL.createObjectURL(new Blob([workerScript],{type:'text/javascript'})));
await yieldToPaint();

export * from '../../node_modules/maplibre-gl/dist/maplibre-gl.mjs';
export default maplibre;
