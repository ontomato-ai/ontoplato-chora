// Only generated aggregate suffixes have a sequence number.
export function metricTitle(name){
 if(typeof name!=='string')return name;
 const match=name.match(/^(.+?) · (最高|最低|平均|合计|总和|计数) \d+(?: · (平均值|各组最高值|各组最低值|合计|最大值|最小值))?$/u);
 if(!match)return name;
 const [,field,op,outer]=match;
 const label=['合计','总和','计数'].includes(op)?field+op:op+field;
 if(!outer)return label;
 if(outer.startsWith('各组'))return label+'排名（按'+outer.slice(2)+'）';
 return '各点'+label+'的'+outer;
}
