import {compareRows,numberText} from './attention.mjs';
import {symbols} from './criteria.mjs';

export const comparisonStatus='chora_scheme_match',comparisonReason='chora_scheme_reason';
export function checkSchemeComparison(p){
 const c=p.schemeComparison;
 if(c===undefined)return;
 const sides=Array.isArray(c?.sides)&&c.sides.map(id=>p.layers.find(l=>l.id===id));
 if(!sides||sides.length!==2||typeof c.sync!=='boolean'||Object.keys(c).some(k=>!['sides','sync'].includes(k))||
    !sides.every(l=>l?.type==='Point'&&l.metricFocus?.criteria?.length)||
    sides[0].map===sides[1].map||sides[0].source===sides[1].source)throw Error('对比应用需要两套有效的指标点位图层。');
}
export function comparisonRoots(p){
 return (p.schemeComparison?.sides??[]).map(id=>{
   const layer=p.layers.find(l=>l.id===id);
   return {layer,source:p.sources.find(s=>s.id===layer?.source)};
 });
}
export function virtualComparisonField(plan,source,key){
 return [comparisonStatus,comparisonReason].includes(key)&&comparisonRoots(plan).some(r=>r.source?.id===source.id);
}
export function comparableSources(a,b){
 return a?.kind==='ontology'&&b?.kind==='ontology'&&a.type===b.type&&a.key===b.key;
}
export function comparisonRows(p,data){
 const pair=comparisonRoots(p);
 if(pair.length!==2)return data;
 const next={...data};
 const results=pair.map(({source,layer})=>{
   const rows=data[source.id]??[];
   const {criteria,logic}=layer.metricFocus;
   const {hits,limits}=compareRows(rows,criteria,logic);
   return {rows,criteria,limits,keys:new Set(hits.map(r=>r[source.key]))};
 });
 const comparable=comparableSources(pair[0].source,pair[1].source);
 pair.forEach(({source},i)=>{
   const result=results[i],other=results[1-i];
   next[source.id]=result.rows.map(row=>{
     const id=row[source.key],hit=result.keys.has(id),peer=other.keys.has(id);
     const status=hit?(comparable?(peer?'两侧命中':'仅本侧命中'):'本侧命中'):'本侧未命中';
     const evidence=result.criteria.map((c,j)=>{
       const value=row[c.field],limit=result.limits[j],op=c.op??(c.order==='high'?'gt':'lt');
       const label=source.display.labels[c.field]??c.field;
       return label+' '+(Number.isFinite(value)?numberText(value):'缺测')+
         (Number.isFinite(limit)?'（要求 '+symbols[op]+' '+numberText(limit)+'）':'');
     });
     return {...row,[comparisonStatus]:status,[comparisonReason]:status+' · '+evidence.join('；')};
   });
 });
 return next;
}
export function peerKeys(p,data,reach,source){
 if(!p.schemeComparison?.sync)return;
 const roots=comparisonRoots(p).map(r=>r.source);
 const peer=roots.find(s=>s?.id!==source.id&&comparableSources(source,s));
 const rows=reach.get(source.id);
 if(!peer||!rows||!roots.some(s=>s.id===source.id))return;
 const keys=new Set([...rows].map(r=>r[source.key]));
 reach.set(peer.id,new Set((data[peer.id]??[]).filter(r=>keys.has(r[peer.key]))));
}
