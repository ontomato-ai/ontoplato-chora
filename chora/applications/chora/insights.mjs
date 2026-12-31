import {currentLink} from './quick-link.mjs';
import {boardCards,pairsFor,reading} from '../../portable/dashboard.mjs';
import {keySelector} from '../../src/multi/model.mjs';
import {formatCardNumber} from '../../src/widget-values.mjs';
import {itemLabel,sourceLabel,fieldLabel} from '../../src/business-labels.mjs';

const limit=30;
const clean=v=>String(v??'').replace(/[\u0000-\u001f]/g,' ').slice(0,120);
function choice(s,node){
 const {dimension,initialValue,labelField,flagField}=node.config;
 const value=s.filters.get(node.id)?.values?.[0]??initialValue;
 const row=s.views.value[node.id]?.rows.find(r=>r[dimension]===value);
 const source=s.p.sources.find(a=>a.id===node.source);
 const binding=s.p.filterBindings?.find(b=>b.from===node.id);
 const maps=s.p.maps.filter(m=>s.p.layers.some(l=>l.map===m.id&&binding?.targets?.includes(l.id)));
 const flag=row?.[flagField],label=source.display?.labels?.[flagField];
 const names=label?.match(/^1\s+([^，,]+)[，,]\s*0\s+([^，,]+)$/u);
 const status=flagField&&label&&[true,false,1,0].includes(flag)?(names?names[flag?1:2]:label+' · '+(flag?'是':'否')):'';
 return {map:maps.length===1?maps[0].id:null,name:clean(itemLabel(source,node)),key:clean(value),
   label:clean(row?.[labelField]),status:clean(status),available:!!row};
}
function mapState(s,m){
 const {local,rule,label}=currentLink(s,m.id);
 return {id:m.id,name:clean(m.name||m.id),linkage:label,temporary:!!local,
   scope:rule.scope,...rule.scope==='view'?{effect:'仅保留选框，不自动高亮对象，不筛选图层或更新统计。'}:{},...rule.scope==='targets'?{targets:rule.targets.slice(0,limit),targetsLimited:rule.targets.length>limit}:{},
   drawn:s.filters.has(m.id+':draw'),viewport:s.filters.has(m.id+':view')};
}
export function insights(s){
 const p=s.p;
 if(!p.nodes)return {};
 if(p.sources.some(a=>s.errors[a.id]))return {issue:'来源读取失败，请刷新数据后重试。'};
 if(p.sources.some(a=>s.loading[a.id]||!s.rows[a.id]))return {issue:'正在读取当前数据…'};
 const choices=p.nodes.filter(keySelector).map(n=>choice(s,n));
 if(choices.some(c=>!c.available))return {choices,issue:'所选方案不可用，请重新选择。'};
 try{
   const cards=boardCards(p),pairs=pairsFor(p,cards),used=new Set(pairs.flat());
   function metric(nodes){
     const a=nodes[0],src=p.sources.find(v=>v.id===a.source);
     const readings=nodes.map(n=>reading(n,s.views.value));
     const {operation,field}=readings[0];
     const values=readings.map(r=>r.value==null?null:formatCardNumber(r.value));
     const name=clean(itemLabel(src,a));
     const diff=nodes.length===2&&values.every(v=>v!=null)?readings[1].value-readings[0].value:null;
     return {name,source:clean(sourceLabel(src)),field:field?clean(fieldLabel(src,field)):null,
       operation,values,difference:diff==null?null:formatCardNumber(diff),unit:/[（(][%％][）)]/.test(name)?'百分点':undefined};
   }
   const groups=[...pairs,...cards.filter(n=>!used.has(n)).map(n=>[n])];
   return {choices:choices.slice(0,limit),maps:p.maps.map(m=>mapState(s,m)),
     metrics:groups.slice(0,limit).map(metric),limited:groups.length>limit||choices.length>limit};
 }catch{return {choices,issue:'指标读取失败，请核对字段和数据来源。'}}
}
