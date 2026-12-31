import {parse} from 'acorn';

// The workbench rewrites each import to a module URL. Keep one named
// declaration per dependency to avoid repeating those URLs in the entry.
export function consolidateStaticImports(source){
  const declarations=parse(source,{ecmaVersion:'latest',sourceType:'module'}).body;
  const groups=new Map();
  for(const node of declarations){
    if(node.type!=='ImportDeclaration'||!node.specifiers.length||node.attributes?.length||
      node.specifiers.some(spec=>spec.type!=='ImportSpecifier'))continue;
    const group=groups.get(node.source.value)??[];
    group.push(node);
    groups.set(node.source.value,group);
  }

  const replacements=new Map();
  for(const group of groups.values()){
    if(group.length<2)continue;
    const [first,...rest]=group;
    const names=group.flatMap(node=>node.specifiers.map(spec=>source.slice(spec.start,spec.end)));
    replacements.set(first,'import{'+names.join(',')+'}from'+source.slice(first.source.start,first.source.end)+';');
    for(const node of rest)replacements.set(node,'');
  }

  let start=0;
  const parts=[];
  for(const node of declarations){
    if(!replacements.has(node))continue;
    parts.push(source.slice(start,node.start),replacements.get(node));
    start=node.end;
  }
  return parts.join('')+source.slice(start);
}
