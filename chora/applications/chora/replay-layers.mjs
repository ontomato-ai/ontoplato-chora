import {PathLayer,PolygonLayer,TextLayer,ScatterplotLayer} from '@deck.gl/layers';
import {SimpleMeshLayer} from '@deck.gl/mesh-layers';
import {formation} from '../../src/multi/replay.mjs';
import {hull} from '../../src/multi/globe/hull.mjs';
import {transportMesh} from '../../src/multi/globe/transport-mesh.mjs';

const ship=hull(),plane=transportMesh('aircraft');
const common={parameters:{depthCompare:'always',depthWriteEnabled:false}};
const label=(id,data,size,color,offset)=>new TextLayer({...common,id,data,getPosition:d=>d[1],getText:d=>d[0],
  getSize:size,getColor:color,getPixelOffset:[0,offset],fontFamily:'monospace',fontWeight:'bold',
  background:true,getBackgroundColor:[4,15,26,185],backgroundPadding:[5,3]});

function markings(group,t,color,id){
  const [x,y]=group.center,[a,b]=group.radius;
  const polygon=Array.from({length:96},(_,j)=>{
    const u=j*Math.PI/48;
    return [x+1.25*a*Math.cos(u),y+1.35*b*Math.sin(u)];
  });
  const lines=polygon.filter((_,i)=>!(i%3)).map((p,i)=>[p,polygon[3*i+1]]);
  const pulse=t%3/3;
  return [
    new PolygonLayer({...common,id:id+'zone',data:[polygon],getPolygon:p=>p,getFillColor:[...color,26],stroked:false}),
    new PathLayer({...common,id:id+'dashes',data:lines,getPath:p=>p,getColor:[...color,205],getWidth:1.4,widthUnits:'pixels'}),
    new ScatterplotLayer({...common,id:id+'pulse',data:[group.center],getPosition:p=>p,stroked:true,filled:false,
      getLineColor:[...color,Math.round(215*(1-pulse))],radiusUnits:'pixels',getRadius:7+24*pulse,lineWidthMinPixels:1.5}),
    label(id+'text',[['◇ '+group.label,group.center]],12,color,0)
  ];
}

export function replayLayers(scene,time,flags,zoom,batch){
  const layers=[],grid=[];
  const [cx,cy]=scene.cues[0].view;
  const x0=Math.floor(cx),y0=Math.floor(cy);
  for(let i=-14;i<=14;i++){
    grid.push([[x0+i,y0-12],[x0+i,y0+12]],[[x0-15,y0+i],[x0+15,y0+i]]);
  }
  if(flags.grid)layers.push(new PathLayer({...common,id:'graticule',data:grid,getPath:p=>p,getWidth:1,
    widthUnits:'pixels',getColor:[148,198,222,52]}));
  for(const air of [false,true]){
    const id=air?'air':'sea',color=air?[255,113,81]:[48,235,232];
    if(!flags[id])continue;
    const data=batch&&!air?batch.items:[];
    if(batch&&air)continue;
    for(const g of scene.groups.filter(g=>g.air===air&&g.start<=time)){
      data.push(...formation(g,Math.min(time,scene.freeze)-g.start));
      if(flags.zones)layers.push(...markings(g,time,color,g.label));
    }
    if(flags.trails)for(const [width,alpha] of [[10,26],[5,62],[1.6,235]]){
      layers.push(new PathLayer({...common,id:id+width,data:data.filter(d=>d.path.length>1),getPath:d=>d.path,widthUnits:'pixels',getWidth:width,
        getColor:d=>d.path.map((_,i)=>[...color,Math.round(alpha*(i+1)/d.path.length)]),capRounded:true}));
    }
    if(batch){
      layers.push(new ScatterplotLayer({...common,id:'fixes',data,getPosition:d=>d.position,getRadius:3,radiusUnits:'pixels',getFillColor:color}));
      if(scene.model==='point'||zoom<7)continue;
    }
    const mesh=batch?(scene.model==='ship'?ship:transportMesh(scene.model)):air?plane:ship;
    layers.push(new SimpleMeshLayer({id,data,mesh,getPosition:d=>d.position,
      getOrientation:d=>[0,d.yaw,0],getColor:air?[255,202,175]:[175,255,255],
      sizeScale:(air?.55:.4)*71600/2**zoom*2**((zoom-6.5)*.4),material:{ambient:.85,diffuse:.65,shininess:24}}));
  }
  return layers;
}
