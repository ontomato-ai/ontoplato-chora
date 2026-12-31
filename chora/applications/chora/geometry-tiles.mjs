import geojsonvt from 'geojson-vt';
import pbf from 'vt-pbf';

function line(raw,a,b,size){
 const [x,y]=a,dx=b[0]-x,dy=b[1]-y;
 const steps=Math.max(1,Math.ceil(Math.max(Math.abs(dx),Math.abs(dy))));
 for(let i=0;i<=steps;i++)mark(raw,Math.floor(x+dx*i/steps),Math.floor(y+dy*i/steps),size);
}
function mark(raw,x,y,size){
 if(x>=0&&y>=0&&x<size&&y<size)raw.set([33,105,180,204],y*(4*size+1)+1+4*x);
}
function fill(raw,rings,size){
 for(let y=0;y<size;y++){
   const scan=y+0.5,hits=[];
   for(const ring of rings){
     for(let i=1;i<ring.length;i++){
       const [a,b]=ring[i-1],[c,d]=ring[i];
       if((b>scan)!==(d>scan))hits.push(a+(scan-b)*(c-a)/(d-b));
     }
   }
   hits.sort((a,b)=>a-b);
   for(let j=1;j<hits.length;j+=2){
     for(let x=Math.ceil(hits[j-1]-0.5);x<hits[j]-0.5;x++)mark(raw,x,y,size);
   }
 }
}
function draw(features,size,extent){
 const raw=new Uint8Array((size*4+1)*size);
 for(const f of features){
   const rings=f.geometry.map(r=>r.map(pt=>pt.map(n=>n*size/extent)));
   if(f.type===3)fill(raw,rings,size);
   for(const ring of rings)for(let i=1;i<ring.length;i++)line(raw,ring[i-1],ring[i],size);
 }
 return raw;
}
function validate(p){
 if(!Array.isArray(p)||!p.length)throw Error('位置或指标不完整。');
 if(Array.isArray(p[0]))return p.forEach(validate);
 if(!Number.isFinite(p[0])||!Number.isFinite(p[1])||Math.abs(p[0])>180||Math.abs(p[1])>85.05112878)
   throw Error('位置或指标超出范围。');
}
export async function geometryTiles(rows,signal,progress,{extent,maxZoom,cells,fileLimit,encode}){
 const features=rows.map(([geometry,value],id)=>{
   if(!/^(Multi)?(LineString|Polygon)$/.test(geometry.type)||!Number.isFinite(value))throw Error('位置或指标类型错误。');
   validate(geometry.coordinates);
   return {type:'Feature',id,properties:{total:value,count:1},geometry};
 });
 signal.throwIfAborted();
 // Keep subpixel features in the index so they can reappear at higher zooms.
 const index=geojsonvt({type:'FeatureCollection',features},{maxZoom,extent,tolerance:0,indexMaxZoom:0,buffer:0});
 const pairs=new Map();
 let bytes=0,front=[[0,0]];
 for(let z=0;z<=maxZoom;z++){
   progress(z,maxZoom);
   const next=[];
   for(let i=0;i<front.length;i++){
     if(i%128===0){await new Promise(resolve=>setTimeout(resolve,0));signal.throwIfAborted()}
     const [x,y]=front[i],tile=index.getTile(z,x,y);
     if(!tile?.features.length)continue;
     const mvt=pbf.fromGeojsonVt({objects:tile},{version:2,extent});
     const png=encode(draw(tile.features,cells,extent));
     bytes+=mvt.length+png.length+20;
     if(bytes>fileLimit-64)throw Error('超过平台单文件 50 MiB 上限，请缩小数据范围。');
     pairs.set(z+'/'+x+'/'+y,{mvt,png});
     if(z<maxZoom)next.push([2*x,2*y],[2*x+1,2*y],[2*x,2*y+1],[2*x+1,2*y+1]);
   }
   front=next;
 }
 if(!pairs.size)throw Error('缺少有效几何。');
 return pairs;
}
