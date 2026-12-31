import {discoverBindings} from './bindings.mjs';
const numeric=/^(?:decimal|number|numeric|float|double|real|long|int(?:eger)?|bigint|smallint)$/i;
const character=/^(?:varchar|char|string|text)$/i;
const family=v=>numeric.test(v)?'number':character.test(v)?'text':v?.toLowerCase();
const pair=(a,b)=>JSON.stringify([a,b].sort());
export function checkedRelations(schema,profile,sources,warnings){
 const types=sources.map(s=>s.type);
 const classes=schema.classes.filter(c=>types.includes(c.className));
 const relationships=schema.relationships.filter(r=>types.includes(r.fromclass)&&types.includes(r.toclass));
 const field=(t,k)=>classes.find(c=>c.className===t)?.attrs.find(a=>a.name===k);
 // The same contract as the host's real-time app builder. An explicit graph edge or
 // junction supersedes legacy declarations and cannot be reduced to an equality.
 const discovered=discoverBindings({classes,relationships},types,{sources:[],relations:profile.relations});
 const groups=new Map();
 for(const {parent:a,child:b} of discovered.relations){
   const key=pair(a.type,b.type);
   const edges=groups.get(key)??[];
   const registered=profile.relations.find(r=>r.parent.type===a.type&&r.child.type===b.type&&
     r.parent.field===a.field&&r.child.field===b.field);
   edges.push({parent:a,child:b,...registered?.via?{via:registered.via}:{}});
   groups.set(key,edges);
 }
 const verified=[];
 for(const edges of groups.values()){
   const {parent:a,child:b}=edges[0];
   const left=family(field(a.type,a.field)?.type),right=family(field(b.type,b.field)?.type);
   if(edges.length!==1||a.type===b.type||!left||!right||left!==right){
     warnings.push(a.type+' 与 '+b.type+' 关联列歧义或键类型不一致，未自动连接');
     continue;
   }
   verified.push(edges[0]);
 }
 const declarations=profile.relations.filter(r=>types.includes(r.parent.type)&&types.includes(r.child.type))
   .map(r=>({fromclass:r.child.type,toclass:r.parent.type}));
 for(const r of [...relationships,...declarations]){
   if(!groups.has(pair(r.fromclass,r.toclass)))warnings.push(r.fromclass+' 与 '+r.toclass+' 缺少可核验的主外键，未自动连接');
 }
 return verified;
}
