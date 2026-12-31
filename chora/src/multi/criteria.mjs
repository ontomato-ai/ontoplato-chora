import {parseGroups,validGroup} from './condition-groups.mjs';
export const operators={gt:'大于',ge:'大于等于',lt:'小于',le:'小于等于'};
export const symbols={gt:'＞',ge:'≥',lt:'＜',le:'≤'};
export const aggregations={SUM:'合计',AVG:'平均',MIN:'最低',MAX:'最高'};
const words={不低于:'ge',不少于:'ge',至少:'ge',达到:'ge','>=':'ge','≥':'ge',不高于:'le',不超过:'le',至多:'le','<=':'le','≤':'le',超过:'gt',大于:'gt',高于:'gt','>':'gt',少于:'lt',低于:'lt',小于:'lt','<':'lt'};
const measures={平均:'AVG',均值:'AVG',合计:'SUM',总和:'SUM',最低:'MIN',最小:'MIN',最高:'MAX',最大:'MAX'};
export function splitTerms(text){
 if(typeof text!=='string'||text.length>160||/保存|发布|删除|脚本|权限|不要|不想|忽略|只看|排除|隐藏|筛掉|排名|前[一二三四五六七八九十]|不含|不满足/.test(text))return;
 if(/[（(）)]/.test(text)&&/或|且|同时/.test(text)&&/超过|至少|高于|低于|不超过|大于|小于|不足|[<>≤≥]/.test(text)){
   const g=parseGroups(text);
   const left=splitTerms(g.left.replace(/(?:且|或|同时|并且)$/,''))??[];
   const middle=splitTerms(g.body)??[];
   const right=splitTerms(g.right.replace(/^(?:且|或|同时|并且)/,''))??[];
   const all=[...left,...middle,...right];
   all.group={inner:g.inner,outer:g.outer,start:left.length,count:middle.length};
   if(!validGroup(all.group,all.length)||all.length>4||!left.length&&/\d/.test(g.left)||!right.length&&/\d/.test(g.right))
     throw Error('请明确每个分组条件的指标和阈值。');
   return all;
 }
 const goal=text.normalize('NFKC').replace(/介于(-?\d+(?:\.\d+)?)(万?)(元|米|单|人|%)?(?:到|至|和)(-?\d+(?:\.\d+)?)(万?)(元|米|单|人|%)?(?:之间)?/g,(_,a,x,u,b,y,v)=>'至少'+a+(x||(!u?y:''))+(u||v||'')+'且同指标不超过'+b+y+(v||u||'')).replace(/\s+/g,'').replace(/(?<=\d),(?=\d{3}(?:\D|$))/g,'').replace(/(-?\d+(?:\.\d+)?)(万?)(元|米|单|人|%|度|分钟|小时|次|公里)?(以上|以下)/g,
   (_,n,m,u,k)=>(k==='以上'?'至少':'至多')+n+m+(u??''));
 if(/或/.test(goal)&&(!/任一|满足其一|\d/.test(goal)||/且|同时|以及|并且/.test(goal)))return;
 const re=/((?:最高|最低|[^,。；;、\d<>≥≤])*?)(?:(不低于|不少于|不超过|不高于|至少|至多|达到|超过|少于|高于|大于|低于|小于|>=|<=|≥|≤|>|<)(-?\d+(?:\.\d+)?)(万?)(公里|分钟|小时|元|米|单|人|%|度|次)?|(?:高于|低于)(?:平均值|均值|中位数)|不足|不够|偏高|偏低|过高|过低|高|低|少|贵|多)/gu;
 const found=[...goal.matchAll(re)];
 if(found.length>4||!found.length||/\d|不低|不高|大于|小于|高于|低于|超过|至少|至多|[<>≥≤]/.test(goal.replace(re,'')))return;
 const terms=found.map(([whole,start,word,n,scale,unit])=>{
   const prefix=start.replace(/(?:且|又|并且|关注|突出|重点看|同时|以及|和|但|与|的)+$/u,'');
   const op=words[word],order=op?op.startsWith('g')?'high':'low':/高|贵|多/.test(whole.slice(start.length))?'high':'low';
   return {prefix,order,...op?{op,limit:Number(n)*(scale?10000:1),unit}:/(均值|平均值)$/.test(whole)?{baseline:'mean'}:{}};
 });
 if(terms.some(t=>!t.prefix||t.op&&!Number.isFinite(t.limit))||terms.length===1&&!terms[0].op&&!terms[0].baseline)return;
 if(/客流/.test(goal)&&!terms.some(t=>/客流量?$/.test(t.prefix)))return;
 return terms;
}
export function metricMatch(term,field,keys){
 const {prefix,unit,...rest}=term;
 if(unit){
   const label=field.label.normalize('NFKC');
   if(!label.includes(unit)||unit==='米'&&/公里|厘米|毫米|千米|平方米/.test(label)||unit==='元'&&/万元|亿元/.test(label))return;
 }
 const candidates=[];
 for(const key of keys){
   if(!key)continue;
   if(prefix.endsWith(key)){
     const left=prefix.slice(0,-key.length);
     const agg=Object.keys(measures).find(k=>left.endsWith(k));
     candidates.push({agg:measures[agg],size:key.length+(agg?.length??0)+(field.ownerName&&left.replace(/的$/,'').endsWith(field.ownerName)?field.ownerName.length:0)});
   }
   for(const [word,agg] of Object.entries(measures)){
     if(prefix.endsWith(key+word))candidates.push({agg,size:key.length+word.length});
   }
 }
 const hit=candidates.sort((a,b)=>b.size-a.size)[0];
 if(!hit||!!hit.agg!==!!field.detail)return;
 return {...rest,field:field.name,label:field.label,size:hit.size,...field.link?{link:{...field.link,...hit.agg?{op:hit.agg}:{}}}:{}};
}
export function validCondition(c){
 return ['high','low'].includes(c.order)&&Object.keys(c).every(k=>['field','order','op','limit','baseline'].includes(k))&&
   ('op' in c||'limit' in c?Object.hasOwn(operators,c.op)&&Number.isFinite(c.limit)&&!('baseline' in c)&&
     c.order===(c.op[0]==='g'?'high':'low'):!('baseline' in c)||c.baseline==='mean');
}
