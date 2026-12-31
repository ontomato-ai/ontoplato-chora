import distance from '@turf/distance';
import {digest,portablePlan} from '../../portable/protocol.mjs';
import {messageMapCandidate} from './result.mjs';

// Only remove presentation fields. In particular keep layer measures, filters,
// source bindings and the full recipe (including both endpoints of a distance).
function mapContent(plan){
 const {title,layers,maps,analysisRecipe,...rest}=plan;
 if(analysisRecipe)rest.analysisRecipe={...analysisRecipe,base:mapContent(analysisRecipe.base)};
 return {...rest,layers:layers.map(({color,palette,width,size,opacity,...layer})=>layer),
   maps:maps.map(({center,zoom,pitch,bearing,...map})=>map)};
}

function orderedFields(_,value){
 if(!value||typeof value!=='object'||Array.isArray(value))return value;
 return Object.fromEntries(Object.keys(value).sort().map(key=>[key,value[key]]));
}

function describe(plan){
 const q=plan.analysisRecipe?.query;
 const point=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)&&Math.abs(p[0])<=180&&Math.abs(p[1])<=90;
 const length=q?.op==='distance'&&point(q.a)&&point(q.b)
   ?distance(q.a,q.b,{units:'meters'}).toFixed(1)+' 米':'';
 const names=[...new Set(plan.layers.map(l=>l.name).filter(Boolean))];
 const detail=length?'两点测距':names.slice(0,3).join('、')+(names.length>3?' 等 '+names.length+' 个图层':'');
 return {title:plan.title.trim(),length,detail};
}

export async function describeRun(api,result,records,refs,paths,signal){
 const {sessionId,answerMessageId,id:runId}=result.run;
 const answer=records.find(r=>answerMessageId&&r.id===answerMessageId&&r.message.role==='assistant');
 const raw=answer?.message.content;
 const text=Array.isArray(raw)?raw.filter(p=>p.type==='text').map(p=>p.text).join(''):raw;
 const link=messageMapCandidate({sessionId,runId,text},sessionId,paths);
 // Legacy answers can link to an earlier editor route. Match only complete
 // references already verified for this run, never navigate to the supplied URL.
 const cited=new Set(typeof text==='string'?text.match(/[\w-]+\.[\w-]+\.[a-f0-9]{8}-[a-f0-9]{3}\.[a-f0-9]{64}\b/g):[]);
 const mentions=refs.filter(ref=>cited.has(ref));
 const main=refs.find(ref=>ref===link?.ref||ref.split('.')[2]===link?.suffix)??(mentions.length===1?mentions[0]:null);
 const items=[];
 for(const ref of refs){
   signal.throwIfAborted();
   const [,,suffix,sha]=ref.split('.');
   const file=result.artifacts.find(a=>a.path==='outputs/geo-'+suffix+'.json'&&a.runId===runId&&
     a.sessionId===sessionId&&a.sha256===sha&&typeof a.id==='string'&&/^[\w-]+$/.test(a.id));
   const item={ref,seq:file?.seq,answer:ref===main,extra:!!main&&ref!==main,group:runId+'.'+sha};
   items.push(item);
   try{
     if(!file)throw Error('未找到对应定义');
     const body=await api('/api/assistant/sessions/'+sessionId+'/artifacts/'+file.id+'/content',{text:true});
     if(typeof body!=='string'||await digest(body)!==sha)throw Error('定义摘要不匹配');
     const plan=portablePlan(JSON.parse(body));
     Object.assign(item,describe(plan),{group:runId+'.'+await digest(JSON.stringify(mapContent(plan),orderedFields))});
   }catch{
     signal.throwIfAborted();
     item.descriptionMissing=true;
   }
 }
 return items;
}
