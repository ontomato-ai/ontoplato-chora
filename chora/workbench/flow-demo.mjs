import {flows} from '../src/data.mjs';
import {renderExample} from './render-example.mjs';
const columns=keys=>keys.map(key=>({key}));
const dataset=rows=>({columns:columns(Object.keys(rows[0])),rows,truncation:null});
const config={route:'route',sourceLongitude:'sx',sourceLatitude:'sy',targetLongitude:'tx',targetLatitude:'ty'};
const lineRows=flows.map(f=>({route:f.name,sx:f.source[0],sy:f.source[1],tx:f.target[0],ty:f.target[1]}));
const plan={title:'海淀站点流向 · 样例流量',datasets:{lines:dataset(lineRows),counts:dataset(flows.map(f=>({route:f.name,volume:f.value})))},
  nodes:[{id:'map',component:'chora:FlowArcs',dataset:'lines',config},
    {id:'chart',component:'chora:CategoryShare',dataset:'counts',config:{dimension:'route',measure:'volume'}}],
  links:[{from:'chart.selection',to:'map.selectedRoute'},{from:'map.selection',to:'chart.selectedCategory'}]};
await renderExample('flow-demo',plan);
