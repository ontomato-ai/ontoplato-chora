import {readFileSync} from 'node:fs';
import {model,position,track,vessel,deployment} from '../model.mjs';
import {snapshotInbox} from '../../../../tools/data-feed/snapshot.mjs';
import {previewPoints} from '../rows.mjs';

const legacy=`    delete("__POSITION__", {"field": "snapshot", "operator": "<=", "value": stamp})
    insert("__POSITION__", positions)`;

export function definition(){
  return build('ais_sync3_'+deployment,legacy);
}

// Separate candidate: never change the live action until the inbox is installed.
export function atomicCandidate(){
  const inbox='snapshot_in_'+deployment;
  const sql=snapshotInbox({target:position,inbox,key:'id',stamp:'snapshot',limit:4000,
    columns:model.classDefs.find(c=>c.name===position).attrs.map(a=>a.name)});
  const commit=`    payload = json.dumps(positions, ensure_ascii=False, allow_nan=False, separators=(",", ":"))
    insert("${inbox}", [{"id": stamp, "payload": payload}])
    saved = read_rows("__POSITION__")
    if set(saved) != set(points) or any(row["snapshot"] != stamp for row in saved.values()):
        raise RuntimeError("snapshot commit not confirmed")`;
  return {inbox,sql,action:build('snapshot_sync_'+deployment,commit)};
}

function build(name,commit){
  const description='服务端从 Fintraffic 获取 AIS，按分钟更新船舶、船位及历史。';
  const fields=Object.fromEntries(model.classDefs.map(c=>[c.name,c.attrs.map(a=>a.name)]));
  const source=file=>readFileSync(new URL(file,import.meta.url),'utf8');
  const main=source('main.py.in').replace('__FAILURE__',source('../../../../tools/data-feed/failure.py.in')).replace('__COMMIT_SNAPSHOT__',commit).replaceAll('__VESSEL__',vessel).replaceAll('__POSITION__',position)
    .replaceAll('__TRACK__',track).replace('__FIELDS__',JSON.stringify(fields)).replace('__PREVIEW__',String(previewPoints));
  return {name,description,function:{name:name+'_fn',description,operation:'OPERATION_WRITE',parameters:[],
    files:[{path:'main.py',content:main},{path:'fintraffic.py',content:source('fintraffic.py')}]}};
}

export function schedule(id,executorId){
  if(!id||!executorId)throw Error('missing-action-or-executor');
  return {title:'芬兰 AIS · 分钟同步与分级重试',executorId,
    content:{source:{kind:'schedule'},activation:{kind:'action',id,parameters:{}}},
    frequency:{kind:'interval',every:1,unit:'minute'},timeZone:'Asia/Shanghai',notifyEmail:null};
}
