// Browser preference only. The directory must verify the stored IDs before using them.
export function historyPosition(store,actor,app,agent){
 const keys=[actor?.domainId,actor?.id,app,agent];
 if(!keys.every(k=>typeof k==='string'&&k))throw Error('无法核对历史记录所属账号。');
 const key='chora-history-position-v1:'+JSON.stringify(keys);
 const id=value=>value===null||typeof value==='string'&&/^[\w-]{1,100}$/.test(value);
 function checked(value){
   if(!value||!id(value.selected)||!id(value.first)||!Number.isFinite(value.offset)||
      !Number.isFinite(value.top)||value.top<0||!Number.isSafeInteger(value.pages)||value.pages<1)return null;
   const {selected,first,offset,top,pages}=value;
   const position={selected,first,offset,top,pages};
   const w=value.workspace;
   if(selected&&w&&typeof w.open==='boolean'&&typeof w.fold==='boolean'&&Number.isFinite(w.width)&&w.width>0&&
      Number.isFinite(w.scroll)&&w.scroll>=0&&Number.isSafeInteger(w.turns)&&w.turns>=0)
     position.workspace={open:w.open,fold:w.fold,width:w.width,scroll:w.scroll,turns:w.turns};
   if(position.workspace&&Number.isSafeInteger(w.anchor)&&w.anchor>=0&&w.anchor<=w.turns&&Number.isFinite(w.distance)&&w.distance>=0)
     Object.assign(position.workspace,{anchor:w.anchor,distance:w.distance});
   return position;
 }
 return {
   ...savedClassifications(store,keys,id),
   ...historyPreview(store,keys,id),
   read(){
     const raw=store.getItem(key);
     if(!raw)return null;
     try{return checked(JSON.parse(raw))}
     catch{store.removeItem(key);return null}
   },
   write(value){
     if(!value){store.removeItem(key);return}
     const clean=checked(value);
     if(!clean)throw Error('无法核对历史位置。');
     store.setItem(key,JSON.stringify(clean));
   }
 };
}

// Only display hints for fresh directory rows. Never used for access or cleanup.
function savedClassifications(store,keys,validId){
 const key='chora-history-kinds-v1:'+JSON.stringify(keys);
 const kinds=['main','edit','analysis'];
 const limit=200; // five 40-row directory pages
 const changes=new Map();
 function valid(id,stamp,purpose){
   return id&&validId(id)&&typeof stamp==='string'&&stamp.length>0&&stamp.length<=64&&
     kinds.includes(purpose?.group)&&kinds.includes(purpose.firstKind);
 }
 function readEntries(){
   const entries=new Map();
   try{
     const raw=JSON.parse(store.getItem(key)||'[]');
     if(!Array.isArray(raw))return entries;
     for(const pair of raw.slice(-limit)){
       if(!Array.isArray(pair))continue;
       const [id,value]=pair;
       if(!valid(id,value?.stamp,value))continue;
       const {stamp,group,firstKind}=value;
       entries.set(id,{stamp,group,firstKind});
     }
   }catch{console.warn('无法读取会话分类缓存，将重新核对。')}
   return entries;
 }
 // Preview and scroll restoration do not need to parse the classification index.
 let entries;
 const index=()=>entries??=readEntries();
 function flush(){
   if(!changes.size)return;
   // Merge only this view's changes so an older tab cannot restore unrelated deleted rows.
   try{
     const latest=readEntries();
     for(const [id,value] of changes){
       latest.delete(id);
       if(value)latest.set(id,value);
     }
     while(latest.size>limit)latest.delete(latest.keys().next().value);
     store.setItem(key,JSON.stringify([...latest]));
     entries=latest;
   }catch{console.warn('会话分类缓存不可用，下次将重新读取。')}
   changes.clear();
 }
 return {
   classification(id,stamp){
     const hit=index().get(id);
     return hit?.stamp===stamp?hit:undefined;
   },
   remember(id,stamp,purpose){
     if(!valid(id,stamp,purpose))return;
     const value={stamp,group:purpose.group,firstKind:purpose.firstKind};
     index().set(id,value);
     changes.set(id,value);
   },
   flush,
   forget(id){
     if(!id||!validId(id))return;
     index().delete(id);
     changes.set(id,null);
     flush();
   }
 };
}

// Display only. Only verified main rows are passed in. Never serialize the SDK record.
function historyPreview(store,keys,validId){
 const key='chora-history-preview-v1:'+JSON.stringify(keys);
 const limit=200;
 function visible(items){
   const seen=new Set(),rows=[];
   for(const item of items){
     const id=item?.primaryKey,stamp=item?.fields?.updatedAt;
     if(item?.operation||!id||!validId(id)||seen.has(id)||typeof item.label!=='string'||
        typeof stamp!=='string'||stamp.length>64)continue;
     seen.add(id);
     rows.push({primaryKey:id,label:item.label.slice(0,200),fields:{updatedAt:stamp,favorite:item.fields.favorite===true}});
     if(rows.length===limit)break;
   }
   return rows;
 }
 function readPreview(){
   try{
     const items=JSON.parse(store.getItem(key)||'[]');
     if(Array.isArray(items))return visible(items);
   }catch{console.warn('本地分析记录不可用，将从目录加载。')}
   return [];
 }
 function writePreview(items){
   try{
     const rows=visible(items);
     if(!rows.length)store.removeItem(key);
     else{
       const raw=JSON.stringify(rows);
       if(store.getItem(key)!==raw)store.setItem(key,raw);
     }
   }catch{console.warn('无法更新本地分析记录，下次将重新同步。')}
 }
 return {readPreview,writePreview,removePreview(id){writePreview(readPreview().filter(row=>row.primaryKey!==id))}};
}
