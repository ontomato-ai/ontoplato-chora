const normalize=value=>value.normalize('NFKC').toLowerCase().replace(/\s+/g,'')
 .replaceAll('公交车站','公交站').replaceAll('站点','站').replaceAll('出入口','进出口');
export function matchDirectory(raw,directory){
 const text=normalize(raw);
 const parts=text.split(/再把|把|加入|加进来|加上|也放进|放进来|补充|接入|也纳入|叠加|一起看|对照|周围|周边|范围内|半径|距离|最近的?|每个|每座|每家|各个|里面|内有|有多少|多少|几个|几家|哪些|统计|有|的|和|与|[，。？！、,?!]|\d+(?:\.\d+)?(?:公里|千米|米)内?/);
 const matches=directory.map(([id,name])=>{
   const label=normalize(name);
   if(!label)return;
   if(text.includes(label))return {id,name,cue:label,rank:2};
   // A shortened name must be an actual phrase in the request, not a shared character.
   const cue=parts.filter(s=>s.length>=2&&label.includes(s)).sort((a,b)=>b.length-a.length)[0];
   if(cue)return {id,name,cue,rank:label.endsWith(cue)?1:0};
 }).filter(Boolean);
 return matches.filter(x=>!matches.some(y=>(y.cue.length>x.cue.length&&y.cue.includes(x.cue))||(x.cue===y.cue&&y.rank>x.rank)));
}
const ops={至少:'gte',不少于:'gte',超过:'gt',多于:'gt',至多:'lte',不超过:'lte',少于:'lt',不足:'lt',等于:'eq'};
export function countRule(text){
 const m=text.match(/(?:只看|仅看|只保留|筛出|仅保留)(?:关联数量|关联数|匹配数量|匹配数)(.*)$/);
 if(!m)return;
 const terms=m[1].replace(/(?:的)?(?:记录|对象|结果)?[。？?]?$/,'').split(/并且|而且|且/);
 const all=terms.map(term=>{
   const pair=term.trim().match(/^(至少|不少于|超过|多于|至多|不超过|少于|不足|等于)\s*(\d+)(?:个|条|家)?$/);
   if(!pair||!Number.isSafeInteger(Number(pair[2])))return;
   return {field:'matchCount',op:ops[pair[1]],value:Number(pair[2])};
 });
 if(all.some(t=>!t))return {kind:'clarify',message:'请明确关联数量的整数条件，多个条件用“且”连接。'};
 return {kind:'source',text,rule:all.length===1?all[0]:{all},label:m[0]};
}
