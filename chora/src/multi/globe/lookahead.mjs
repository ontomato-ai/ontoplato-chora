import {atlasFor,warmAtlas} from '../../region-atlas.mjs';
import {satellite,imageryURL} from './satellite.mjs';

// Project camera velocity in wrapped Web Mercator, accounting for zoom and bearing.
const wrap=x=>x-Math.floor(x+0.5);
const project=({lng,lat})=>[(lng+180)/360,(1-Math.asinh(Math.tan(Math.max(-85,Math.min(85,lat))*Math.PI/180))/Math.PI)/2];
export function ahead(previous,current,max=16){
  const dt=current.time-previous.time;
  if(dt<80||dt>1200)return;
  const [x,y]=project(current),[px,py]=project(previous);
  const dx=wrap(x-px),dy=y-py,dz=current.zoom-previous.zoom;
  const turn=wrap((current.bearing-previous.bearing)/360)*2*Math.PI;
  const speed=Math.hypot(dx,dy)*2**current.zoom*512/dt;
  if(speed<0.015&&Math.abs(dz)<0.025&&Math.abs(turn)<0.02)return;
  const lead=Math.min(800,400/Math.max(speed,0.01));
  const z=Math.min(max,Math.max(0,Math.round(current.zoom+1+Math.max(-2,Math.min(2,dz*lead/dt)))));
  const size=2**z,angle=current.bearing*Math.PI/180+turn*lead/dt;
  const edge=Math.abs(turn)>0.02?0.65/size:0;
  const tx=x+dx*lead/dt+Math.sin(angle)*edge,ty=y+dy*lead/dt-Math.cos(angle)*edge;
  if(!Number.isFinite(tx+ty+size)||ty<0||ty>=1)return;
  return [z,Math.floor((tx-Math.floor(tx))*size),Math.floor(ty*size)];
}
export function lookahead(map){
  let prior,controller,last=0,running=0;
  const seen=new Set();
  let attempts=0;
  function move(){
    const time=performance.now();
    if(!controller||time-last<320||document.hidden||navigator.connection?.saveData)return;
    last=time;
    const {lng,lat}=map.getCenter(),sample={lng,lat,time,zoom:map.getZoom(),bearing:map.getBearing()};
    const local=atlasFor(map);
    const tile=prior&&ahead(prior,sample,local?8:16);
    prior=sample;
    if(running>=2||!tile||tile[0]<3||attempts>=36||seen.has(tile.join('/')))return;
    const [z,x,y]=tile;
    const signal=controller.signal;
    seen.add(tile.join('/'));attempts++;
    running++;
    const job=local?warmAtlas(local,tile,signal):
      satellite({url:imageryURL+z+'/'+y+'/'+x},{signal});
    job.catch(()=>{if(!signal.aborted)seen.delete(tile.join('/'))}).finally(()=>running--);
  }
  function stop(){
    if(!controller)return;
    controller.abort();controller=null;attempts=0;seen.clear();prior=null;
    map.off('move',move);
  }
  return {start(){if(!controller){controller=new AbortController();map.on('move',move)}},stop};
}
