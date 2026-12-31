// Coverage v1. Coordinates and costs stay in the authorized rows, never in the projection.
const number=x=>typeof x==='number'&&Number.isFinite(x);
const point=p=>Array.isArray(p)&&number(p[0])&&number(p[1])&&Math.abs(p[0])<=180&&Math.abs(p[1])<=85;
const valid=x=>typeof x==='string'&&x.trim()&&x.length<=128;
const fail=()=>{throw Error('覆盖参数不完整或口径不一致，请核对来源、起点和距离字段。')};
export function reachSource(plan){
 const s=plan.sources[0],labels=s?.display?.labels;
 return plan.sources.length===1&&s.kind==='ontology'&&s.key&&s.x&&s.y&&
   ['reach_v1','category','name','cost_0'].every(k=>Object.hasOwn(labels??{},k))&&
   plan.layers.length===1&&plan.layers[0].source===s.id&&plan.layers[0].visible!==false&&
   plan.layers[0].type==='Point'&&!plan.analysisRecipe?s:null;
}
export function checkReach(q){
 if(!q||Object.keys(q).some(k=>!['origins','limit','category','part'].includes(k))||
    !Array.isArray(q.origins)||!q.origins.length||q.origins.length>2||new Set(q.origins).size!==q.origins.length||
    !q.origins.every(valid)||!number(q.limit)||q.limit<=0||!Number.isInteger(q.limit)||
    !['all','shared','outside','added'].includes(q.part)||!(q.category===''||valid(q.category)))fail();
 return q;
}
function unpack(row,s){
 let raw;
 try{raw=JSON.parse(row.reach_v1)}catch{fail()}
 if(!Array.isArray(raw)||raw[0]!==1||!['m','min'].includes(raw[1]))fail();
 const [,unit,sites,ring]=raw,xy=[row[s.x],row[s.y]];
 if(!point(xy)||!valid(row.name)||!valid(row.category)||!Array.isArray(ring)||!ring.every(point)||
    !Array.isArray(sites)||!sites.length||sites.length>32)fail();
 const options=sites.map((site,i)=>{
   if(!Array.isArray(site))fail();
   const [name,x,y,access,line]=site,cost=row['cost_'+i];
   if(!valid(name)||!point([x,y])||!Array.isArray(line)||!line.every(point)||
      !(cost===null||number(cost)&&cost>=0)||cost!==null&&(!number(access)||access<0)||
      unit==='min'&&cost!==null&&cost<=30&&line.length<1)fail();
   return {name,xy:[x,y],access,cost,line};
 });
 return {id:row[s.key],name:row.name,category:row.category,unit,options,ring,xy};
}
export function coverageInput(state){
 const s=reachSource(state.p);
 if(!s||state.errors[s.id]||state.loading[s.id])return;
 const rows=state.views.value[state.p.layers[0].id]?.rows??[];
 if(!rows.length)return;
 const items=rows.map(r=>unpack(r,s));
 const signature=r=>JSON.stringify([r.unit,r.options.map(a=>[a.name,a.xy])]);
 const first=signature(items[0]);
 if(items.some(r=>signature(r)!==first))fail();
 const {unit,options}=items[0],names=options.map(a=>a.name);
 if(new Set(names).size!==names.length)fail();
 const categories=[...new Set(items.map(r=>r.category))].sort();
 const initial={origins:names.slice(0,2),limit:unit==='m'?800:15,category:'',part:'all'};
 return {items,unit,names,options,categories,initial};
}
export function compareReach(data,input){
 const q=checkReach(input),ids=q.origins.map(v=>data.names.indexOf(v));
 if(ids.includes(-1)||q.limit>(data.unit==='m'?5000:30)||q.category&&!data.categories.includes(q.category)||
   ids.length===1&&['shared','added'].includes(q.part))fail();
 const groups={all:[],outside:[],shared:[],added:[],unknown:[]};
 const stats=data.names.map(()=>0);
 for(const item of data.items){
   if(q.category&&q.category!==item.category)continue;
   const inside=item.options.map(({cost},i)=>{
     const hit=cost!==null&&cost<=q.limit;
     if(hit)stats[i]++;
     return hit;
   });
   const hits=ids.filter(i=>inside[i]),known=ids.every(i=>item.options[i].cost!==null);
   const cost=Math.min(...ids.map(i=>item.options[i].cost??Infinity));
   const row={...item,hits,cost};
   if(!known)groups.unknown.push(row);
   if(hits.length)groups.all.push(row);
   else if(known)groups.outside.push(row);
   if(hits.length===2)groups.shared.push(row);
   if(known&&hits.length===1&&hits[0]===ids[1])groups.added.push(row);
 }
 const shown=groups[q.part].toSorted((a,b)=>a.cost-b.cost);
 return {groups,stats,shown,ids,q};
}
// Keep the original question for history. Parse only supported, unambiguous constraints.
const negation=/不|无须|无需|禁止|(?<!类)别|排除|去掉|剔除/;
const inquiry=/[?？]|吗|是否|多少|几家|几处|怎么|怎样|建议|假设|能不能|可不可以|为什么|如果|假如|为何|能否|请问|会不会|有哪些/;
const costTerm=/\d+(?:\.\d+)?\s*(?:公里|千米|米|分钟)/;
function positiveRequest(data,text){
 if(/无须|无需|禁止/.test(text))return;
 if(!negation.test(text))return text;
 if(inquiry.test(text)||/不只|不仅|不光|无须|无需|禁止/.test(text))return;
 const keep=[],excluded=[];
 let fixedCost=false,fixedSites=false,fixedCategory=false;
 const replacedCosts=[];
 for(let clause of text.split(/[,。;]/).map(s=>s.trim()).filter(Boolean)){
   if(!negation.test(clause)){keep.push(clause);continue}
   if(/^(?:先|暂时)?(?:别|不要|不用|不)(?:保存|发布)$/.test(clause))continue;
   if(/^(?:步行时间|时间|距离|半径|范围)(?:先)?(?:不变|别动|不改|保持不变)$/.test(clause)){fixedCost=true;continue}
   if(/^(?:起点|两站|站点)(?:先)?(?:不变|别动|不改|保持不变)$/.test(clause)){fixedSites=true;continue}
   if(/^(?:类别|类型)(?:先)?(?:不变|别动|不改|保持不变)$/.test(clause)){fixedCategory=true;continue}
   if(/^(?:先)?(?:不要|不用|不看)\d+(?:\.\d+)?(?:米|分钟|公里)了?$/.test(clause)){replacedCosts.push(clause.match(costTerm)[0]);continue}
   clause=clause.replace(/^(?:[\u4e00-\u9fff]{0,16}?)?(?:不想|不愿意|不能|不方便)(?:多走路|走太远(?:的路)?|走远路|走那么远|走太久|绕路|绕远路|走远|走很远)(?:了)?(?:就)?/u,
     prefix=>/不.*不|别|只看|修改|改成|改为|缩短|调整|排除/.test(prefix)?prefix:'');
   clause=clause.replace(/^(?:步行时间|步行|时间|距离|半径|范围)?(?:控制在)?不超过(?=\d)/,'调整为');
   if(!negation.test(clause)){if(clause)keep.push(clause);continue}
   const omit=clause.match(/^(?:先|暂时)?(?:不看|不要看|别看|不要|不考虑|不显示|排除|去掉|剔除)(.+?)了?$/)?.[1]
     ??clause.match(/^(.+?)(?:先|暂时)?(?:不看|不要看|别看|不考虑|不显示)了?$/)?.[1];
   if(!omit)return;
   const categories=omit.split(/和|以及|、/);
   if(categories.some(c=>!data.categories.includes(c)))return;
   excluded.push(...categories);
 }
 const request=keep.join(',');
 if(!request||negation.test(request)||fixedCost&&costTerm.test(request)||replacedCosts.length&&(!costTerm.test(request)||replacedCosts.includes(request.match(costTerm)[0])))return;
 if(fixedSites&&data.names.some(n=>request.includes(n)))return;
 if(fixedCategory&&(/全部类别|全部类型|所有类别|所有类型/.test(request)||data.categories.some(c=>request.includes(c))))return;
 if(excluded.length&&(/全部类别|所有类别|全部类型|所有类型/.test(request)||!/只留|只保留|只看|换成|改成|仅看|只显示/.test(request)||
    !data.categories.some(c=>request.includes(c))||excluded.some(c=>request.includes(c))))return;
 return request;
}
// Ambiguous edit requests must not fall through to the general editing agent.
export function unclearReachEdit(data,text){
 if(typeof text!=='string'||!negation.test(text)||inquiry.test(text)||/新建|生成|分析一下/.test(text))return false;
 const target=/时间|分钟|公里|米|半径|起点|两站|覆盖|类别|范围/.test(text)||data.categories.some(c=>text.includes(c));
 return target&&/只看|仅看|只留|只保留|改成|改为|别改|别动|缩短|放大|调整|换成|切换|不看|不要|排除|剔除|不超过|别看|不显示|不考虑/.test(text);
}
export function reachCommand(data,current,text){
 if(!data||typeof text!=='string'||text.length>120||/取消|撤销|删除|如果|假如|为何|为什么|能否|导出|权限|忽略|新建|生成/.test(text))return;
 const q={...current};
 const normalized=text.normalize('NFKC').replace(/写字楼/g,data.categories.includes('办公楼')?'办公楼':'写字楼').replace(/小区/g,data.categories.includes('住宅')?'住宅':'小区').replace(/八百米/g,'800米').replace(/五百米/g,'500米').replace(/一千米|一公里/g,'1000米').replace(/十五分钟/g,'15分钟').replace(/二十分钟/g,'20分钟').replace(/十分钟/g,'10分钟');
 const v=positiveRequest(data,normalized);
 if(!v||/保存|发布/.test(v))return;
 if(/^(?:请)?重置覆盖(?:范围|分析)?[。！!]?$/u.test(v))return data.initial;
 const costs=[...v.matchAll(/(\d+(?:\.\d+)?)\s*(公里|千米|米|分钟)/g)];
 const labels=data.names.toSorted((a,b)=>b.length-a.length);
 let rest=v;
 const found=[];
 for(const name of labels){
   const index=rest.indexOf(name);
   if(index<0)continue;
   found.push({index,name});rest=rest.replaceAll(name,' '.repeat(name.length));
 }
 const names=found.sort((a,b)=>a.index-b.index).map(a=>a.name);
 const cats=data.categories.filter(c=>v.includes(c));
 if(/(?:只看|只留|只保留|仅看|只显示)[^，。]{1,10}/.test(v)&&!cats.length&&!names.length&&!/覆盖|交集|重合|重叠|都能到|都能走到|范围外|圈外|共有|新增/.test(v))return;
 if(names.length>2||costs.length>1||cats.length>1||!/只留|只保留|换到|换成|改成|改为|改到|调到|缩短到|缩小到|延长到|放大到|放宽|缩到|扩大|收紧|调整|切到|切换|只看|仅看|只显示|对比|比较|显示|再加|恢复/.test(v))return;
 const part=/重叠|交集|重合|共有|共同覆盖|都能到|都能走到/.test(v)?'shared':/圈外|未覆盖|范围外/.test(v)?'outside':/新增覆盖|多覆盖|第二站新增/.test(v)?'added':'all';
 if(!names.length&&!cats.length&&!costs.length&&part==='all'&&!/全部类别|所有类别|所有类型|全部类型|全部覆盖/.test(v))return;
 if(costs.length){
   const [,n,u]=costs[0];
   if((u==='分钟')!==(data.unit==='min'))return;
   q.limit=Number(n)*(/公里|千米/.test(u)?1000:1);
 }
 if(names.length)q.origins=names.length===1&&/再加/.test(v)?[q.origins[0],...names]:names;
 if(cats.length||/全部类别|所有类别|所有类型|全部类型/.test(v))q.category=cats[0]??'';
 q.part=part;
 return q;
}
