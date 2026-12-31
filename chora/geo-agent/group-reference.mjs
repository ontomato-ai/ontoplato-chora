export function groupReference(label,clause){
 if(/^(这个|该|这种|上述|前面这个)$/.test(label)&&/(?:分类|分组)/.test(clause))
   return {kind:'group',name:'前述分类',reference:true};
}
export function resolveGroup(rule,text,loaded){
 if(rule.group?.reference)return {...rule,group:resolveGroup(rule.group,text,loaded)};
 if(!rule.reference)return rule;
 const prefix=text.split(/(?:按|根据)(?:这个|该|这种|上述|前面这个)(?:分类|分组)/)[0];
 const matches=[];
 for(const s of loaded.sources){
   for(const field of Object.keys(s.display?.labels??{})){
     if([s.key,s.x,s.y,s.time].includes(field))continue;
     const values=new Set((loaded.data[s.id]??[]).map(row=>row[field]).filter(v=>typeof v==='string'&&v.trim()&&prefix.includes(v)));
     if(values.size>=2)matches.push({kind:'group',name:rule.name,fields:[field],type:s.type});
   }
 }
 if(matches.length!==1)throw Error('无法唯一确定前述分类，请说明按哪个字段分组。');
 return matches[0];
}
