import {layerInput} from '../../geo-agent/personal-map.mjs';
import {pyramid,reader} from './business-pyramid.mjs';

export async function sessionTiles(plan,data,config,signal){
 const tiles=new Map();
 for(const [i,choice] of config.entries()){
   const mode=choice.view?.component?.match(/^Chora(VectorTile|RasterTile)Layer$/)?.[1];
   if(!mode)continue;
   const layer=plan.layers.find(l=>l.source===plan.sources[i].id);
   if(!layer||!['Point','Line','Polygon'].includes(layer.type))continue;
   const {id}=layer;
   const {points,measure}=layerInput(plan,data,id);
   const pairs=await pyramid(points,!measure,signal,()=>{});
   if(!pairs.size)throw Error('瓦片未生成');
   tiles.set(id,{mode,reader:reader(pairs,1),field:layer.measure,type:layer.type,source:layer.source});
 }
 return state=>({
   controls:()=>null,execute:()=>false,
   get(layer){
     const tile=tiles.get(layer.id);
     if(state.filters.size||!tile||layer.measure!==tile.field||layer.type!==tile.type||layer.source!==tile.source||layer.where)return;
     return tile;
   },
   dispose(){}
 });
}
