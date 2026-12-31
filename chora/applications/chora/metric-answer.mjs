import {numberText} from '../../src/multi/attention.mjs';
import {pathReader} from '../../src/multi/metric-path.mjs';
import {symbols,aggregations} from '../../src/multi/criteria.mjs';
import {displayConditions} from '../../src/multi/condition-groups.mjs';

export function answer({s,layer,source,result,visible},index,text){
 const row=visible[index],focus=layer.metricFocus;
 if(!row||!focus?.criteria)return '请先选择点位并设置判断条件。';
 const label=k=>source.display.labels[k];
 if(/修改|保存|发布|删除|忽略|脚本/.test(text))return '这里只解释当前判断。请回到标准面板修改。';
 if(/多少个|哪些|几个|共计/.test(text)){
   const names=result.hits.slice(0,10).map(v=>v[layer.infoTitle]??v[source.key]);
   return '当前视图 '+visible.length+' 个，完整 '+result.valid.length+' 个，命中 '+result.hits.length+' 个。'+
     names.join('、')+(result.hits.length>10?' 等（仅列前十个）':'');
 }
 if(/关联|明细|来源|路径/.test(text)){
   const names=id=>s.p.sources.find(a=>a.id===id)?.name;
   const lines=focus.criteria.map(c=>source.display.derived?.find(v=>v.as===c.field)).filter(d=>d?.source).map(d=>{
     const route=[source.name,...(d.path??[d]).map(step=>names(step.source))].join(' → ');
     const count=d.path?pathReader(s.p,source,s.data.value,d)(row).filter(r=>Number.isFinite(r[d.value])).length:null;
     return route+' · '+label(d.as)+(count!==null?' · 有效末端 '+count+' 条':'')+' · '+(aggregations[d.op]??'直接读取');
   });
   return [...new Set(lines)].join('\n')||'判断指标来自当前点位本身。';
 }
 if(!/为什么|原因|达标|选中|门槛|条件|差|标准|判断|命中|依据/.test(text))return '可追问当前点位为什么被选中、与门槛相差多少、关联了哪些来源。';
 const missing=focus.criteria.filter(c=>!Number.isFinite(row[c.field]));
 if(missing.length)return '不参与比较，缺少 '+missing.map(c=>label(c.field)).join('、');
 const lines=focus.criteria.map((c,i)=>{
   const value=row[c.field],limit=result.limits[i],delta=value-limit;
   const op=c.op??(c.order==='high'?'gt':'lt');
   const ok=op==='gt'?delta>0:op==='ge'?delta>=0:op==='lt'?delta<0:delta<=0;
   return label(c.field)+' '+numberText(value)+'，'+(ok?'符合':'未达')+' '+symbols[op]+
     (c.op?'':c.baseline?'均值 ':'中位数 ')+numberText(limit)+'（'+(delta===0?'相等':(delta>0?'高出 ':'低于 ')+numberText(Math.abs(delta)))+'）';
 });
 return (result.hits.includes(row)?'命中重点':'未命中')+' · '+displayConditions(lines,focus.logic);
}

export function recommend(items,design){
 if(!design)return items.map(item=>({item,why:''}));
 const scored=items.map(item=>{
   const {theme,width,height}=item.style;
   return {item,dx:Math.abs(width-design.width),dy:Math.abs(height-design.height),color:theme===design.theme};
 });
 scored.sort((a,b)=>a.dx-b.dx||Number(b.color)-Number(a.color)||a.dy-b.dy||Number(b.item.favorite)-Number(a.item.favorite));
 return scored.map(({item,color},i)=>({item,why:i?'':'推荐 · '+(item.style.width===design.width?'保留地图宽度':'地图比例最接近当前方案')+(color?'，延续当前配色':'')}));
}
