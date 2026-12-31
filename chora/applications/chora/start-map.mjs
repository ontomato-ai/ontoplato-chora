import distance from '@turf/distance';
import {objects} from '../../geo-agent/geometry.mjs';
import {emptyPlan} from '../../src/multi/model.mjs';

export function pointSources(graph){
 const available=graph.sources.filter(s=>s.key&&s.x&&s.y&&s.x!==s.y)
   .sort((a,b)=>a.name.localeCompare(b.name,'zh-CN'));
 const counts=new Map();
 for(const s of available)counts.set(s.name,(counts.get(s.name)??0)+1);
 return available.map(s=>{
   if(counts.get(s.name)===1)return s;
   const fields=Object.values(s.display.labels);
   const peers=available.filter(p=>p.name===s.name&&p!==s);
   const label=fields.find(v=>peers.every(p=>!Object.values(p.display.labels).includes(v)));
   return {...s,name:(label||s.type)+' · '+s.name};
 });
}

export function pointPlan(sites,demand){
 if(!sites||demand&&sites.type===demand.type)throw Error('请选择不同的服务点和需求点数据。');
 const plan=emptyPlan(demand?'服务覆盖分析':sites.name.slice(0,60)+'点位分布');
 plan.maps[0].source='sites';
 for(const [i,source] of (demand?[sites,demand]:[sites]).entries()){
   const id=i?'demand':'sites',name=demand?(i?'需求点':'服务点'):source.name.slice(0,60);
   const title=Object.keys(source.display.labels).find(k=>/^(name|名称|站点名称)$/i.test(k)||source.display.labels[k]==='名称');
   plan.sources.push({...source,id});
   plan.layers.push({id:'pins'+i,type:'Point',name,source:id,map:'map',color:'#2376be',size:7,...title?{infoTitle:title}:{}});
 }
 return plan;
}

// A demand point is covered by any service point within the given spherical radius.
// Yield between batches so cancelling a large comparison stays responsive.
export async function coveragePreview(plan,data,meters,signal){
 if(!Number.isFinite(meters)||meters<=0)throw Error('请输入大于零的服务半径。');
 const loaded={sources:plan.sources,data};
 const services=objects(loaded,'sites','Point'),targets=objects(loaded,'demand','Point');
 const source=plan.sources[1],layer=plan.layers[1];
 let field='covered',comparisons=0,covered=0;
 while(Object.hasOwn(source.display.labels,field)||targets.some(t=>Object.hasOwn(t.row,field)))field+='_';
 const rows=[];
 for(const target of targets){
   signal.throwIfAborted();
   let hit=false;
   for(const site of services){
     if(++comparisons%16384===0){
       await new Promise(resolve=>setTimeout(resolve,0));
       signal.throwIfAborted();
     }
     if(distance(site.geometry.coordinates,target.geometry.coordinates,{units:'meters'})<=meters){hit=true;break}
   }
   if(hit)covered++;
   rows.push({...target.row,[field]:hit?'已覆盖':'未覆盖'});
 }
 const result={...plan,sources:[plan.sources[0],{...source,display:{...source.display,labels:{...source.display.labels,[field]:'覆盖状态'}}}],
   layers:[{...plan.layers[0],size:5},
     {...layer,id:'outside',name:'未覆盖',color:'#df572c',where:field,equals:'未覆盖'},
     {...layer,id:'inside',name:'已覆盖',color:'#008b67',where:field,equals:'已覆盖'}]};
 return {plan:result,data:{...data,demand:rows},covered,total:rows.length,meters};
}
