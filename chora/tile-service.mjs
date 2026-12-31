import {crc32,deflateSync} from 'node:zlib';
import {createReadStream} from 'node:fs';
import {createInterface} from 'node:readline';
import {link,unlink,open} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';

// A diagnostic RGBA tile derived from exactly the same R*Tree cells as the MVT.
function raster(rows,domain){
  const word=n=>{const b=Buffer.alloc(4);b.writeUInt32BE(n);return b};
  function chunk(name,body){
    const part=Buffer.concat([Buffer.from(name),body]);
    return Buffer.concat([word(body.length),part,word(crc32(part))]);
  }
  const raw=Buffer.alloc((cells*4+1)*cells);
  for(const {col,row,total,count} of rows){
    const offset=row*(cells*4+1)+1+col*4;
    const mean=total/count,level=domain?.density?Math.log1p(count)/Math.log1p(domain.count):
      domain?(mean-domain.min)/(domain.max-domain.min||1):mean/10;
    raw.set([Math.min(255,Math.max(0,Math.round(250*level))),110,180,155],offset);
  }
  const header=Buffer.concat([word(cells),word(cells),Buffer.from([8,6,0,0,0])]);
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]);
}
import {DatabaseSync} from 'node:sqlite';
import pbf from 'vt-pbf';

// One index per dataset. Store only the projected coordinates and the requested measure.
const extent=4096,cells=16,limit=85.05112878;
export function world(lon,lat){
  return [(lon+180)/360,(1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)/2];
}
function writer(db){
  db.exec('CREATE TABLE points(id INTEGER PRIMARY KEY,x REAL,y REAL,value REAL); CREATE VIRTUAL TABLE boxes USING rtree(id,l,r,t,b); BEGIN');
  const put=db.prepare('INSERT INTO points VALUES(?,?,?,?)'),box=db.prepare('INSERT INTO boxes VALUES(?,?,?,?,?)');
  let id=0;
  return ({lon,lat,value})=>{
      if(![lon,lat,value].every(Number.isFinite)||lon< -180||lon>=180||Math.abs(lat)>limit)throw Error('无效的坐标或指标');
      const [x,y]=world(lon,lat);
      put.run(++id,x,y,value);box.run(id,x,x,y,y);
  };
}
export function spatialIndex(rows){
  const db=new DatabaseSync(':memory:');
  try{
    const put=writer(db);
    for(const row of rows)put(row);
    db.exec('COMMIT');
    return reader(db);
  }catch(error){db.close();throw error}
}
export async function buildIndex(file,target,measure){
  const tmp=target+'.'+randomUUID()+'.tmp';
  const handle=await open(tmp,'wx',0o600);
  await handle.close();
  try{
    const db=new DatabaseSync(tmp);
    try{
      const put=writer(db),input=createReadStream(file,{encoding:'utf8'});
      const lines=createInterface({input,crlfDelay:Infinity});
      let count=0,n=0;
      try{
        for await(const line of lines){
          n++;
          if(!line.trim())continue;
          let item;
          try{item=JSON.parse(line)}catch{throw Error('第 '+n+' 行不是有效 JSON')}
          if(item?.type!=='Feature'||item.geometry?.type!=='Point'||!Array.isArray(item.geometry.coordinates))
            throw Error('第 '+n+' 行需要 GeoJSON Point Feature');
          const [lon,lat]=item.geometry.coordinates;
          const value=measure?item.properties?.[measure]:1;
          try{put({lon,lat,value})}catch{throw Error('第 '+n+' 行坐标、度量或空间索引写入无效')}
          count++;
        }
      }finally{lines.close();input.destroy()}
      if(!count)throw Error('空数据集不能生成索引');
      db.exec('CREATE TABLE metadata AS SELECT min(value) AS min,max(value) AS max,count(*) AS count,'+
        (measure?'0':'1')+' AS density FROM points; COMMIT');
    }finally{db.close()}
    await link(tmp,target);
  }finally{await unlink(tmp)}
}
export function openIndex(path){
  const db=new DatabaseSync(path,{readOnly:true});
  try{return reader(db,db.prepare('SELECT * FROM metadata').get())}
  catch(error){db.close();throw error}
}
function reader(db,domain){
  const where=' FROM boxes b JOIN points p ON p.id=b.id WHERE b.r >= $w AND b.l < $e AND b.b >= $n AND b.t < $s AND x >= $w AND x < $e AND y >= $n AND y < $s';
  const summary=db.prepare('SELECT count(*) AS count,coalesce(sum(value),0) AS total'+where);
  const groups=db.prepare('SELECT CAST((x-$w)*$scale AS INTEGER) AS col,CAST((y-$n)*$scale AS INTEGER) AS row,avg(x) AS cx,avg(y) AS cy,count(*) AS count,sum(value) AS total'+where+' GROUP BY col,row');
  return {
    domain,
    close:()=>db.close(),
    bounds(coords){
      if(coords.length!==4||!coords.every(Number.isFinite))throw RangeError('bbox');
      const [west,south,east,north]=coords;
      if(west>=east||south>=north||west< -180||east>180||south< -limit||north>limit)throw RangeError('bbox');
      const [w,n]=world(west,north),[e,s]=world(east,south);
      return summary.get({w,n,e,s});
    },
    tile(z,x,y,format='mvt'){
      const size=2**z;
      if(![z,x,y].every(Number.isInteger)||z<0||z>20||x<0||y<0||x>=size||y>=size)throw RangeError('xyz');
      const rows=groups.all({w:x/size,n:y/size,e:(x+1)/size,s:(y+1)/size,scale:size*cells});
      if(format==='png')return raster(rows,domain);
      const features=rows.map(({cx,cy,count,total},i)=>({id:i+1,type:1,tags:{count,total},
        geometry:[[Math.floor((cx*size-x)*extent),Math.floor((cy*size-y)*extent)]]}));
      return pbf.fromGeojsonVt({objects:{features}},{version:2,extent});
    }
  };
}
export function* samplePoints(){
  for(let i=0;i<100000;i++){
    yield {lon:116.28+(i%400)*0.0002,lat:39.95+Math.floor(i/400)*0.00024,value:1+i%10};
  }
}
export function tileRequest(url,res,index,service='sample'){
  const prefix='/chora-tiles/'+service+'/';
  if(!url.pathname.startsWith(prefix)){res.writeHead(404);res.end();return}
  const tile=/^(\d+)\/(\d+)\/(\d+)\.(mvt|png)$/.exec(url.pathname.slice(prefix.length));
  res.setHeader('Cache-Control','private, no-store');
  try{
    if(tile){
      const bytes=index.tile(...tile.slice(1,4).map(Number),tile[4]);
      res.setHeader('Content-Type',tile[4]==='png'?'image/png':'application/vnd.mapbox-vector-tile');res.end(bytes);return;
    }
    if(url.pathname===prefix+'summary'){
      const bbox=(url.searchParams.get('bbox')??'').split(',').map(v=>v.trim()?Number(v):NaN);
      const data=index.bounds(bbox);
      res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return;
    }
    res.writeHead(404);res.end();
  }catch(e){res.writeHead(e instanceof RangeError?400:500);res.end('空间查询失败')}
}
