import assert from 'node:assert/strict';
import {model} from './model.mjs';
const names=model.classDefs.map(c=>c.name);
const relationships=Object.keys(model.relationshipDefs);
export async function ensureNewTables(get){
  const c=await get('businessConfig/getConfig');
  assert.equal(c.dataAdapter,'postgresql');
  const saved=c.dataAdapterConnections.postgresql;
  assert.equal(new URL(saved.url.slice(5)).pathname,'/univ_demo');
  const result=await get('businessConfig/testDataAdapter',{...saved,type:'postgresql'});
  assert(result.kind==='catalog'&&result.schema==='public'&&result.sandboxCapability?.status==='passed'&&result.tables.length);
  assert(!result.tables.some(t=>names.includes(t.name.toLowerCase())));
}
export function unchanged(before,after){
  for(const old of before.classDefs)assert.deepEqual(after.classDefs.find(c=>c.name===old.name),old);
  for(const [id,old] of Object.entries(before.relationshipDefs))assert.deepEqual(after.relationshipDefs[id],old);
  for(const field of ['interfaceDefs','interfaceImplementations','datasetDesc'])assert.deepEqual(after[field],before[field]);
}
function checkClass(m,c,complete){
  if(!m)return;
  assert(m.name===c.name&&m.showName===c.showName&&m.desc===c.desc);
  if(complete)assert.equal(m.attrs.length,c.attrs.length);
  for(const a of m.attrs){
    const expected=c.attrs.find(f=>f.name===a.name);
    assert(expected);
    if(!complete&&a.name==='id'&&a.showName==='id')continue;
    for(const [k,v] of Object.entries(expected))assert.equal(a[k],v,'attribute '+c.name+'.'+a.name+' '+k);
  }
}
async function addClass(get,schema,c){
  const className=c.name;
  const current=schema.classDefs.find(v=>v.name===className);
  checkClass(current,c,false);
  const post=(path,b)=>get('ontology/model/'+path,{className,...b});
  if(!current)await post('object-type/create',{showName:c.showName,classDesc:c.desc,primaryKeyName:'id'});
  for(const f of c.attrs){
    const {name,showName,type,desc:attrDesc,enable,bizzKey:businessKey,primaryKey}=f;
    if(current?.attrs.some(a=>a.name===name&&a.showName===showName))continue;
    const body={name,showName,attrDesc,enable,businessKey,primaryKey};
    if(primaryKey)await post('attribute/update',body);
    else await post('attribute/create',{...body,type});
  }
  const next=await get('admin/getSchema');
  checkClass(next.classDefs.find(v=>v.name===className),c,true);
  return next;
}
export async function register(get,before,stage){
  assert(names.every(n=>!before.classList.includes(n)));
  assert(relationships.every(n=>!before.relationshipDefs[n]));
  let m=await get('admin/getSchema');
  unchanged(before,m);
  await ensureNewTables(get);
  for(const c of model.classDefs){
    stage('create',c.name);
    m=await addClass(get,m,c);
  }
  for(const [relationship,r] of Object.entries(model.relationshipDefs)){
    stage('relate',relationship);
    if(!m.relationshipDefs[relationship])await get('ontology/model/relationship/create',{
      relationship,fromclass:r.fromClass,toclass:r.toClass,desc:r.desc,fromField:r.fromField,toField:r.toField});
    m=await get('admin/getSchema');
    const found=m.relationshipDefs[relationship];
    for(const [k,v] of Object.entries(r))assert.equal(found[k],v);
  }
  unchanged(before,m);
  assert.equal(m.classDefs.length,before.classDefs.length+names.length);
  for(const c of model.classDefs){
    const found=m.classDefs.find(x=>x.name===c.name);
    assert(found);
    checkClass(found,c,true);
  }
  stage('materialize',names.length);
  await ensureNewTables(get);
  const result=await get('ontology/data/materialize',{classNames:names,relationshipNames:[]});
  return {classes:m.classDefs.length,relations:relationships.length,result};
}
