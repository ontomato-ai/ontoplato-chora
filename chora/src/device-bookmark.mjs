import {z} from 'zod';
import {closeSelection} from './selection-ring.mjs';

const coordinate=z.tuple([z.number().min(-180).max(180),z.number().min(-90).max(90)]);
const selection=z.object({kind:z.enum(['rectangle','polygon']),ring:z.array(coordinate).min(4)}).strict();
const bookmark=z.object({
  version:z.literal(1),center:coordinate,zoom:z.number().min(0).max(18),
  bearing:z.number().min(-180).max(180),pitch:z.number().min(0).max(85),
  viewport:z.boolean(),selection:selection.nullable(),
  filters:z.object({category:z.string().nullable(),region:z.string().nullable(),start:z.string(),end:z.string()}).strict()
}).strict();

export function parseBookmark(value){
  const state=bookmark.parse(value);
  if(state.selection){
    const {kind,ring}=state.selection;
    if((kind==='rectangle'&&ring.length!==5)||!ring[0].every((v,i)=>v===ring.at(-1)[i]))throw Error('invalid selection');
    closeSelection(ring.slice(0,-1));
  }
  return state;
}

const entry=z.object({id:z.string().min(1),name:z.string().trim().min(1),view:z.unknown()}).strict();
const library=z.object({version:z.literal(2),activeId:z.string().nullable(),entries:z.array(entry)}).strict();

export function parseBookmarkLibrary(raw){
  if(raw===null)return {version:2,activeId:null,entries:[]};
  if(raw?.version===1)return {version:2,activeId:'legacy',entries:[{id:'legacy',name:'原有书签',view:parseBookmark(raw)}]};
  const {entries,activeId}=library.parse(raw);
  const ids=new Set(entries.map(e=>e.id)),names=new Set(entries.map(e=>e.name));
  if(ids.size!==entries.length||names.size!==entries.length||(entries.length?!ids.has(activeId):activeId!==null))throw Error('invalid bookmark list');
  return {version:2,activeId,entries:entries.map(e=>({...e,view:parseBookmark(e.view)}))};
}
