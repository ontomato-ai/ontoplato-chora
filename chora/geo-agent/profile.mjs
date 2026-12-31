import {readFile,stat} from 'node:fs/promises';
import {join} from 'node:path';
import {z} from 'zod';
import {readBoundaries} from '../src/region-analysis.mjs';

const name=z.string().trim().min(1);
const words=z.array(name).min(1);
const glossary=z.record(name,words);
const source=z.strictObject({
 type:name,key:name,name:name.optional(),x:name.optional(),y:name.optional(),geometry:name.optional(),
 time:name.optional(),requiresTimestamp:z.boolean().optional(),categories:z.record(name,name).optional()
});
const endpoint=z.strictObject({type:name,field:name});
const schema=z.strictObject({
 domainId:name,sources:z.array(source).default([]),
 relations:z.array(z.strictObject({parent:endpoint,child:endpoint,via:name.optional()})).default([]),
 predicates:z.array(z.strictObject({type:name,field:name,title:name,equals:name,values:words,terms:words.optional()})).default([]),
 independent:z.array(z.strictObject({type:name,via:name,time:name,name})).default([]),
 focus:z.strictObject({anchor:name,terms:glossary,dates:glossary.optional(),technicalFields:glossary.optional(),
   detailTerms:words.optional(),audiences:words.optional()}).optional(),
 requirements:z.array(z.strictObject({kind:z.enum(['group','track','SUM','AVG','MIN','MAX']),name,terms:words,fields:words,
   type:name.optional()})).default([]),
 legacyZones:z.unknown().optional()
});

export function profile(raw){
 const parsed=schema.safeParse(raw);
 if(!parsed.success)throw Error('域配置格式无效，请检查 '+parsed.error.issues[0].path.join('.'));
 const {legacyZones,...b}=parsed.data;
 const types=new Map(b.sources.map(s=>[s.type,s.key]));
 const known=t=>types.has(t);
 if(types.size!==b.sources.length||b.sources.some(s=>!!s.x!==!!s.y||s.x&&s.geometry||s.x&&s.x===s.y))
   throw Error('域配置来源重复或位置映射不完整');
 if(b.relations.some(r=>types.get(r.parent.type)!==r.parent.field||!known(r.child.type)||r.via&&!known(r.via))||
    b.independent.some(r=>!known(r.type)||!known(r.via)))throw Error('域配置关联缺少已登记的来源或主键');
 if(b.predicates.some(r=>!known(r.type)||!r.values.includes(r.equals)))throw Error('域条件缺少来源或枚举值');
 if(b.focus&&(!b.focus.terms[b.focus.anchor]||
    [b.focus.terms,b.focus.dates,b.focus.technicalFields].some(g=>Object.keys(g??{}).some(t=>!known(t)))))
   throw Error('域词表缺少登记来源');
 const zones=legacyZones===undefined?[]:readBoundaries(legacyZones).features.map(f=>({
   id:f.id,name:f.properties.name,geometry:f.geometry
 }));
 return {...b,areas:zones,zones:!!zones.length};
}

// The runtime mounts only the selected, immutable versions under /skills/<name>.
// A user file in the session workspace is never a source of domain bindings.
export async function readProfile(root,api){
 let content;
 try{content=await readFile(join(root,'..','chora-profile','profile.json'),'utf8')}
 catch(e){
   if(e.code==='ENOENT'){
     const mounted=await stat(join(root,'..','chora-profile')).catch(err=>{
       if(err.code!=='ENOENT')throw err;
       return null;
     });
     if(!mounted)return {sources:[],relations:[],predicates:[],areas:[],zones:false};
   }
   throw Error('无法读取已挂载的域配置');
 }
 const current=await api('/api/data-query/user/getCur');
 let value;
 try{value=JSON.parse(content)}catch{throw Error('域配置 JSON 无效')}
 if(current.data?.domainId==null||String(current.data.domainId)!==value?.domainId)
   throw Error('域配置与当前执行身份不一致，停止读取');
 return profile(value);
}
