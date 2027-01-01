import {resolveSpec,materialize} from '../../geo-agent/personal-map.mjs';
import {describe} from '../../portable/new-map.mjs';
import {digest} from '../../portable/resource-key.mjs';
import {identity} from '../../portable/current-user.mjs';
import {detectFields,mappedRows} from '../../src/multi/scene-fields.mjs';
import {fromDesign} from '../../src/multi/scene-data.mjs';

export const root='chora-scenes-v2/';
const key=()=>crypto.randomUUID().replaceAll('-','');
function fingerprint(rows,source){
  const ordered=rows.map(r=>JSON.stringify(r,Object.keys(r).sort())).sort();
  return digest(JSON.stringify([source.type,ordered]));
}
export async function bindDesign({plan,data}){
  const sources=plan.sources.filter(s=>s.kind==='ontology'&&s.x&&s.y);
  if(sources.length!==1)throw Error('请选择一个包含经纬度的对象来源。');
  const [source]=sources,layer=plan.layers.find(l=>l.source===source.id);
  const fields=detectFields(source.display.labels,layer?.voyage?.samples);
  return {type:source.type,x:source.x,y:source.y,fields,hash:await fingerprint(data[source.id],source),
    gapMs:layer?.voyage?.gapMs};
}
export async function hydrate(api,binding){
  const {type,x,y,fields,hash,gapMs}=binding;
  if(typeof type!=='string'||!type||!x||!y||gapMs!=null&&(!Number.isSafeInteger(gapMs)||gapMs<=0))throw Error('来源绑定错误');
  const spec=await resolveSpec(api,{kind:'ontology',type,x,y});
  if(spec.type!==type)throw Error('本体来源不一致');
  const {plan,data}=await materialize(api,spec,type);
  const source=plan.sources[0],rows=data.sites;
  if(hash&&await fingerprint(rows,source)!==hash)throw Error('本体内容、筛选范围或读取权限发生变化，请重新生成。');
  const meta=await describe(api,type);
  source.name=meta.classDesc?.split('\n')[0]||type;
  data.sites=mappedRows(rows,fields,source.display.labels);
  if(fields.samples)plan.layers[0].voyage={samples:'samples',gapMs};
  const scene=fromDesign({plan,data});
  return {...scene,binding:{...binding,hash:hash||await fingerprint(rows,source)},labels:source.display.labels,selection:'本体字段映射'};
}
export async function revisionList(api,files){
  const owner=await identity(api),list=[],seen=new Set();
  let cursor;
  do{
    const page=await files.listFiles({prefix:root,limit:100,cursor});
    for(const f of page.entries){
      if(!/^chora-scenes-v2\/[a-f0-9]{32}\.json$/.test(f.path))continue;
      const {data,metadata}=await files.readFile(f.path);
      const entry=JSON.parse(await data.text());
      if(entry.version===2&&entry.owner.id===owner.id&&entry.owner.domainId===owner.domainId&&entry.versions.length)
        list.push({...entry,path:f.path,revision:metadata.revision});
    }
    cursor=page.nextCursor;
    if(cursor&&seen.has(cursor))throw Error('场景目录分页异常');
    seen.add(cursor);
  }while(cursor);
  return list.sort((a,b)=>b.updated.localeCompare(a.updated));
}
export async function appendVersion(api,files,current,binding,config,thumbnail,record={}){
  const owner=await identity(api),updated=new Date().toISOString();
  if(current&&(current.owner.id!==owner.id||current.owner.domainId!==owner.domainId))throw Error('场景所有者已变化。');
  const prior=current?.version===2?current:null;
  const path=prior?.path??root+key()+'.json';
  const versions=[...prior?.versions??[],{binding,config,updated,...record}];
  const entry={version:2,owner,versions,updated,thumbnail,legacy:current?.version===1?current.path:prior?.legacy};
  const json=JSON.stringify(entry);
  if(new Blob([json]).size>2000000)throw Error('版本记录过大，请另存为新场景。');
  await files.writeFile(path,json,prior?{ifMatch:prior.revision}:{ifNoneMatch:'*'});
  const result=await files.readFile(path);
  if(await result.data.text()!==json)throw Error('场景已并发更新，请刷新目录。');
  return {...JSON.parse(json),path,revision:result.metadata.revision};
}
export async function grant(files,version){
  const dir='chora-scene-share/'+key()+'/';
  await files.writeFile(dir+'scene.json',JSON.stringify({binding:version.binding,config:version.config,extra:version.extra}),{ifNoneMatch:'*'});
  const access=await files.openResourceAccess(dir);
  return {id:access.id,expires:access.expiresAt,code:access.baseUrl+'scene.json'};
}
export async function shared(code,signal){
  if(!/^\/api\/application-file-resources\/[\w-]{43}\/chora-scene-share\/[a-f0-9]{32}\/scene\.json$/.test(code))throw Error('无效的场景授权码');
  const response=await fetch(code,{credentials:'omit',redirect:'error',cache:'no-store',referrerPolicy:'no-referrer',signal});
  if(!response.ok)throw Error('授权已失效或被撤回。');
  return response.json();
}
