export const planet='https://tiles.openfreemap.org/planet';
export const worldView=[[-179,-65],[179,79]];
export function globalStyle(light=false){
  const colors=light?['#e8e6df','#cadbc7','#a5ccd2','#d8d5cc','#f9faf4','#807968']:['#152d36','#1e4344','#214e61','#253e46','#3c5459','#607577'];
  const [bg,park,water,building,road,major]=colors;
  const fill=(id,sourceLayer,color)=>({id,type:'fill',source:'planet','source-layer':sourceLayer,paint:{'fill-color':color}});
  return withLabels({version:8,name:'OpenFreeMap',sources:{planet:{type:'vector',url:planet}},layers:[
    {id:'land',type:'background',paint:{'background-color':bg}},fill('park','park',park),fill('water','water',water),fill('building','building',building),
    {id:'roads',type:'line',source:'planet','source-layer':'transportation',paint:{'line-color':['match',['get','class'],['primary','motorway','trunk'],major,road],'line-width':['interpolate',['linear'],['zoom'],10,0.7,15,3.4]}}
  ]});
}
export const baseStyle=globalStyle;
export function labelPaint(night){
  return {'text-color':night?'#d8e6eb':'#344954','text-halo-color':night?'#152d36':'#fff','text-halo-width':1.5};
}
function withLabels(style){
  const source='planet';
  const dark=style.layers[0].paint['background-color']==='#152d36';
  const symbol=(id,layer,minzoom,layout)=>({
    id,type:'symbol',source,'source-layer':layer,minzoom,
    layout:{'text-field':['coalesce',['get','name:zh'],['get','name'],['get','name:en']],
      'text-font':['sans-serif'],...layout},paint:labelPaint(dark)
  });
  const place=symbol('place-labels','place',1,{
    'text-size':['match',['get','class'],'country',15,'city',14,12],
    'symbol-sort-key':['coalesce',['get','rank'],100],'text-padding':5
  });
  place.filter=['match',['get','class'],['country','state','city','town','village','suburb','neighbourhood'],true,false];
  const road=symbol('road-labels','transportation_name',12,{
    'symbol-placement':'line','text-size':11,'symbol-spacing':300
  });
  const borders={id:'borders',type:'line',source,'source-layer':'boundary',
    filter:['<=',['get','admin_level'],4],
    paint:{'line-color':'#90869c','line-opacity':0.75,'line-width':['case',['==',['get','admin_level'],2],1.3,0.65]}};
  return {...style,layers:[...style.layers,borders,road,place]};
}

function applyVisibility(map,spec){
  if(spec)for(const [id,key] of [['road-labels','roadNames'],['place-labels','places'],['building','buildings']]){
    if(map.getLayer(id)){
      const next=spec[key]===false?'none':'visible';
      if((map.getLayoutProperty(id,'visibility')??'visible')!==next)map.setLayoutProperty(id,'visibility',next);
    }
  }
}
// Capture the actual provider's paints before the first override, including
// expressions (e.g. different road classes). Each canvas owns its snapshot.
export function basePainter(map,spec,paints){
  let initial,previous;
  return (replaced=false)=>{
    applyVisibility(map,spec);
    const theme=spec.background;
    if(replaced)initial=undefined;
    if(initial&&theme===previous)return;
    if(!initial){
      const props=['land','park','water','building','roads'].map((id,i)=>
        [id,i===0?'background-color':i===4?'line-color':'fill-color',i]);
      for(const id of ['place-labels','road-labels'])
        for(const key of Object.keys(labelPaint(false)))props.push([id,key]);
      initial=props.filter(([id])=>map.getLayer(id)).map(([id,key,index])=>
        ({id,key,index,value:map.getPaintProperty(id,key)??null}));
      if(!paints[theme]){previous=theme;return}
    }
    const labels=labelPaint(theme==='dark');
    for(const {id,key,index,value} of initial){
      if(!map.getLayer(id))continue;
      const paint=paints[theme]?(index===undefined?labels[key]:paints[theme][index]):value;
      map.setPaintProperty(id,key+'-transition',{duration:0,delay:0});
      map.setPaintProperty(id,key,paint);
    }
    previous=theme;
  };
}
