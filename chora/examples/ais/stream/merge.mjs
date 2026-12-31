import {DatabaseSync} from 'node:sqlite';
import {existsSync} from 'node:fs';
import {resolve} from 'node:path';
import {combine} from './locations.mjs';

export function addStream(folder,archive,rest,now){
  const file=resolve(folder,'stream.sqlite');
  const previous=archive.prepare('SELECT max(stamp) AS t FROM batches').get().t;
  if(!existsSync(file))return rest;
  const db=new DatabaseSync(file,{readOnly:true,timeout:3000});
  let updates;
  try{updates=db.prepare('SELECT data FROM live WHERE t>? AND t<=?').all(previous??0,now).map(v=>JSON.parse(v.data))}
  finally{db.close()}
  const frame=rest??{time:previous,rows:archive.prepare('SELECT row FROM latest WHERE stamp=?').all(previous).map(x=>JSON.parse(x.row))};
  const result=combine(frame,updates,now);
  if(!rest&&(!previous||!result.received||result.time<=previous))return;
  return result;
}
