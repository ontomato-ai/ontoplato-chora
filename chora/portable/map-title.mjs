import {libraryRows} from './library.mjs';

// Keep the title within the native dashboard name limit, including the suffix.
const limit=120;
const canonical=value=>value.normalize('NFKC').trim().replace(/\s+/gu,' ').toLowerCase();
function fit(text,suffix){
 let stem=text.slice(0,limit-suffix.length).replace(/[\uD800-\uDBFF]$/,'').trimEnd();
 return stem+suffix;
}
export function availableTitle(requested,names){
 const name=requested.trim();
 if(!name)throw Error('请填写地图标题。');
 const taken=new Set(names.map(canonical));
 const original=fit(name,'');
 if(!taken.has(canonical(original)))return original;
 // A numbered source may itself be a user's business name. Keep it intact.
 for(let n=2;n<=taken.size+2;n++){
   const candidate=fit(name,'（'+n+'）');
   if(!taken.has(canonical(candidate)))return candidate;
 }
 throw Error('无法为新地图分配名称，请刷新目录。');
}
export async function newMapTitle(api,owner,editor,requested,requiresBoard){
 const dashboards=async()=>{
   try{
     const {data}=await api('/api/dashboards');
     if(!Array.isArray(data)||data.some(b=>typeof b.name!=='string'))throw Error('无法核对仪表盘目录。');
     return data.map(b=>b.name);
   }catch(e){
     if(!requiresBoard&&[403,404].includes(e.status))return [];
     if(!requiresBoard&&e.code==='DASHBOARD_LIST_REDIRECT'){
       const {data}=await api('/api/data-query/platform/applications?purpose=navigation');
       if(Array.isArray(data)&&data.length&&data.every(app=>typeof app?.id==='string'&&app.id&&app.id!=='dashboards'))return [];
     }
     throw e;
   }
 };
 const [rows,boards]=await Promise.all([libraryRows(api,owner,editor),dashboards()]);
 return availableTitle(requested,[...rows.map(r=>r.title),...boards]);
}
