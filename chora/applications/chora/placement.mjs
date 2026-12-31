import {checkLayout} from '../../src/multi/contract.mjs';

export const regions={top:'上方',left:'左侧',right:'右侧',bottom:'下方'};
export function group(node){
 return node.panel?'panel:'+node.panel:'side:'+(node.side||'bottom');
}
export function placeNode(p,id,destination,before){
 const nodes=p.nodes.slice();
 const from=nodes.findIndex(n=>n.id===id);
 if(from<0||before===id)throw Error('请重新选择组件。');
 const copy={...nodes.splice(from,1)[0]};
 delete copy.panel;
 delete copy.side;
 if(destination.startsWith('panel:')){
   copy.panel=destination.slice(6);
   if(!p.panels?.some(panel=>panel.id===copy.panel))throw Error('找不到目标区域。');
 }else{
   copy.side=destination.slice(5);
   if(destination!=='side:'+copy.side||!Object.hasOwn(regions,copy.side))throw Error('请选择地图周围的区域。');
 }
 const index=before?nodes.findIndex(n=>n.id===before&&group(n)===destination):nodes.length;
 if(index<0)throw Error('目标组件已经移动。');
 nodes.splice(index,0,copy);
 checkLayout({...p,nodes});
 return nodes;
}
export function adjacent(p,node,step){
 const list=p.nodes.filter(n=>group(n)===group(node));
 const i=list.findIndex(n=>n.id===node.id);
 if(!list[i+step])return null;
 return step<0?list[i-1].id:list[i+2]?.id||'';
}

// Neighbours come from rendered positions so responsive columns and wide cards agree.
export function neighbours(cards,id){
 const a=cards.find(c=>c.id===id);
 if(!a)return {};
 const out={};
 for(const b of cards){
   if(b===a)continue;
   const x=b.x-a.x,y=b.y-a.y;
   const dir=Math.abs(x)>Math.abs(y)?(x<0?'左':'右'):(y<0?'上':'下');
   const distance=Math.hypot(x,y);
   if(!out[dir]||out[dir].distance>distance)out[dir]={id:b.id,distance};
 }
 return out;
}
export function exchange(p,id,other){
 const nodes=p.nodes.slice();
 const a=nodes.findIndex(n=>n.id===id),b=nodes.findIndex(n=>n.id===other);
 if(a<0||b<0||group(nodes[a])!==group(nodes[b]))throw Error('当前布局已变化，请重新选择组件。');
 [nodes[a],nodes[b]]=[nodes[b],nodes[a]];
 checkLayout({...p,nodes});
 return nodes;
}
