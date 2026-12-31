// Match a complete display request. Extra clauses belong to the normal planner.
const numeric=/^(?:decimal|number|numeric|float|double|real|long|int(?:eger)?|bigint|smallint)$/i;
const norm=s=>s.normalize('NFKC').replaceAll('模拟','').replace(/\s/g,'');
const titleOf=s=>s.split('(')[0];
export function viewText(question){
 const text=norm(question).replace(/^请(?:帮我)?|^帮我/,'').replace(/[。！!]$/,'').replace(/(?:[，,。](?:按原值|一格一柱|按原值一格一柱|点柱子看单量|直接出图就好|只出图|仅预览))+$/u,'');
 if(!text||text.length>120||/保存|发布|统计|分析|排名|筛选|最高|最低|汇总|比较|只看|不要|忽略|计算|选址|范围内|按区|增强|修改|更新|随机/.test(text))return;
 const a=/^(?:把|将)?([\p{L}\d]+?)(?:直接|快速)?(?:画成|显示为|展示为)(三维柱状|立体柱状|3D柱状|点位|散点)(?:地图|图)$/iu.exec(text);
 const b=/^用(三维柱状|立体柱状|3D柱状|点位|散点)(?:地图|图)(?:直接)?展示([\p{L}\d]+?)$/iu.exec(text);
 if(!a&&!b)return;
 return {subject:(a?a[1]:b[2]).replace('每个',''),column:(a?a[2]:b[1]).includes('柱')};
}
function measures(fields,word){
 return fields.filter(f=>{
   if(!numeric.test(f.type)||f.primaryKey)return false;
   const label=norm(f.label),name=titleOf(label);
   const day=/\/日\)/.test(label);
   return word===name||day&&[name+'量','每日'+name,'每日'+name+'量'].includes(word);
 });
}
function areaBinding(prefix,s,b){
 const links=b.relations.filter(r=>r.child.type===s.type&&!r.via);
 const candidates=links.flatMap(({parent,child})=>{
   const owner=b.sources.find(t=>t.type===parent.type);
   if(!owner||!prefix.endsWith(norm(owner.name))||owner.key!==parent.field)return [];
   const labels=b.fields[owner.type].filter(f=>f.label==='名称');
   return labels.length===1?[{owner,child:child.field,label:labels[0].name,prefix}]:[];
 });
 return candidates.length===1?candidates[0]:null;
}
export function bindView(intent,b){
 const options=[];
 for(const s of b.sources){
   if(!s.x||!s.y)continue;
   const parts=intent.subject.split(norm(s.name));
   if(parts.length!==2)continue;
   const [prefix,suffix]=parts;
   const area=prefix?areaBinding(prefix,s,b):null;
   if(prefix&&!area)continue;
   const field=suffix.replace(/^的/,'');
   const candidates=intent.column?measures(b.fields[s.type],field):[];
   if(intent.column?candidates.length!==1:!!suffix)continue;
   options.push({s,area,field,value:candidates[0]});
 }
 return options.length===1?options[0]:null;
}
export function directPlan(binding,loaded,parents){
 let scope;
 const {s,area,field,value}=binding,rows=loaded.data[s.type];
 if(!rows?.length||loaded.warnings.length)throw Error('点位为空或不完整，请检查来源和坐标。');
 if(area){
   const match=parents?.data[area.owner.type]?.filter(r=>typeof r[area.label]==='string'&&norm(r[area.label])===area.prefix);
   if(match?.length!==1||!rows.every(r=>r[area.child]!=null&&r[area.child]===match[0][area.owner.key]))
     throw Error('无法证明全部点位属于所选区域，请先核对范围。');
   scope={where:area.child,equals:match[0][area.owner.key]};
 }
 if(value&&!rows.every(r=>Number.isFinite(r[value.name])&&r[value.name]>=0))
   throw Error('柱高需要完整、非负的原始数值，请核对字段。');
 // Scoped columns use the same app defaults and complete detail fields as create.
 if(value&&scope){
   const unit=value.label.match(/[（(].*$/u)?.[0]??'';
   const stem=value.name.split('_')[0];
   const id=/^[a-zA-Z][a-zA-Z0-9]{0,39}$/.test(stem)?stem+'Columns':'columns';
   return {title:area.prefix+s.name+field,sources:[s.type],app:{},nodes:[],
     layers:[{id,type:'Column',source:s.type,name:field+unit,measure:value.name,...scope,opacity:0.9}]};
 }
 const name=Object.hasOwn(loaded.sources[0].display.labels,'name')?'name':s.key;
 const info=[{field:name,label:name===s.key?'编号':'名称'}];
 if(value)info.push({field:value.name,label:value.label,format:'number'});
 const label=value?value.label:s.name;
 const layer={source:s.type,name:label,infoTitle:name,infoFields:JSON.stringify(info),
   ...value?{type:'Column',measure:value.name,radius:30,height:2}:{type:'Point'}};
 return {title:[area?.prefix,s.name,value?.label].filter(Boolean).join(' · '),sources:[s.type],
   maps:[{id:'map',source:s.type,background:'positron',pitch:value?45:0}],layers:[layer],nodes:[]};
}
