export const layoutTypes=['auto','split','stack','grid','fullscreen'];
export const mapTypes=['ChoraFeatureSelection','DevicePoints','FlowArcs'];
export const kind=n=>n.component.split(':')[1];
export const isMap=n=>mapTypes.includes(kind(n));
export const layoutContract={
  version:1, 'plan.layout':{type:layoutTypes,columns:'grid, integer 1..24, default 12'},
  'node.layout':{x:'zero-based column',y:'zero-based row',w:'column span',h:'row span',float:'ChoraInfoCard only, target map node id',side:['left','right']},
  'node.title':'optional heading',example:{layout:{type:'grid',columns:12},nodes:[
    {id:'position',layout:{x:0,y:0,w:8,h:2}},{id:'rank',layout:{x:8,y:0,w:4,h:1}},
    {id:'info',layout:{float:'position',side:'right'}}]}
};
export function placement(node,layout){
  const {x,y,w,h}=node.layout??{};
  if(layout.type!=='grid'||x==null)return {};
  return {gridColumn:(x+1)+' / span '+w,gridRow:(y+1)+' / span '+h};
}
export function ordered(plan){
  const nodes=plan.nodes.filter(n=>!n.layout?.float);
  if(plan.layout?.type==='fullscreen')return [...nodes].sort((a,b)=>Number(isMap(b))-Number(isMap(a)));
  if(plan.layout?.type==='grid')return [...nodes].sort((a,b)=>(a.layout?.y??Infinity)-(b.layout?.y??Infinity)||(a.layout?.x??0)-(b.layout?.x??0));
  return nodes;
}
