import {independentTotals} from './minimal.mjs';
import {byId,applies,scoped,checkPlan} from '../src/multi/model.mjs';
import {checkLinks} from '../src/multi/linkage.mjs';
import {sameCondition} from './conditions.mjs';

const dateNode=n=>['ChoraDateRangeControl','ChoraDateControl'].includes(n.component);
const includesTerm=(text,terms=[])=>terms.some(term=>text.includes(term));
const onlyRelated=/仅关联|仅.*对应|只看关联|只要关联|每次.*对应|各自对应|派生的|只看.*关联的/;
const allRows=/全部|所有|全量|列全|都列|别漏|也要算|不漏|也要列|也列|也算|不经过.*也/;
function coverage(text,p,b,tables){
 const terms=b.focus?.terms;
 if(!terms)return;
 for(const r of b.independent??[]){
  if(!includesTerm(text,terms[r.type]))continue;
  const via=p.sources.find(s=>s.type===r.via);
  const source=p.sources.find(s=>s.type===r.type);
  const related=onlyRelated.test(text)&&includesTerm(text,terms[r.via]);
  const all=independentTotals(text,b.focus,r)||!related&&text.split(/[，。；,;]/).some((part,i,parts)=>
    allRows.test(part)&&(includesTerm(part,terms[r.type])||i&&includesTerm(parts[i-1],terms[r.type])&&/也列|也算|别漏|不漏/.test(part)));
  if(!related&&!all)continue;
  const rows=tables.filter(t=>source&&t.source===source.id);
  if(!rows.length&&/逐单|逐条|明细|列全|也列|清单/.test(text))throw Error('缺少要求的明细来源 '+r.type);
  if(related&&(!via||rows.some(t=>t.config.related?.source!==via.id)))
    throw Error('关联明细必须经 '+r.via+' 引用，请移除该来源的 allRecords 并核对关系');
  if(all&&source){
    const direct=b.relations.filter(e=>e.via===r.via&&e.child.type===r.type);
    const matches=p.relations.some(e=>e.to===source.id&&direct.some(d=>byId(p.sources,e.from)?.type===d.parent.type&&
      e.left===d.parent.field&&e.right===d.child.field));
    if(rows.some(t=>t.config.related)||direct.length&&!matches)
      throw Error('全量明细缺少独立直连，请在 app.allRecords 指定 '+source.id+' 或去掉多余中间来源');
  }
 }
}
function keepLocations(text,p,changes){
 if(!/没(?:有)?.{0,12}也(?:要|能|得|应).{0,5}(?:找|看|显示|保留)|保留(?:全部|所有).{0,8}(?:点位|位置)|始终显示全部/.test(text))return;
 const pins=p.layers.filter(l=>l.type==='Point'&&!l.where&&l.visible!==false);
 if(!pins.length)throw Error('请保留无条件的全部点位图层');
 for(const d of p.nodes.filter(dateNode)){
   const rule=p.filterBindings.find(b=>b.from===d.id);
   const effective={scope:'global',...rule,source:d.source};
   if(!pins.some(l=>l.source!==d.source&&applies(effective,l,d.id))||effective.scope==='highlight')continue;
   const targets=p.nodes.filter(n=>n!==d&&!dateNode(n)&&applies(effective,n,d.id)).map(n=>n.id);
   if(!changes||!targets.length||effective.scope!=='global'||p.maps.length!==1)
    throw Error(d.id+' 会隐藏未关联点位，请仅指定主表和关联明细为日期目标');
   const next={from:d.id,scope:'targets',targets};
   if(rule)Object.assign(rule,next);else p.filterBindings.push(next);
   changes.push(d.id+' 按保留全部点位要求限定日期目标 '+targets.join('、'));
 }
}
function focusedMaps(p,data){
 for(const map of p.maps.filter(m=>m.focus)){
   const {source,id}=map.focus;
   const s=byId(p.sources,source);
   const matches=data[source].filter(row=>row[s.key]===id);
   if(matches.length!==1)throw Error(map.id+' 的 focus.id 未唯一命中可读主键，请核对来源和标识');
 }
}
function isolateAreas(p,changes,independent){
 if(p.maps.length<2||!independent&&!p.maps.every(m=>m.focus))return;
 for(const map of p.maps){
   const layers=p.layers.filter(l=>l.map===map.id);
   const ids=layers.map(l=>l.id);
   const targets=[...ids,...p.nodes.filter(n=>ids.includes(n.config.targetLayer)).map(n=>n.id)];
   for(const owner of [map,...layers]){
     const rule=p.filterBindings.find(r=>r.from===owner.id);
     if(rule&&rule.scope!=='global')continue;
     if(!changes)throw Error('分区比较请逐图指定圈选和点选目标 '+owner.id);
     const local={from:owner.id,scope:'targets',targets:[...targets]};
     if(rule)Object.assign(rule,local);else p.filterBindings.push(local);
   }
   if(changes)changes.push(map.id+' 已按分区约束独立筛选，范围 '+targets.join('、'));
 }
}
export function validateScope(text,p,loaded,b,{create=false,edges=p.relations,independent=false}={}){
 const changes=create?[]:null;
 const tables=p.nodes.filter(n=>n.component==='ChoraTable');
 coverage(text,p,b,tables);
 focusedMaps(p,loaded.data);
 isolateAreas(p,changes,independent);
 keepLocations(text,p,changes);
 checkLinks({...p,relations:edges},changes);
 checkPlan(p);
 const initial=scoped(p,loaded.data,[]);
 const raw=p.maps.some(m=>m.focus)?scoped({...p,maps:p.maps.map(({focus,...m})=>m)},loaded.data,[]):initial;
 for(const t of tables){
   const records=loaded.data[t.source],r=t.config.related;
   const keys=r&&new Set(loaded.data[r.source].map(x=>x[r.field]).filter(k=>k!=null&&k!==''));
   const target=byId(p.layers,t.config.targetLayer);
   if(target?.source===t.source&&!sameCondition(target,t))throw Error('明细与定位图层的固定条件不一致');
   const expected=records.filter(row=>(!r||keys.has(row[r.key]))&&(!t.where||String(row[t.where])===t.equals));
   if(raw[t.id].rows.length!==expected.length||expected.some((row,i)=>row!==raw[t.id].rows[i]))
     throw Error('明细范围校验失败 '+t.id+'，请核对独立来源与关联键');
 }
 return {changes:changes??[],dates:p.nodes.filter(dateNode).map(d=>({id:d.id,
   tables:tables.filter(t=>{
    const rule={scope:'global',...p.filterBindings.find(x=>x.from===d.id),source:d.source};
    return rule.scope!=='highlight'&&applies(rule,t,d.id);
   }).map(n=>n.id)})),tables:tables.map(t=>({id:t.id,layer:t.config.targetLayer,via:t.config.related?.source??null,count:initial[t.id].rows.length}))};
}
