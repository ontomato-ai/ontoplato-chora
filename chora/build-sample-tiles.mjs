import {samplePoints,spatialIndex,world} from './tile-service.mjs';
import {MVTLoader} from '@loaders.gl/mvt';
import {mkdirSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';

// Matches VectorTileLayer and TileLayer in src/multi/render.mjs.
const maxZoom=18;
function extent(points,z){
  let left=Infinity,right=-1,top=Infinity,bottom=-1;
  for(const {lon,lat} of points){
    const [x,y]=world(lon,lat).map(v=>Math.floor(v*2**z));
    left=Math.min(left,x);right=Math.max(right,x);
    top=Math.min(top,y);bottom=Math.max(bottom,y);
  }
  return [left,right,top,bottom];
}

function writePair(root,index,path,z,x,y){
  const bytes=index.tile(z,x,y,'mvt');
  const features=MVTLoader.parseSync(bytes,{mvt:{coordinates:'local',shape:'geojson'}});
  const png=index.tile(z,x,y,'png');
  assert.equal(png.toString('hex',0,8),'89504e470d0a1a0a');
  writeFileSync(new URL(path+'.png',root),png);
  writeFileSync(new URL(path+'.mvt',root),bytes);
  return features;
}

function writeLevel(root,index,z,[left,right,top,bottom]){
  let count=0,total=0;
  for(let x=left;x<=right;x++){
    mkdirSync(new URL(z+'/'+x+'/',root),{recursive:true});
    for(let y=top;y<=bottom;y++){
      for(const {properties} of writePair(root,index,z+'/'+x+'/'+y,z,x,y)){
        count+=properties.count;
        total+=properties.total;
      }
    }
  }
  return [count,total];
}

export function buildSampleTiles(root){
  const sample=[...samplePoints()],ranges=[];
  const sum=sample.reduce((s,p)=>s+p.value,0);
  mkdirSync(root,{recursive:true});
  const index=spatialIndex(sample);
  try{
    // The built-in Beijing sample has no points in the north-west world tile.
    assert.equal(writePair(root,index,'empty',1,0,0).length,0);
    for(let z=0;z<=maxZoom;z++){
      ranges.push(extent(sample,z));
      assert.deepEqual(writeLevel(root,index,z,ranges[z]),[sample.length,sum]);
    }
    return ranges;
  }finally{index.close()}
}
