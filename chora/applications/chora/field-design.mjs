import {compareRows} from '../../src/multi/attention.mjs';
import {conditionLogic} from '../../src/multi/condition-groups.mjs';
import {splitTerms} from '../../src/multi/criteria.mjs';
import {sceneOf} from '../../src/multi/brief.mjs';

export function advise(options,rows,key,project,source,diameter){
 const first=options[0];
 if(!first)return {options,reason:''};
 if(first==='Color')return {options,reason:'分级色能保留零值和负值'};
 const prefer=(id,reason)=>({reason,options:[id,...options.filter(v=>v!==id)]});
 const seen=new Set(),cells=new Set();
 let crowded=false,constant=true;
 for(const r of rows){
   if(r[key]!==rows[0]?.[key])constant=false;
   const x=r[source.x],y=r[source.y];
   if(!Number.isFinite(x)||!Number.isFinite(y))continue;
   const id=x+','+y;
   if(seen.has(id))return prefer('Color','同一位置有多条记录，建议先筛选时间或类别');
   seen.add(id);
   if(!project)continue;
   const point=project([x,y]);
   if(!point)continue;
   const cell=Math.floor(point.x/diameter)+':'+Math.floor(point.y/diameter);
   if(cells.has(cell))crowded=true;
   cells.add(cell);
 }
 if(constant)return prefer('Color','数值相同，使用统一颜色');
 if(crowded&&options.includes('Heatmap'))return prefer('Heatmap','当前缩放下点位密集，热力图显示集中区域');
 if(project&&seen.size)return prefer('Bubble','当前点位分散，气泡便于比较大小');
 return {options,reason:'三维柱按数值比较高低'};
}
function conditions(source,text){
 const clauses=text.split(/[，,。；;]/).filter(v=>/超过|至少|低于|高于|大于|小于|不低于|不高于|至多|[<>≤≥]/.test(v));
 if(!clauses.length)return null;
 const columns=Object.entries(source.display.labels).map(([field,label],i)=>({field,label,
   token:'指标'+String.fromCharCode(0x4e00+i),
   names:[field,label,label.split(/[（(]/)[0],label.split(' · ').at(-1)?.split(/[（(]/)[0]].filter(Boolean)}));
 const fold=value=>value.normalize('NFKC').replace(/\s/g,'').replace(/(?<=\p{L}\d)\.(?=\d)/gu,'');
 let query=fold(clauses.join('，'));
 const names=columns.flatMap(c=>c.names.map(name=>fold(name))).sort((a,b)=>b.length-a.length);
 const labels=[...new Set(names)].map(name=>name.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'));
 if(labels.length)query=query.replace(new RegExp(labels.join('|'),'gi'),name=>{
   const flat=name.toLowerCase();
   const hits=columns.filter(c=>c.names.some(v=>fold(v).toLowerCase()===flat));
   return hits.length===1?hits[0].token:name;
 });
 const terms=splitTerms(query);
 if(!terms?.length)throw Error('请逐项说明指标和比较条件，例如“温度高于20且湿度低于60”。');
 const criteria=terms.map(({prefix,unit,...term})=>{
   const column=columns.find(c=>prefix.endsWith(c.token));
   if(!column||unit&&!column.label.normalize('NFKC').includes(unit))throw Error('条件的指标或单位不能唯一核对。');
   return {...term,field:column.field,label:column.label};
 });
 return {criteria,...conditionLogic(query,terms)};
}
export function designIntent(s,f,text){
 const candidates=s.p.layers.filter(l=>l.source===f.source&&l.visible!==false&&l.type==='Point');
 const layer=candidates.find(l=>l.id===s.active.value)??(candidates.length===1?candidates[0]:null);
 if(!layer||!f.numeric||s.p.analysisRecipe)throw Error('请先选择同源的普通点位图层和数值指标。');
 if(layer.metricFocus?.criteria)throw Error('当前图层有判断标准，请先在图层设置中核对。');
 if(!text.trim()||text.length>160||/发布|保存|删除|脚本|忽略|权限|取消|不要|隐藏|只看|前\s*\d/.test(text))
   throw Error('请描述可视化目标，筛选和保存可在画布上操作。');
 const source=s.p.sources.find(v=>v.id===f.source);
 const combined=conditions(source,text);
 const high=/高|最大|峰值|靠前|最多/.test(text),low=/低|最小|最少/.test(text);
 if(!combined&&high===low)throw Error('请说明突出高值还是低值。');
 const primary=combined?.criteria[0]??{field:f.key,label:f.label};
 const label=primary.label.split(/[（(]/)[0].replace(/[，,）)]/g,' ').trim();
 if(!/^[\p{L}\p{N} _./%²³·-]{1,50}$/u.test(label))throw Error('请先选择名称明确的数值指标。');
 const rows=s.data.value[f.source];
 if(!rows?.length||!rows.some(r=>Number.isFinite(r[primary.field])))throw Error('请先检查指标缺失值。');
 if(combined&&!compareRows(rows,combined.criteria,combined.logic).valid.length)throw Error('这些指标没有同时可比较的记录。');
 return {source:f.source,field:primary.field,label:primary.label,name:label,layer:layer.id,map:layer.map,text,scene:sceneOf(text),
   order:combined?.criteria[0]?.order??(high?'high':'low'),...combined,large:/地图.{0,8}(大|主|优先)|主图/.test(text),build:true};
}
