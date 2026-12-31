import {initialChoices,initialPreview} from './first-design.mjs';

export function schemeOptions(setup,scheme){
 const root=setup.roots.find(r=>r.source.id===scheme.root);
 if(!root||root.decision.requests.length!==scheme.choices.length)throw Error('原对象或指标不可用，请重新核对。');
 const choices=root.decision.requests.map((req,i)=>{
   const saved=scheme.choices[i];
   const index=req.options.findIndex(option=>JSON.stringify([option.path,option.value])===saved?.key);
   if(index<0)throw Error('原关系路径当前不可用，请重新核对。');
   return {index,operation:saved.operation};
 });
 return {root,choices};
}

export function differences(left,right){
 if(left.subject.type!==right.subject.type||left.subject.key!==right.subject.key)return null;
 const leftKeys=new Set(left.hitObjects.map(hit=>hit.key)),rightKeys=new Set(right.hitObjects.map(hit=>hit.key));
 return {
   left:left.hitObjects.filter(hit=>!rightKeys.has(hit.key)),
   right:right.hitObjects.filter(hit=>!leftKeys.has(hit.key)),
   common:left.hitObjects.filter(hit=>rightKeys.has(hit.key)).length
 };
}

export function highlighted(result,exclusive,color){
 if(!exclusive?.length)return result;
 const {subject,plan,data}=result;
 const keys=new Set(exclusive.map(o=>o.key));
 const layer=plan.layers.find(l=>l.id==='points');
 const rows=data[subject.id].filter(row=>keys.has(row[subject.key]));
 const id='comparisonExclusive';
 const root=plan.sources.find(s=>s.id===subject.id);
 const source={id,name:'仅本方案命中',type:root.type,kind:root.kind,key:root.key,x:root.x,y:root.y,
   display:{labels:root.display?.labels??{}}};
 return {...result,plan:{...plan,sources:[...plan.sources,source],
   layers:[...plan.layers,{id:'comparisonHighlight',type:'Point',map:layer.map,source:id,name:'仅本方案命中',
     color,stroke:'#ffffff',size:10,label:subject.label,opacity:0.95,click:false,infoHover:'off'}]},
   data:{...data,[id]:rows}};
}

export async function compareSchemes(question,schemes,graph,read){
 const setup=initialChoices(question,graph);
 const results=await Promise.allSettled(schemes.map(s=>{
   return Promise.resolve().then(()=>{
     const {root,choices}=schemeOptions(setup,s);
     return initialPreview(root,graph,setup.text,question,choices,read);
   });
 }));
 const [left,right]=results.map(r=>r.status==='fulfilled'?r.value:null);
 const delta=left&&right?differences(left,right):null;
 return {results,delta};
}

export function choiceChanges(left,right){
 return left.choices.map((choice,i)=>{
   const other=right.choices[i];
   return {path:left.root!==right.root||choice?.key!==other?.key,operation:choice?.operation!==other?.operation};
 });
}
