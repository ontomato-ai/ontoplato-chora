// Export only established field ownership and primary-key relations. Never export a dashboard or its records.
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';

export function extractBindings(definition){
  const sources=definition.sources.filter(s=>s.kind==='ontology'&&s.type&&s.key);
  const match=id=>sources.find(s=>s.id===id);
  assert.equal(new Set(sources.map(s=>s.type)).size,sources.length,'Ambiguous object mapping');
  const relations=[];
  for(const r of definition.relations){
    if(r.kind!=='key')continue;
    const a=match(r.from),b=match(r.to);
    if(!a||!b)continue;
    const left={type:a.type,field:r.left},right={type:b.type,field:r.right};
    if(a.key===r.left)relations.push({parent:left,child:right});
    else if(b.key===r.right)relations.push({parent:right,child:left});
  }
  const predicates=[];
  for(const layer of definition.layers??[]){
    const type=match(layer.source)?.type;
    const values=definition.enums?.[type]?.[layer.where];
    if(!type || !Array.isArray(values) || !values.includes(layer.equals))continue;
    predicates.push({type,field:layer.where,title:layer.name,equals:layer.equals,values});
  }
  return {predicates,sources:sources.map(({type,key,name,x,y,time,requiresTimestamp})=>({type,key,name,x,y,time,requiresTimestamp})),relations};
}

export async function exportBindings(domain,definition){
  assert.match(domain,/^[a-zA-Z0-9_-]+$/);
  const root=new URL('../../OntoPlato/ontomato/packages/workbench-server/resources/runtime-skills/compose-analysis/bindings/',import.meta.url);
  const binding=extractBindings(definition);
  // Maps may supply object bindings but never replace the separately reviewed business glossary.
  const out=new URL(domain+'.json',root);
  try {
    const existing=JSON.parse(await readFile(out,'utf8'));
    if(Object.hasOwn(existing,'semantics'))binding.semantics=existing.semantics;
  } catch(error) {
    if(error.code!=='ENOENT')throw error;
  }
  await mkdir(root,{recursive:true});
  await writeFile(out,JSON.stringify(binding,null,2)+'\n',{mode:0o644});
  console.log({sources:binding.sources.length,relations:binding.relations.length});
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const [domain,path]=process.argv.slice(2);
  await exportBindings(domain,JSON.parse(await readFile(path,'utf8')));
}
