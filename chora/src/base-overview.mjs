const protocol='choraoverview',source='chora-earth';
const registered=new WeakSet();
const ids=['sea','land','lake','city'].map(name=>source+'-'+name);

// The only accepted addresses are canonical XYZ keys in the installed public
// atlas. MapLibre can transfer the decoded buffer without retaining any data.
export function overviewReader(atlas){
 return async({url},{signal})=>{
   signal.throwIfAborted();
   const key=/^choraoverview:\/\/world\/(\d+\/\d+\/\d+)$/.exec(url)?.[1];
   if(!key||!Object.hasOwn(atlas.tiles,key))throw Error('概览瓦片不在本地目录内');
   const bytes=Uint8Array.from(atob(atlas.tiles[key]),c=>c.charCodeAt(0));
   const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'),{signal});
   const data=await new Response(stream).arrayBuffer();
   signal.throwIfAborted();
   return {data};
 };
}

export function registerOverview(lib){
 if(typeof CHORA_OVERVIEW==='undefined'||typeof DecompressionStream==='undefined')return;
 if(!registered.has(lib)){
   lib.addProtocol(protocol,overviewReader(CHORA_OVERVIEW));
   registered.add(lib);
 }
 return CHORA_OVERVIEW.maxzoom;
}

export function mountOverview(map,maxzoom){
 const host=map.getContainer().closest('.mx-canvas')??map.getContainer();
 const anchor='park';
 const fill=(id,layer,color)=>({id,type:'fill',source,'source-layer':layer,paint:{'fill-color':color}});
 const layers=[
   {id:ids[0],type:'background',paint:{'background-color':map.getPaintProperty('water','fill-color')}},
   fill(ids[1],'land',map.getPaintProperty('land','background-color')),
   fill(ids[2],'lakes',map.getPaintProperty('water','fill-color')),
   {id:ids[3],type:'symbol',source,'source-layer':'populated_places_simple',
     layout:{visibility:map.getLayoutProperty('place-labels','visibility')??'visible','text-field':['get','name'],'text-size':12,'text-font':['sans-serif'],'text-padding':6,
       'symbol-sort-key':['get','rank']},
     paint:{'text-color':'#344954','text-halo-color':'#fff','text-halo-width':1.4}}
 ];
 const remove=()=>{
   for(const id of ids)if(map.getLayer(id))map.removeLayer(id);
   if(map.getSource(source))map.removeSource(source);
   delete host.dataset.base;
 };
 try{
   map.addSource(source,{type:'vector',tiles:[protocol+'://world/{z}/{x}/{y}'],maxzoom,
     attribution:'Natural Earth'});
   for(const layer of layers)map.addLayer(layer,anchor);
 }catch(error){remove();throw error}
 let detail=false;
 function show(online){
   if(detail===online)return;
   detail=online;
   for(const id of ids)map.setLayoutProperty(id,'visibility',online||id===ids[3]&&map.getLayoutProperty('place-labels','visibility')==='none'?'none':'visible');
   if(online)host.dataset.base='detail';
   else delete host.dataset.base;
 }
 return {remove,show,source,painted:()=>{if(!detail)host.dataset.base='overview'}};
}
