import {readBoundaries} from './region-analysis.mjs';
import {nodes,validDesign} from './panel-design.mjs';
import {ports} from './workflow.mjs';

export const projectLimit=200000;
const format='ontoplato.spatial-workflow';

function pick(object,keys){
  return Object.fromEntries(keys.filter(k=>Object.hasOwn(object,k)).map(k=>[k,object[k]]));
}
function configuration(source){
  if(!validDesign(source))throw new Error('invalid');
  const d=pick(source,['version','palette','pieField','bucket','timeField']);
  d.layout=pick(source.layout,['left','right']);
  d.inputs=pick(source.inputs,['filter','pie','time','map']);
  d.positions=pick(source.positions,nodes);
  d.publish=pick(source.publish,['pie','time']);
  d.match=pick(source.match,['field','value']);
  if(source.workflow){
    const flow=source.workflow;
    d.workflow=pick(flow,['version','left','right','field','value','gridLevel']);
    if(flow.boundaries)d.workflow.boundaries=readBoundaries(flow.boundaries);
    d.workflow.nodes=Object.fromEntries(Object.entries(flow.nodes).map(([key,n])=>[key,{x:n.x,y:n.y,inputs:pick(n.inputs,ports[key])}]));
  }
  return d;
}
export function exportProject(panel){
  return JSON.stringify({format,version:1,panel:configuration(panel)});
}
export function importProject(text){
  if(typeof text!=='string'||text.length>projectLimit)throw new Error('size');
  const file=JSON.parse(text);
  if(file?.format!==format||file.version!==1)throw new Error('format');
  return configuration(file.panel);
}
