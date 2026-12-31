export const chartTypes={ChoraBar:'柱状图',ChoraPie:'饼图',ChoraCategory:'分类排行'};
export const marks={horizontal:'横向条形图',dot:'点图',lollipop:'棒棒糖图'};
export const chartChoices={...chartTypes,...marks};
const aliases={柱状图:'ChoraBar',柱形图:'ChoraBar',饼图:'ChoraPie',饼状图:'ChoraPie',分类排行:'ChoraCategory',排行榜:'ChoraCategory',排行:'ChoraCategory'};
const digits=['零','一','二','三','四','五','六','七','八','九','十'];
export const compatible=type=>Object.hasOwn(chartTypes,type);
export function checkLimit(kind,cfg){
 if(cfg.mark!==undefined&&(kind!=='ChoraBar'||typeof cfg.mark!=='string'||!Object.hasOwn(marks,cfg.mark)))throw Error('请选择可用的分类图表样式。');
 if(cfg.displayLimit!==undefined&&(!compatible(kind)||!Number.isSafeInteger(cfg.displayLimit)||cfg.displayLimit<=0))
   throw Error('只有分类图表可以设置展示名次，请输入正整数。');
}
export function chartCommand(node,text){
 if(!compatible(node.component))return false;
 const change=/^(?:图表类型)?(?:切换为|切换成|切换到|换成|改成|改为|转成|变成|用)(柱状图|柱形图|饼图|饼状图|分类排行|排行榜|排行|横向条形图|条形图|点图|棒棒糖图)$/.exec(text);
 if(change){
   const label=change[1]==='条形图'?'横向条形图':change[1];
   const mark=Object.keys(marks).find(k=>marks[k]===label);
   node.component=mark?'ChoraBar':aliases[label];
   if(mark)node.config.mark=mark;else delete node.config.mark;
   return true;
 }
 if(/^(?:显示全部|展示全部|恢复全部|取消排名限制)$/.test(text)){
   delete node.config.displayLimit;return true;
 }
 const match=/^(?:只)?(?:看|显示|展示|保留|取)前(\d+|[一二三四五六七八九十])(?:名|项|个|条)?$/.exec(text);
 if(!match)return false;
 node.config.displayLimit=digits.includes(match[1])?digits.indexOf(match[1]):Number(match[1]);
 checkLimit(node.component,node.config);
 return true;
}
export const visibleGroups=(rows,cfg)=>cfg.displayLimit?rows.slice(0,cfg.displayLimit):rows;
export function withoutChartStyle(plan){
 return {...plan,nodes:plan.nodes.map(n=>{
   if(!compatible(n.component))return n;
   const {palette,displayLimit,mark,...config}=n.config;
   return {...n,component:'ChoraBar',config};
 })};
}
