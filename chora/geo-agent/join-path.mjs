// Bounded chain of distinct sources. Individual edge schemas are checked by checkJoin.
export function joinPath(layer){
 const path=[],seen=new Set(layer.type?[layer.type]:[]);
 let cursor=layer;
 while(Object.hasOwn(cursor,'join')){
   cursor=cursor.join;
   if(!cursor||typeof cursor!=='object'||path.length>=3||seen.has(cursor.type))
     throw Error('请核对关联路径，最多三跳且来源不能重复');
   if(cursor.type)seen.add(cursor.type);
   path.push(cursor);
 }
 return path;
}
