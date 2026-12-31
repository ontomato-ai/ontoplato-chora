import Queue from 'tinyqueue';
import distance from '@turf/distance';
import along from '@turf/along';
import {lineString} from '@turf/helpers';
import {objects,positive} from './geometry.mjs';

function vertex(id){
  if(typeof id==='string'&&id.trim()||Number.isSafeInteger(id))return id;
  throw Error('路网节点需要非空字符串或整数编号');
}
const meters=(a,b)=>distance(a,b,{units:'meters'});
function graphFor(loaded,q){
  const graph=new Map(),coords=new Map();
  const {startField,endField,secondsField,bothField}=q;
  if(!startField||!endField||startField===endField)throw Error('请绑定路段起点、终点字段');
  if(q.bidirectional!==undefined&&typeof q.bidirectional!=='boolean'||bothField&&q.bidirectional!==undefined)
    throw Error('双向通行需要唯一的布尔声明');
  function register(id,position){
    const old=coords.get(id);
    if(old&&(old[0]!==position[0]||old[1]!==position[1]))throw Error('同一路网节点的坐标不一致');
    coords.set(id,position);if(!graph.has(id))graph.set(id,[]);
  }
  for(const {id,row,geometry:g} of objects(loaded,q.from,'LineString',q.ids)){
    if(g.type!=='LineString')throw Error('每条路段应为单独的 LineString');
    const a=vertex(row[startField]),b=vertex(row[endField]),path=g.coordinates;
    register(a,path[0]);register(b,path.at(-1));
    const length=positive(path.slice(1).reduce((sum,v,i)=>sum+meters(path[i],v),0),'路段长度');
    const seconds=secondsField?positive(row[secondsField],'路段耗时（秒）'):undefined;
    if(q.cost==='seconds'&&!seconds)throw Error('按时间规划必须提供路段耗时字段');
    const both=bothField?row[bothField]:q.bidirectional;
    if(typeof both!=='boolean')throw Error('请明确路段是否允许双向通行');
    const edge={id,a,b,path,meters:length,seconds,cost:q.cost==='seconds'?seconds:length};
    graph.get(a).push(edge);
    if(both)graph.get(b).push({...edge,a:b,b:a,path:[...path].reverse()});
  }
  return graph;
}
function distances(graph,start,limit=Infinity){
  if(!graph.has(start))throw Error('起点不在当前路网内');
  const queue=new Queue([{id:start,cost:0}],(a,b)=>a.cost-b.cost);
  const costs=new Map([[start,0]]),previous=new Map();
  while(queue.length){
    const {id,cost}=queue.pop();
    if(cost!==costs.get(id))continue;
    for(const edge of graph.get(id)){
      const next=cost+edge.cost;
      if(next>limit||next>=(costs.get(edge.b)??Infinity))continue;
      costs.set(edge.b,next);previous.set(edge.b,edge);
      queue.push({id:edge.b,cost:next});
    }
  }
  return {costs,previous};
}
function pathTo({costs,previous},end){
  if(!costs.has(end))throw Error('目标不可达，请检查路网连通性与方向');
  const edges=[];
  for(let edge=previous.get(end);edge;edge=previous.get(edge.a))edges.push(edge);
  return edges.reverse();
}
function describe(edges,stops,method){
  const coordinates=edges.flatMap((edge,i)=>i?edge.path.slice(1):edge.path);
  return {method,stops,edges:edges.map(e=>e.id),meters:edges.reduce((n,e)=>n+e.meters,0),
    seconds:edges.every(e=>e.seconds!=null)?edges.reduce((n,e)=>n+e.seconds,0):null,
    geometry:coordinates.length?{type:'LineString',coordinates}:null};
}
function reachable(graph,q){
  const limit=positive(q.seconds,'等时圈时间（秒）');
  const {costs}=distances(graph,q.start,limit);
  const segments=[];
  for(const [id,cost] of costs){
    if(cost>=limit)continue;
    for(const edge of graph.get(id)){
      const fraction=Math.min(1,(limit-cost)/edge.seconds);
      const path=[edge.path[0]];
      let remaining=edge.meters*fraction;
      for(const v of edge.path.slice(1)){
        const previous=path.at(-1),length=meters(previous,v);
        if(remaining<length&&fraction<1){
          if(remaining>0)path.push(along(lineString([previous,v]),remaining,{units:'meters'}).geometry.coordinates);
          break;
        }
        path.push(v);remaining-=length;
      }
      segments.push({id:edge.id,from:id,to:edge.b,fraction,geometry:{type:'LineString',coordinates:path}});
    }
  }
  return {seconds:limit,nodes:Array.from(costs,([id,seconds])=>({id,seconds})),segments};
}
// Directed metric closure plus Held-Karp. Bound memory before allocating the bitmask table.
function tour(graph,q){
  const stops=q.stops;
  if(!Array.isArray(stops)||!stops.length||stops.includes(q.start)||new Set(stops).size!==stops.length)
    throw Error('请提供不含起点的唯一途经节点');
  const maxStops=15;
  if(stops.length>maxStops)throw Error('精确优化最多支持 '+maxStops+' 个途经节点，请拆分任务');
  if(typeof q.returnToStart!=='boolean')throw Error('请明确途经结束后是否返回起点');
  const all=[q.start,...stops],trees=all.map(id=>distances(graph,id));
  const n=stops.length,size=1<<n;
  const costs=new Float64Array(size*n).fill(Infinity),parent=new Int16Array(size*n).fill(-1);
  const cost=(i,j)=>trees[i].costs.get(all[j])??Infinity;
  for(let j=0;j<n;j++)costs[(1<<j)*n+j]=cost(0,j+1);
  for(let mask=1;mask<size;mask++)for(let i=0;i<n;i++){
    const prev=costs[mask*n+i];if(!Number.isFinite(prev))continue;
    for(let j=0;j<n;j++){
      if(mask&(1<<j))continue;
      const pos=(mask|(1<<j))*n+j,next=prev+cost(i+1,j+1);
      if(next<costs[pos]){costs[pos]=next;parent[pos]=i}
    }
  }
  let last=-1,best=Infinity,mask=size-1;
  for(let i=0;i<n;i++){
    const total=costs[mask*n+i]+(q.returnToStart?cost(i+1,0):0);
    if(total<best){best=total;last=i}
  }
  if(last<0)throw Error('没有满足通行方向的完整途经路线');
  const order=[];
  while(last>=0){
    order.unshift(last+1);
    const next=parent[mask*n+last];mask^=1<<last;last=next;
  }
  order.unshift(0);if(q.returnToStart)order.push(0);
  const edges=order.slice(1).flatMap((target,i)=>pathTo(trees[order[i]],all[target]));
  return describe(edges,order.map(i=>all[i]),'Held-Karp · '+q.cost);
}
export function routing(loaded,q){
  const cost=q.op==='isochrone'?'seconds':q.cost;
  if(!['meters','seconds'].includes(cost))throw Error('请指定优化目标 meters 或 seconds');
  const graph=graphFor(loaded,{...q,cost});
  if(q.op==='isochrone')return reachable(graph,q);
  if(q.op==='tour')return tour(graph,q);
  return describe(pathTo(distances(graph,q.start),q.end),[q.start,q.end],'Dijkstra · '+cost);
}
