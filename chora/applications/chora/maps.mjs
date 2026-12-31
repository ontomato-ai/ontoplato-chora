// Reconcile by the owner's map key, never by title or by the presence of a board.
export function mapRows(rows){
 const mine=rows.filter(r=>r.mine);
 const boards=new Map(mine.filter(r=>r.board).map(r=>[r.key,r]));
 const live=new Map(mine.filter(r=>r.kind==='已发布').map(r=>[r.key,r.revision]));
 const drafts=new Set(mine.filter(r=>r.kind==='草稿').map(r=>r.key));
 const result=mine.filter(r=>!r.board).map(r=>({...r,liveRevision:live.get(r.key),hasLive:live.has(r.key),hasDraft:drafts.has(r.key),
   legacy:r.kind==='已发布'||!live.has(r.key)?boards.get(r.key)?.href:null}));
 for(const row of boards.values()){
   if(!live.has(row.key)&&!drafts.has(row.key))result.push({...row,kind:'草稿',editable:false,archived:true});
 }
 return [...result,...rows.filter(r=>!r.mine&&!r.board&&r.kind==='共享给我'&&r.ref?.startsWith('live-'))];
}
export function workspaceLocation(page=location){
 const address=page.hash.slice(1);
 let path=address.split('?')[0];
 const query=new URLSearchParams(address.slice(path.length+1));
 if(path==='/agents/chat'){
   const pages=query.getAll('page');
   path=pages.length===1?pages[0].split('?')[0]:'';
 }else if(path==='/app-builder'){
   const app=query.get('app');
   if(/^app-[a-z0-9-]+$/.test(app))path='/applications/'+app+'/workbench';
 }
 const match=/^\/applications\/(app-[a-z0-9-]+)\/workbench$/.exec(path);
 if(!match)throw Error('请从地理 Chora 工作区打开地图。');
 return {app:match[1],path,allowStandalone:true};
}

export function mapAddress(ref,page=location){
 if(!/^(live|board)-[a-f0-9]{32}$/.test(ref))throw Error('地图地址无效。');
 return page.origin+page.pathname+'#'+workspaceLocation(page).path+'?sourceRef='+ref+'&standalone=1';
}
export async function canAnalyze(api,ref){
 if(!ref.startsWith('live-'))return false;
 try{
   if(!await visibleEditorProjection(api,'chora-analysis-'+ref.slice(5)))return false;
   const {projection}=await api('/api/product-projections/chora-analysis-'+ref.slice(5));
   return projection?.id==='chora-analysis-'+ref.slice(5);
 }catch(e){
   if([403,404].includes(e.status??e.http))return false;
   throw e;
 }
}

// The user-scoped listing avoids probing unshared optional resources.
// A positive listing never replaces the authenticated detail read.
export async function visibleEditorProjection(api,id){
 const componentId='domain-package:chora-workspace:ChoraMapEditor';
 const seen=new Set();
 let cursor;
 do{
   const query=new URLSearchParams({componentId,scope:'all',limit:'50'});
   if(cursor)query.set('cursor',cursor);
   const page=await api('/api/product-projections?'+query);
   if(!Array.isArray(page?.items))throw Error('无法核对可见资源');
   if(page.items.some(p=>p.id===id&&p.componentId===componentId))return true;
   cursor=page.nextCursor;
   if(cursor!=null&&(typeof cursor!=='string'||!cursor||seen.has(cursor)))throw Error('可见资源分页异常');
   seen.add(cursor);
 }while(cursor);
 return false;
}
