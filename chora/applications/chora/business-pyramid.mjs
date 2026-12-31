import {geometryTiles} from './geometry-tiles.mjs';
import pbf from 'vt-pbf';
import {zlibSync} from 'fflate';

// Same XYZ / half-open Web Mercator bins and color ramp as tile-service.mjs.
const cells=16,extent=4096,maxZoom=18;
// Geometry rasters use XYZ tile resolution; point aggregation retains its 16 cells.
const geometryPixels=256;
const fileLimit=50*1024*1024;
const checksumTable=Uint32Array.from({length:256},(_,n)=>{
  for(let i=0;i<8;i++)n=n&1?0xedb88320^(n>>>1):n>>>1;
  return n;
});
function word(value){
  const block=new Uint8Array(4);
  new DataView(block.buffer).setUint32(0,value);
  return block;
}
function chunk(type,bytes){
  const data=new Uint8Array([...new TextEncoder().encode(type),...bytes]);
  let crc=0xffffffff;
  for(const n of data)crc=checksumTable[(crc^n)&255]^(crc>>>8);
  return [...word(bytes.length),...data,...word(crc^0xffffffff)];
}
function raster(groups,domain){
  const raw=new Uint8Array((cells*4+1)*cells);
  for(const {row,col,total,count} of groups){
    const level=domain.density?Math.log1p(count)/Math.log1p(domain.count):
      (total/count-domain.min)/(domain.max-domain.min||1);
    raw.set([Math.min(255,Math.max(0,Math.round(250*level))),110,180,155],row*(cells*4+1)+1+col*4);
  }
  return encode(raw);
}
function encode(raw,size=cells){
  return new Uint8Array([137,80,78,71,13,10,26,10,
    ...chunk('IHDR',[...word(size),...word(size),8,6,0,0,0]),
    ...chunk('IDAT',zlibSync(raw,size===cells?{}:{level:1})),...chunk('IEND',[])]);
}
function vector(groups){
  const features=groups.map(({x,y,count,total},i)=>({id:i+1,type:1,tags:{count,total},
    geometry:[[Math.min(extent-1,Math.floor(x/count*extent)),Math.min(extent-1,Math.floor(y/count*extent))]]}));
  return pbf.fromGeojsonVt({objects:{features}},{version:2,extent});
}
function project([lon,lat,value]){
  const x=(lon+180)/360,y=(1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)/2;
  if(![lon,lat,value].every(Number.isFinite)||Math.abs(lat)>85.05112878||x<0||x>=1||y<0||y>=1)
    throw Error('位置或指标不符合瓦片范围，请检查来源。');
  return {x,y,value};
}
function add(level,{x,y,value},size){
  const tx=Math.floor(x*size),ty=Math.floor(y*size),key=tx+'/'+ty;
  const u=x*size-tx,v=y*size-ty,col=Math.floor(u*cells),row=Math.floor(v*cells);
  if(!level.has(key))level.set(key,new Map());
  const bins=level.get(key),id=row*cells+col;
  if(!bins.has(id))bins.set(id,{row,col,count:0,total:0,x:0,y:0});
  const bin=bins.get(id);
  bin.count++;bin.total+=value;bin.x+=u;bin.y+=v;
  if(!Number.isFinite(bin.total))throw Error('瓦片指标汇总超出数值范围。');
}
const pause=()=>new Promise(resolve=>setTimeout(resolve,0));
export async function pyramid(rows,density,signal,progress){
  if(!rows.length)throw Error('当前图层没有可用位置。');
  if(rows[0][0]?.type)return geometryTiles(rows,signal,progress,{extent,maxZoom,cells:geometryPixels,fileLimit,encode:raw=>encode(raw,geometryPixels)});
  const points=rows.map(project),domain={density,count:points.length,min:Infinity,max:-Infinity};
  for(const {value} of points){domain.min=Math.min(value,domain.min);domain.max=Math.max(value,domain.max)}
  const pairs=new Map();
  let bytes=0;
  for(let z=0;z<=maxZoom;z++){
    progress(z,maxZoom);
    signal.throwIfAborted();
    const level=new Map();
    for(let i=0;i<points.length;i++){
      if(i%4096===0){await pause();signal.throwIfAborted()}
      add(level,points[i],2**z);
    }
    for(const [key,bins] of level){
      if(pairs.size%128===0){await pause();signal.throwIfAborted()}
      const groups=Array.from(bins.values()),mvt=vector(groups),png=raster(groups,domain);
      bytes+=mvt.length+png.length+20;
      if(bytes>fileLimit-64)throw Error('超过平台单文件 50 MiB 上限，请缩小数据范围。');
      pairs.set(z+'/'+key,{mvt,png});
    }
  }
  return pairs;
}
const empty={mvt:vector([]),png:raster([],{})};
export function reader(pairs,revision){
  return {revision,async read(url,signal){
    signal?.throwIfAborted();
    const m=/^\/chora-tiles\/private\/(\d+)\/(\d+)\/(\d+)\.(mvt|png)$/.exec(new URL(url).pathname);
    if(!m||+m[1]>maxZoom||+m[2]>=2**m[1]||+m[3]>=2**m[1])throw Error('瓦片地址无效。');
    const bytes=(pairs.get(m.slice(1,4).join('/'))??empty)[m[4]];
    return new Response(bytes,{headers:{'Content-Type':m[4]==='png'?'image/png':'application/vnd.mapbox-vector-tile'}});
  }};
}
export function pack(pairs){
  const chunks=[];
  for(const [key,{mvt,png}] of pairs)chunks.push(...key.split('/').map(word),word(mvt.length),word(png.length),mvt,png);
  return new Blob(chunks).arrayBuffer();
}
export function unpack(buffer){
  const pairs=new Map(),view=new DataView(buffer);
  let i=0;
  function next(){i+=4;return view.getUint32(i-4)}
  function read(size){const a=new Uint8Array(buffer,i,size);i+=size;return a}
  while(i<buffer.byteLength){
    const key=[next(),next(),next()].join('/'),mvt=next(),png=next();
    pairs.set(key,{mvt:read(mvt),png:read(png)});
  }
  if(!pairs.has('0/0/0'))throw Error('瓦片包缺少根级数据。');
  return pairs;
}

// A coarse overview only reduces marks if two positions share a cell.
export function overviewSize(rows){
  const level=new Map();
  for(const row of rows)add(level,project(row),1);
  return Array.from(level.values()).reduce((n,bins)=>n+bins.size,0);
}
