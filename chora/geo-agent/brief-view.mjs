import {conditionLogic} from '../src/multi/condition-groups.mjs';
import {availableMeasures} from './brief-relations.mjs';
import {briefTerms,bindTerms,criteriaFor,sceneOf,sceneWidgets} from '../src/multi/brief.mjs';
import {compareRows} from '../src/multi/attention.mjs';

export function briefRequest(text){
 if(!/地图|标出|标注/.test(text)||!/标出|标注|关注|重点|突出|汇报|监控|经营分析/.test(text))return;
 const terms=briefTerms(text);
 if(!terms)return;
 return {terms,scene:sceneOf(text),large:/地图.{0,6}(大|优先|主)/.test(text),text};
}
export function bindBrief(request,b){
 const found=[];
 for(const s of b.sources){
   if(!s.x||!s.y||!s.key)continue;
   const fields=b.fields[s.type];
   const eligible=availableMeasures(b,s,request.text);
   const criteria=bindTerms(request.terms,eligible.filter(f=>!f.link))??bindTerms(request.terms,eligible);
   if(!criteria)continue;
   const title=fields.find(f=>f.label==='名称'||f.label===s.name+'名称')?.name??s.key;
   found.push({...request,s,title,criteria});
 }
 const local=found.filter(m=>!m.criteria.some(c=>c.link));
 const named=found.filter(m=>request.text.includes(m.s.name));
 const match=named.length===1?named[0]:local.length===1?local[0]:found.length===1?found[0]:null;
 if(!match)return;
 const prefix=request.text.includes(match.s.name)?null:request.text.replace(/^.*?(?:汇报|分析|监控|查看|展示|画张|画一张)/,'').match(/^([\p{Script=Han}]{2,10}?)(?:门店|网点|商铺|店铺)(?:选址|分布|[，,。])/u)?.[1];
 if(prefix&&!match.s.name.includes(prefix)){
   const parents=b.relations.filter(r=>!r.via&&r.child.type===match.s.type).flatMap(r=>{
     const owner=b.sources.find(o=>o.type===r.parent.type&&o.key===r.parent.field&&o.geometry);
     const label=owner&&b.fields[owner.type].find(f=>f.label==='名称')?.name;
     return label?[{owner,label,child:r.child.field,prefix}]:[];
   });
   if(parents.length!==1)return;
   match.area=parents[0];
 }
 return match;
}
export function briefSpec(match,loaded,parents){
 const {s,area,criteria,scene,title,large}=match,rows=loaded.data[s.type];
 if(!rows?.length||loaded.warnings.length||!compareRows(rows,criteria).valid.length)
   throw Error('当前没有可完整比较的点位，请核对指标和权限。');
 let scope={};
 if(area){
   const region=parents.data[area.owner.type].filter(r=>String(r[area.label]).replace(/(?:模拟)?(?:商圈|片区|街道|园区)$/,'')===area.prefix||r[area.label]===area.prefix);
   if(region.length!==1||!rows.every(r=>r[area.child]!=null&&r[area.child]===region[0][area.owner.key]))
     throw Error('无法核实全部点位属于指定区域，请明确范围。');
   scope={where:area.child,equals:region[0][area.owner.key]};
 }
 const theme=scene==='汇报'?'ember':scene==='监控'?'blue':'jade';
 const cs=criteriaFor(criteria);
 const nodes=sceneWidgets(scene,s.type,title,criteria);
 const width=large||scene==='汇报'?1000:700;
 const height=650;
 const box=(x,y,w,h)=>({x,y,w,h});
 nodes.forEach((node,i)=>{
   Object.assign(node,scope);
   node.freeBox=width===1000||i>1?box(0,height+12+Math.max(0,i-(width===1000?0:2))*302,1000,290):box(712,i*331,288,319);
 });
 return {title:(area?.prefix??'')+s.name+' · '+scene+'重点',sources:loaded.sources?.map(v=>v.id)??[s.type],
   maps:[{id:'map',source:s.type,background:theme==='ember'?'dark':theme==='jade'?'voyager':'positron',freeBox:box(0,0,width,height)}],
   layers:[{type:'Point',source:s.type,name:s.name,infoTitle:title,...scope,metricFocus:{field:cs[0].field,order:cs[0].order,criteria:cs,theme,...conditionLogic(match.text,match.terms)}}],nodes};
}
