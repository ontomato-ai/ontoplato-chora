import {plain} from '../src/multi/model.mjs';
import {updateFrames} from '../src/multi/free-geometry.mjs';
import {sameConfig} from '../src/spatial-assets.mjs';
import {beautify,looks} from './beautify.mjs';
import {focusedPlan,focusLayout} from './business-focus.mjs';

export function styleRecipe(plan,mapId){
 const frame=plan.maps.find(m=>m.id===mapId)?.freeBox;
 return validateStyle({version:'ChoraStyle-v1',theme:plan.freeTheme,width:frame?.w,height:frame?.h});
}
export function validateStyle(value){
 if(value?.version!=='ChoraStyle-v1'||Object.keys(value).length!==4||
   typeof value.theme!=='string'||!Object.hasOwn(looks,value.theme)||
   !Number.isInteger(value.width)||value.width<300||value.width!==1000&&value.width>828||
   !Number.isInteger(value.height)||value.height<404||value.height>1600)
   throw Error('样式文件不支持或尺寸不适合当前布局。请从设计预览重新导出。');
 return value;
}
export function reuseStyle(plan,intent,raw){
 const style=validateStyle(raw);
 return {...focusedPlan(plan,intent,{...style,name:'复用样式'}),origin:'样式模板'};
}

export function restyleCanvas(p,raw){
 const style=validateStyle(raw),next=plain(p),map=next.maps[0];
 if(!map||!next.freeBoard)throw Error('请先进入自由布局。');
 const layer=next.layers.find(l=>l.map===map.id);
 const source=layer?.source??map.source;
 const field=layer?.metricFocus?.field??next.nodes.find(n=>n.source===source&&n.config.measure)?.config.measure;
 updateFrames(next,focusLayout(next,{map:map.id,source,field},style.width,style.height));
 const batch=beautify(next,style.theme,false,true);
 return {...batch,base:JSON.stringify(p),identical:sameConfig(p,batch.next),theme:style.theme,
   layout:'样式模板',origin:'设计模板库',comparison:true,styleOnly:true};
}
