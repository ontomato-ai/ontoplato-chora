import test from 'node:test';
import assert from 'node:assert/strict';
import {styleTriggers} from './multi/style-triggers.mjs';

test('飞线颜色改变时单独刷新起点，动画相位不会引起重算',()=>{
 const arc={type:'Arc',color:'#21e6ce',stroke:'#88bfff',speed:3};
 const before=styleTriggers(arc);
 assert.notDeepEqual(styleTriggers({...arc,color:'#de3838'}).getSourceColor,before.getSourceColor);
 assert.deepEqual(styleTriggers({...arc,speed:1,phase:0.8}),before);
});
test('样式变化刷新对应属性，即使图层和记录未改变',()=>{
 const check=(types,prop,key,value)=>{
   for(const type of types){
     const layer={type};
     assert.notDeepEqual(styleTriggers(layer)[prop],styleTriggers({...layer,[key]:value})[prop],type+' '+prop+' '+key);
   }
 };
 const areas=['Polygon','H3','Quadbin','Choropleth'];
 check([...areas,'Point','Cluster','Column'],'getFillColor','palette','Sunset');
 check(areas,'getElevation','height',5);
 check(areas,'getLineColor','stroke','#918273');
 check(['Line'],'getLineColor','color','#112233');
 check(['Point','Cluster'],'getRadius','size',10);
 const pin={type:'Point',icon:'pin'};
 assert.notDeepEqual(styleTriggers(pin).getIcon,styleTriggers({...pin,icon:'diamond'}).getIcon);
 assert.notDeepEqual(styleTriggers(pin).getColor,styleTriggers({...pin,color:'#112233'}).getColor);
});
test('非回调样式使用原生属性更新机制',()=>{
 for(const type of ['Heatmap','VectorTile','RasterTile'])assert.deepEqual(styleTriggers({type}),{});
});
