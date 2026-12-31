// Groups reference the original criterion order, never executable expressions.
export function parseGroups(text){
 const goal=text.normalize('NFKC').replace(/\s+/g,'');
 if(!/[()]/.test(goal))return;
 const group=goal.match(/^([^()]*?)\(([^()]+)\)([^()]*)$/u);
 if(!group)throw Error('请使用一组括号，明确内外条件。');
 const [,left,body,right]=group;
 const inner=/或/.test(body)?'any':'all';
 const outside=left+right;
 if(/或/.test(outside)&&/且|同时|并且/.test(outside)||/或/.test(body)&&/且|同时/.test(body))
   throw Error('请分开写明同时满足和任选其一。');
 const outer=/或/.test(outside)?'any':'all';
 if(!/(或|且|并且|同时)$/.test(left)&&!/^(或|且|并且|同时)/.test(right))
   throw Error('括号前后需说明“且”或“或”。');
 return {inner,outer,left,body,right};
}
export function validGroup(g,length){
 return g&&typeof g==='object'&&Object.keys(g).length===4&&['all','any'].includes(g.inner)&&['all','any'].includes(g.outer)&&
   Number.isInteger(g.start)&&Number.isInteger(g.count)&&g.start>=0&&g.count>=2&&g.count<length&&g.start+g.count<=length;
}
function evaluate(values,logic){
 return logic==='any'?values.some(Boolean):values.every(Boolean);
}
export function meets(values,logic){
 if(!validGroup(logic,values.length))return evaluate(values,logic);
 const grouped=values.slice(logic.start,logic.start+logic.count);
 return evaluate([...values.slice(0,logic.start),evaluate(grouped,logic.inner),...values.slice(logic.start+logic.count)],logic.outer);
}
export function displayConditions(labels,logic){
 const join=op=>op==='any'?' 或 ':' 且 ';
 if(!validGroup(logic,labels.length))return labels.join(join(logic));
 const copy=[...labels];
 const inside=copy.splice(logic.start,logic.count);
 copy.splice(logic.start,0,'（'+inside.join(join(logic.inner))+'）');
 return copy.join(join(logic.outer));
}
export function conditionLogic(text,terms){
 if(terms?.group)return {logic:terms.group};
 return /或|任一/.test(text)?{logic:'any'}:{};
}
