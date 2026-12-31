import {materialize,checkFrame,parts} from '../src/multi/free-geometry.mjs';
import {chartCommand} from '../src/multi/chart-mode.mjs';
import {splitTerms,validCondition} from '../src/multi/criteria.mjs';
import {checkFocus} from '../src/multi/metric-focus.mjs';

const rank=/(?:最大|最高|最多)(?:的)?([一二三四五六七八九十]|\d+)(?:个|条|项|名|座|家|处)/u;
const clauses=text=>text.normalize('NFKC').replace(/(?<=\d),(?=\d{3}(?:\D|$))/gu,'').split(/[,。;!？?\n]/u).filter(c=>!/(?:不要|无需|不用|不想|不需要|不采用|取消|禁止)/u.test(c));
const stem=label=>label.normalize('NFKC').replace(/\([^()]*\)$/u,'').trim();
const subject=text=>text.split('、').at(-1).replace(/^.*(?:放上|展示|列出|显示|标出|关注|突出|高亮|强调|标记|查看|统计|给出|加上|计算|标注|标红|标亮|的)/u,'').trim();

export function measureClause(text){
 return text.replace(rank,'排行').replace(/^.*(?:总数|数量|条数)、(?=[^、]+(?:合计|求和|总和|平均))/u,'');
}
export function shortMeasure(field,bindings){
 const key=subject(field).replace(/^的/u,'');
 if(key.length<2)return [];
 const terms=[];
 for(const s of bindings.sources??[]){
   for(const f of bindings.fields?.[s.type]??[]){
     if(f.primaryKey||[s.key,s.x,s.y,s.time,s.geometry].includes(f.name)||!f.label||
       !/^(decimal|number|numeric|float|double|real|long|int(eger)?|bigint|smallint)$/i.test(f.type))continue;
     if(stem(f.label).endsWith(key))terms.push({type:s.type,name:key,fields:[f.name]});
   }
 }
 return terms.length===1?terms:[];
}
function candidates(plan,loaded,prefix,unit){
 const key=subject(prefix).replace(/^(?:重点|尤其|主要|特别|请|把|看|将|那些|所有)+/u,'');
 return plan.sources.flatMap(s=>{
   const source=loaded.sources.find(v=>v.id===s.id);
   return Object.entries(source?.display?.labels??{}).flatMap(([field,label])=>{
     if([s.key,s.x,s.y,source.key,source.x,source.y].includes(field)||!label||
       !loaded.data[s.id]?.some(row=>Number.isFinite(row[field])))return [];
     const name=stem(label);
     const suffix=label.normalize('NFKC').match(/\(([^()]+)\)$/u)?.[1];
     const countUnit=!suffix&&/^(次|人|户|辆|笔|单|件|台|个|家|座|站|票|条)$/u.test(unit)&&
       name.endsWith(unit+'数')&&!name.endsWith('万'+unit+'数')&&!name.endsWith('亿'+unit+'数');
     if(unit&&!countUnit&&unit!==suffix){
       // Omit a rate period only when the requested metric itself specifies it.
       const [amount,period,...rest]=(suffix??'').split('/');
       if(rest.length||amount!==unit||!period||!key.includes(period))return [];
     }
     const size=[field,name,key.length>=2&&name.endsWith(key)?key:''].filter(k=>k&&prefix.endsWith(k)).reduce((n,k)=>Math.max(n,k.length),0);
     return size?[{field,source,size}]:[];
   });
 }).sort((a,b)=>b.size-a.size);
}
function bind(plan,loaded,prefix,unit){
 const [first,next]=candidates(plan,loaded,prefix,unit);
 if(!first||first.size===next?.size)throw Error('请明确要比较的数值字段、来源与单位。');
 return first;
}
function emphasis(plan,loaded,clause){
 const terms=splitTerms(clause);
 if(!terms?.length||!terms.some(t=>t.op))throw Error('请明确重点点位的指标与阈值。');
 const units=[...clause.replace(/(?<=\d),(?=\d{3})/gu,'').matchAll(/\d+(?:\.\d+)?万?([^\d的且或并,。\s]*)/gu)];
 const layers=new Set();
 const criteria=terms.map(({prefix,order,op,limit,unit},i)=>{
   const {field,source}=bind(plan,loaded,prefix,units[i]?.[1]||unit);
   const matches=plan.layers.filter(l=>l.type==='Point'&&l.source===source.id&&l.visible!==false);
   if(matches.length!==1)throw Error('请明确需要突出显示的点位图层。');
   layers.add(matches[0]);
   return {field,order,op,limit};
 });
 if(layers.size!==1||!criteria.every(validCondition)||terms.group)throw Error('请明确同一图层上的比较条件。');
 const [layer]=layers,[first]=criteria;
 layer.metricFocus={field:first.field,order:first.order,criteria,theme:layer.metricFocus?.theme??'jade',.../或/u.test(clause)?{logic:'any'}:{}};
 checkFocus(layer,loaded.sources.find(s=>s.id===layer.source));
}
function scalePoints(plan,loaded,line){
 const after=line.match(/(?:圆点|点位|气泡|符号|点)的?(?:大小|半径|尺寸)(?:来)?(?:表示|体现|反映|代表|展示|显示|区分)(.+)$/u);
 const before=line.match(/(?:按|根据|用)(.+?)(?:来)?(?:调整|控制|决定|设置)(?:圆点|点位|气泡|符号|点)的?(?:大小|半径|尺寸)/u);
 const label=(after?.[1]??before?.[1])?.trim();
 if(!label)return;
 const {field,source}=bind(plan,loaded,stem(label),label.match(/\(([^()]+)\)$/u)?.[1]);
 const points=plan.layers.filter(l=>l.type==='Point'&&l.visible!==false&&l.source===source.id);
 if(points.length!==1||points[0].metricFocus||points[0].measure&&points[0].measure!==field)
   throw Error('请明确使用哪个点图层和数值字段控制大小。');
 const rows=loaded.data[source.id];
 if(rows.some(row=>!Number.isFinite(row[field])||row[field]<0))
   throw Error('圆点大小需要完整的非负数值。');
 const max=rows.reduce((value,row)=>Math.max(value,row[field]),0);
 if(!max)throw Error('全部数值为零，无法用圆点大小区分。');
 // The renderer multiplies size by sqrt(value). Bound the largest symbol
 // to the existing emphasis radius in src/multi/render.mjs.
 const emphasisRadius=17;
 Object.assign(points[0],{measure:field,sized:true,size:emphasisRadius/Math.sqrt(max)});
}
// A readable source name can resolve a collision only if the question names
// one registered object. Never use the proposed plan as evidence of intent.
export function namedSources(input,bindings){
 const text=input.join(' ');
 const named=(bindings.sources??[]).filter(s=>s.name?.length>=2&&text.includes(s.name));
 return named.length===1?[named[0].type]:[];
}

function nativeRank(plan,source,field,rows,line){
 const matches=plan.nodes.filter(n=>n.source===source.id&&n.component==='ChoraBar'&&n.config.measure===field);
 if(matches.length)return matches;
 // Only repurpose the automatic distribution, with a unique row per object.
 const defaults=plan.nodes.filter(n=>n.source===source.id&&/^report(Bar|Histogram)\d+$/.test(n.id)&&
   ['ChoraBar','ChoraHistogram'].includes(n.component)&&!n.where&&!n.conditionLayer);
 if(defaults.length!==1||/分组|分类|分区|各类|分时|按.+(?:汇总|合计)/u.test(line))return [];
 const unique=k=>k&&rows.length&&rows.every(row=>row[k]!=null&&String(row[k]).trim())&&
   new Set(rows.map(row=>String(row[k]))).size===rows.length;
 if(!unique(source.key)||!rows.every(row=>Number.isFinite(row[field])))return [];
 const dimension=[source.display?.name,'name',source.key].find(k=>source.display.labels[k]&&unique(k));
 if(!dimension)return [];
 const node=defaults[0];
 node.component='ChoraBar';
 node.config={dimension,measure:field,operation:'SUM',mark:'horizontal'};
 node.name=source.display.labels[field]+'排行';
 return [node];
}

export function present(plan,text,loaded){
 const lines=clauses(text);
 const highlights=lines.filter(c=>/重点|突出|高亮|标红|强调/u.test(c)&&/(?:超过|大于|高于|低于|小于|至少|至多|不低于|不高于|[<>≤≥])\s*-?\d/u.test(c));
 if(highlights.length>1)throw Error('请明确各组重点条件之间的关系。');
 if(highlights.length)emphasis(plan,loaded,highlights[0]);
 for(const line of lines){
   scalePoints(plan,loaded,line);
   const match=rank.exec(line);
   if(!match||!/柱状图|柱形图|条形图/u.test(line))continue;
   const {field,source}=bind(plan,loaded,line.slice(0,match.index));
   const bars=nativeRank(plan,source,field,loaded.data[source.id],line);
   if(bars.length!==1||!chartCommand(bars[0],'显示前'+match[1]))throw Error('请用对应数值字段分组绘制排名柱状图。');
 }
 if(lines.some(c=>/(?:^|用|要|为|成|以|是|按|做|选择|切换到)自由布局/u.test(c.replace(/\s/g,'')))){
   materialize(plan);
   parts(plan).forEach(checkFrame);
 }
}
export async function presentationText(api,env,text){
 if(!/^我选择“[^”\n]+”，请按前面的要求(?:预览地图|再次绘图)。$/u.test(text)||!/^[-\w]+$/.test(env.ONTOMATO_SESSION_ID??''))return text;
 const {messages}=await api('/api/assistant/sessions/'+env.ONTOMATO_SESSION_ID);
 const turns=messages.filter(m=>m.message?.role==='user');
 const i=turns.findIndex(m=>m.runId===env.ONTOMATO_RUN_ID);
 const body=turns[i-1]?.message.content;
 const prior=Array.isArray(body)?body.filter(p=>p.type==='text').map(p=>p.text).join('\n'):body;
 if(typeof prior!=='string')throw Error('无法恢复上一轮制图要求，请重新说明。');
 return prior.split(/\nChora[A-Za-z]+-v\d+ /u)[0];
}

// Only expand an otherwise unbound shorthand. Existing typed requirements,
// including collisions across registered sources, stay in the normal checks.
export function resolveLoadedMeasure(rule,loaded){
 if(rule.type||!['SUM','AVG','MAX','MIN'].includes(rule.kind)||rule.fields?.length!==1)return rule;
 const key=subject(rule.fields[0]);
 if(key.length<2)return rule;
 const matches=loaded.sources.flatMap(s=>Object.entries(s.display?.labels??{}).flatMap(([field,label])=>{
   if(typeof label!=='string'||!stem(label).endsWith(key)||[s.key,s.x,s.y].includes(field)||
      !loaded.data[s.id]?.some(row=>Number.isFinite(row[field])))return [];
   return [{...rule,type:s.type,fields:[field]}];
 }));
 if(matches.length>1)throw Error('多个可读字段匹配 '+key+'，请明确对象与字段。');
 return matches[0]??rule;
}
