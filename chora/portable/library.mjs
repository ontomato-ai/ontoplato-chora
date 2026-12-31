import {viewerId,editorLocation,identity,portablePlan,bindings,canBuild} from './protocol.mjs';
import {sameConfig} from '../src/spatial-assets.mjs';

const draft=/^chora-edit-([a-f0-9]{32})$/;
const board=/^chora-board-([a-f0-9]{32})$/;
const live=/^chora-map-([a-f0-9]{32})-live$/;
export const appsLabel='数字孪生应用';
export function workspaceTabs(rows){
 const choices=['草稿','已发布',appsLabel,'共享给我'];
 const available=choices.filter(k=>rows.some(row=>row.kind===k));
 return available.length?available:['草稿'];
}
function destination(editor,ref){
 const path=editor.path+'?sourceRef='+ref;
 return ref.startsWith('board-')&&editor.allowStandalone?path+'&standalone=1':path;
}
export function draftsChanged(before,after){
 const owned=rows=>rows.filter(r=>r.mine&&r.kind==='草稿');
 const versions=new Map(owned(before).map(r=>[r.ref,r.revision]));
 const current=owned(after);
 return versions.size!==current.length||current.some(r=>!versions.has(r.ref)||versions.get(r.ref)!==r.revision);
}
export async function library(api,workspace){
 const [owner,editor]=await Promise.all([identity(api),workspace||editorLocation(api)]);
 const rows=await libraryRows(api,owner,editor);
 const mine=new Map(rows.filter(r=>r.mine&&r.kind==='草稿').map(r=>[r.key,r]));
 for(const row of rows)if(row.mine&&row.kind!=='草稿'&&mine.has(row.key)){
   const draft=mine.get(row.key);
   if(row.editable&&draft.editable)row.draftHref=draft.href;
   (draft.views??=[]).push(row.href);
 }
 return {rows,home:editor.path};
}

export async function libraryRows(api,actor,editor,pageSize=50){
 const seen=new Set(),rows=[];
 let cursor=null;
 do{
   if(seen.has(cursor))throw Error('目录分页重复，请刷新。');
   seen.add(cursor);
   const q=new URLSearchParams({componentId:viewerId,scope:'all',limit:String(pageSize)});
   if(cursor)q.set('cursor',cursor);
   // Directory requests have no actor parameter. Bind every result before filtering.
   const [page,owner]=await Promise.all([api('/api/product-projections?'+q),actor]);
   if(!Array.isArray(page.items)||page.nextCursor!=null&&typeof page.nextCursor!=='string')
     throw Error('无法确认成果目录。');
   for(const p of page.items){
     const mine=String(p.ownerId)===owner.id;
     const d=draft.exec(p.id),l=live.exec(p.id),b=board.exec(p.id);
     if(!l&&!b&&!(d&&mine)||p.componentId!==viewerId||p.domainId!=null&&String(p.domainId)!==owner.domainId)continue;
     const ref=b?'board-'+b[1]:d?'draft-'+d[1]:'live-'+l[1];
     rows.push({key:(d||l||b)[1],board:!!b,ref,title:p.name,...p.updatedAt?{updatedAt:p.updatedAt}:{},revision:p.revision,mine,editable:mine&&p.editable===true,
       kind:d?'草稿':mine?b?appsLabel:'已发布':'共享给我',
       href:destination(editor,ref)});
   }
   cursor=page.nextCursor;
 }while(cursor);
 return rows;
}

export async function openLive(api,ref,workspace){
 const dashboard=ref.startsWith('board-');
 const key=/^(?:live|board)-([a-f0-9]{32})$/.exec(ref)?.[1];
 if(!key)throw Error('正式地图编号无效。');
 const id=dashboard?'chora-board-'+key:'chora-map-'+key+'-live';
 const [{projection:p},owner,editor]=await Promise.all([
   api('/api/product-projections/'+id),identity(api),workspace||editorLocation(api)]);
 if(p?.id!==id||String(p.domainId)!==owner.domainId||p.componentId!==viewerId)
   throw Error('当前域无法读取此地图。');
 const plan=portablePlan(JSON.parse(p.config.definition));
 if(!sameConfig(p.data,bindings(plan)))throw Error('正式地图绑定已变化。');
 const edit=String(p.ownerId)===owner.id&&p.editable===true&&await canBuild(api);
 return {plan,shared:String(p.ownerId)!==owner.id,dashboard,href:destination(editor,ref),home:dashboard?editor.path+'?sourceRef=apps-'+key:editor.path,
   edit:edit?editor.path+'?sourceRef=draft-'+key:null,revision:p.revision};
}
