/*! coordtransform 2.1.2
The MIT License (MIT)

Copyright (c) 2015 记忆的残骸

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

*/
import coordtransform from '../vendor/coordtransform/index.cjs';

// Only the raster uses GCJ-02. See ADR-021 for the tile source.
const endpoint='https://webrd01.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=7';
const size=256,maxZoom=18;
export function amapStyle(){
  return {version:8,name:'高德地图',sources:{amap:{type:'raster',tiles:['amapstreet://tiles/{z}/{x}/{y}'],
    tileSize:size,maxzoom:maxZoom,attribution:'<a href="https://www.amap.com/">© 高德地图</a>'}},
    layers:[{id:'amap-streets',type:'raster',source:'amap'}]};
}
export function offset(x,y,z){
  const span=size*2**z;
  const lng=x/span*360-180,lat=Math.atan(Math.sinh(Math.PI*(1-2*y/span)))*180/Math.PI;
  const [lon,phi]=coordtransform.wgs84togcj02(lng,lat);
  if(lng===lon&&phi===lat)return [0,0];
  return [(lon-lng)*span/360,(1-Math.asinh(Math.tan(phi*Math.PI/180))/Math.PI)*span/2-y];
}
async function fetchTile(z,x,y,signal){
  const response=await fetch(endpoint+'&x='+x+'&y='+y+'&z='+z,{
    signal,credentials:'omit',referrerPolicy:'no-referrer',redirect:'error'});
  if(!response.ok)throw Error('高德瓦片加载失败 HTTP '+response.status);
  return response.blob();
}

// Sample the offset on a 16 px mesh. Read neighbouring tiles where the mesh crosses a seam.
function patches(z,x,y){
  const step=16,groups=new Map();
  for(let j=0;j<size;j+=step)for(let i=0;i<size;i+=step){
    const [dx,dy]=offset(x*size+i+step/2,y*size+j+step/2,z);
    const sx=i+Math.round(dx),sy=j+Math.round(dy);
    for(let a=Math.floor(sx/size);a<=Math.floor((sx+step-1)/size);a++){
      for(let b=Math.floor(sy/size);b<=Math.floor((sy+step-1)/size);b++){
        const key=a+','+b;
        if(!groups.has(key))groups.set(key,{x:x+a,y:y+b,parts:[]});
        groups.get(key).parts.push([sx-a*size,sy-b*size,step,step,i,j,step,step]);
      }
    }
  }
  return [...groups.values()];
}
async function load({url},controller){
  const match=/^amapstreet:\/\/tiles\/(\d+)\/(\d+)\/(\d+)$/.exec(url);
  if(!match)throw Error('无效的高德瓦片地址');
  const [z,x,y]=match.slice(1).map(Number);
  if(z>maxZoom||Math.max(x,y)>=2**z)throw Error('高德瓦片坐标越界');
  const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(12000)]);
  const groups=patches(z,x,y);
  if(groups.length===1&&groups[0].x===x&&groups[0].y===y&&groups[0].parts.every(p=>p[0]===p[4]&&p[1]===p[5])){
    return {data:await (await fetchTile(z,x,y,signal)).arrayBuffer()};
  }
  const canvas=new OffscreenCanvas(size,size),ctx=canvas.getContext('2d');
  await Promise.all(groups.map(async group=>{
    const image=await createImageBitmap(await fetchTile(z,group.x,group.y,signal));
    try{
      signal.throwIfAborted();
      for(const [sx,sy,w,h,dx,dy,dw,dh] of group.parts)ctx.drawImage(image,sx,sy,w,h,dx,dy,dw,dh);
    }finally{image.close()}
  }));
  return {data:await (await canvas.convertToBlob()).arrayBuffer()};
}
const registered=new WeakSet();
export function registerAmap(lib){
  if(registered.has(lib))return;
  lib.addProtocol('amapstreet',load);
  registered.add(lib);
}
