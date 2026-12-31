import {emptyPlan} from '../model.mjs';
import {checkedRows} from '../data.mjs';
import {frame} from './series.mjs';
export function replayMap(){
  const plan=emptyPlan('地球回放');
  plan.maps[0]={...plan.maps[0],center:[119,9],zoom:1.5,background:'dark'};
  plan.controls=[];
  plan.sources=['quake','air','sea'].map((id,i)=>({id,kind:'snapshot',name:['地震','民航','航运'][i],key:'id',x:'lon',y:'lat',
    display:{labels:{id:'编号',lon:'经度',lat:'纬度',name:'名称'}}}));
  plan.layers=plan.sources.map(({id,name},i)=>({id:'layer'+i,name,type:'Point',map:'map',source:id,action:'pick',size:6,color:['#ffb665','#44edff','#84f9b9'][i]}));
  return plan;
}
export function syncRows(state,events,routes,t,layers){
  for(const s of state.p.sources){
    const rows=s.id==='quake'?events.filter(e=>e.t<=t).map(e=>({...e,name:e.place})):
      routes.filter(r=>r.kind===s.id).map(r=>({id:r.id,name:r.name,...frame(r,t)}));
    state.rows[s.id]=checkedRows(layers[s.id]?rows:[],s);
  }
}
export function flatStyle(){
  return {version:8,sources:{},layers:[{id:'land',type:'background',paint:{'background-color':'#091929'}}]};
}
export function decorate(map,routes){
  const image=new Image();
  image.onload=()=>{
    if(!map.getStyle())return;
    const canvas=document.createElement('canvas');canvas.width=4096;canvas.height=4096;
    const c=canvas.getContext('2d');
    for(let i=0;i<4096;i++){
      const y=(.5-Math.atan(Math.sinh(Math.PI*(1-2*i/4096)))/Math.PI)*image.height;
      c.drawImage(image,0,y,image.width,1,0,i,4096,1);
    }
    for(let i=0;i<4;i++){
      const tile=document.createElement('canvas');tile.width=1024;tile.height=4096;
      tile.getContext('2d').drawImage(canvas,-i*1024,0);
      const x=-180+i*90,y=85.05112878,id='earth'+i;
      map.addSource(id,{type:'image',url:tile.toDataURL('image/jpeg',.89),coordinates:[[x,y],[x+90,y],[x+90,-y],[x,-y]]});
      map.addLayer({id,type:'raster',source:id,paint:{'raster-opacity':.84}},'paths');
    }
  };
  image.src='earth.jpg';
  map.addSource('paths',{type:'geojson',data:{type:'FeatureCollection',features:routes.map(r=>({
    type:'Feature',properties:{kind:r.kind},geometry:{type:'LineString',coordinates:r.points.map(p=>[p.x,p.y])}
  }))}});
  map.addLayer({id:'paths',type:'line',source:'paths',paint:{'line-color':['match',['get','kind'],'sea','#89f7bb','#48dffb'],'line-width':1.4}});
  map.addSource('net',{type:'geojson',data:{type:'FeatureCollection',features:Array.from({length:24},(_,i)=>[
    [[i*15-180,-85],[i*15-180,85]],...i<11?[[[-180,i*15-75],[180,i*15-75]]]:[]
  ]).flat().map(coordinates=>({type:'Feature',geometry:{type:'LineString',coordinates},properties:{}}))}});
  map.addLayer({id:'net',type:'line',source:'net',paint:{'line-color':'#99dfff','line-opacity':.19}});
}
