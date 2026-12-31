const side=192,texture='chora-ripples',foam='chora-swell',buildings='chora-quays';
const facade='chora-glass',cap='chora-roofs',shadow='chora-shadows';
const textures=[];
function waves(phase){
  const data=new Uint8Array(side*side*4),turn=2*Math.PI/side;
  for(let j=0;j<side;j++)for(let i=0;i<side;i++){
    const x=i*turn,y=j*turn;
    const swell=Math.sin(x*4+y*3+phase)+0.4*Math.cos(9*x-6*y+phase);
    const u=Math.cos(4*x+22*y+phase+swell)+0.45*Math.sin(9*x+39*y-phase);
    const v=Math.sin(11*x-32*y+2*phase+swell)+0.38*Math.cos(29*x+11*y-phase);
    const slope=0.64*u+0.35*v;
    const glint=Math.max(0,1-0.72*(u-0.96)**2-0.8*(v-0.72)**2)**10;
    const k=4*(j*side+i);
    data[k]=62+165*glint;data[k+1]=151+94*glint;data[k+2]=191+61*glint;
    data[k+3]=Math.round(14+8*slope+6*swell+94*glint);
  }
  return {width:side,height:side,data};
}
function windows(){
  const width=64,height=64,data=new Uint8Array(width*height*4);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const glass=x%8>=2&&x%8<=6&&y%12>=3&&y%12<=8;
    const light=(Math.floor(x/8)*3+Math.floor(y/12)*7)%11===1;
    const tint=glass?(light?[210,180,123]:[76,107,124]):y%12===0?[136,148,152]:[203,206,199];
    data.set([...tint,255],(y*width+x)*4);
  }
  return {width,height,data};
}
function skyline(map){
  const base={source:'planet','source-layer':'building',minzoom:13};
  const height=['coalesce',['get','render_height'],0];
  map.addImage(facade,windows());
  map.addLayer({...base,id:shadow,type:'fill',paint:{'fill-color':'#05111d','fill-opacity':0.36,
    'fill-translate':['interpolate',['linear'],['zoom'],13,[ 'literal',[1,1]],17,['literal',[9,13]]]}});
  map.addLayer({...base,id:buildings,type:'fill-extrusion',paint:{'fill-extrusion-height':height,
    'fill-extrusion-base':['coalesce',['get','render_min_height'],0],
    'fill-extrusion-pattern':facade,'fill-extrusion-opacity':0.94,'fill-extrusion-vertical-gradient':true}});
  map.addLayer({...base,id:cap,type:'fill-extrusion',paint:{
    'fill-extrusion-base':height,'fill-extrusion-height':['+',height,0.38],
    'fill-extrusion-color':['interpolate',['linear'],height,0,'#73695c',8,'#a39c8b',16,'#788a93',30,'#afbbc2']}});
}
export function harbor(map,motion){
  let timer,frame=0;
  function pattern(){
    const index=frame++%48;
    return textures[index]??=waves(index*Math.PI/24);
  }
  function remove(){
    clearInterval(timer);
    for(const id of [cap,buildings,shadow,foam])if(map.getLayer(id))map.removeLayer(id);
    for(const id of [texture,facade])if(map.hasImage(id))map.removeImage(id);
  }
  function add(){
    if(map.getLayer(foam))return;
    map.addImage(texture,pattern());
    map.addLayer({id:foam,type:'fill',source:'planet','source-layer':'water',minzoom:12,
      paint:{'fill-pattern':texture,'fill-opacity':['interpolate',['linear'],['zoom'],12,0.4,16,0.86]}});
    skyline(map);
    timer=setInterval(()=>{
      if(!motion?.matches&&!document.hidden&&map.getZoom()>=12&&map.getContainer().offsetWidth)
        map.updateImage(texture,pattern());
    },100);
  }
  return {add,remove};
}
