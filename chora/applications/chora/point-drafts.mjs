// User-scoped application file. Store only the point binding, never source rows.
import {hasSessionFile} from './session-sync.mjs';
const path='chora-point-drafts-v1.json';
export async function pointDrafts(files){
 if(!files||!await hasSessionFile(files,path))return {rows:[]};
 try{
   const {data,metadata}=await files.readFile(path);
   const rows=JSON.parse(await data.text());
   if(!metadata.revision||!Array.isArray(rows)||rows.some(r=>!r||!['type','key','x','y','title','updatedAt'].every(k=>typeof r[k]==='string'&&r[k]))||
      new Set(rows.map(r=>r.type)).size!==rows.length)throw Error('点位图草稿格式异常，请刷新目录。');
   return {rows,revision:metadata.revision};
 }catch(e){if(e.status===404)return {rows:[]};throw e}
}
export async function updatePointDraft(files,item,remove=false){
 const {rows,revision}=await pointDrafts(files);
 const old=rows.find(r=>r.type===item.type);
 if(remove&&old?.updatedAt!==item.updatedAt)throw Error('草稿已变化，请刷新目录。');
 const next=rows.filter(r=>r.type!==item.type);
 if(!remove){
   const {type,key,x,y,title,updatedAt}=item;
   next.unshift({type,key,x,y,title,updatedAt});
 }
 try{await files.writeFile(path,JSON.stringify(next),revision?{ifMatch:revision}:{ifNoneMatch:'*'})}
 catch(e){if([409,412].includes(e.status))throw Error('草稿已在其他窗口更新，请刷新后重试。');throw e}
 const saved=await pointDrafts(files);
 if(JSON.stringify(saved.rows)!==JSON.stringify(next))throw Error('未确认草稿保存结果，请在我的地图中核对。');
}
