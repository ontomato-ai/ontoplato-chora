import {hasSessionFile} from './session-sync.mjs';
const idPattern=/^[\w-]{1,100}$/;
const maxFirstBytes=256*1024;
const savedPattern=/^draft-[a-f0-9]{32}$/;
export function firstPath(id){
 if(!idPattern.test(id??''))throw Error('会话编号异常。');
 return 'chora-first-map-v1/'+id+'.json';
}
function validSummary(s){
 return s&&[s.total,s.valid,s.matched].every(n=>Number.isSafeInteger(n)&&n>=0)&&s.matched<=s.valid&&s.valid<=s.total&&
   Array.isArray(s.statistics)&&s.statistics.length<=4&&s.statistics.every(v=>
     typeof v.label==='string'&&v.label.length<=160&&Number.isSafeInteger(v.count)&&v.count>=0&&v.count<=s.total&&
     (v.low===null||Number.isFinite(v.low))&&(v.high===null||Number.isFinite(v.high)));
}
function validChoices(choices){
 return Array.isArray(choices)&&choices.length<=4&&choices.every(v=>v===null||
   typeof v?.key==='string'&&v.key.length<=2000&&['','AVG','MAX','MIN','SUM'].includes(v.operation));
}
function validScheme(s){
 return s&&idPattern.test(s.id??'')&&idPattern.test(s.root??'')&&
   validChoices(s.choices)&&validSummary(s.summary)&&
   Array.isArray(s.paths)&&s.paths.length===s.choices.length&&s.paths.every(p=>
     typeof p==='string'&&p.length<=800)&&
   Array.isArray(s.drafts)&&s.drafts.every(d=>savedPattern.test(d));
}
export function rememberFirstScheme(record,scheme){
 if(!validScheme(scheme)||record.schemes?.some(s=>s.id===scheme.id))throw Error('方案记录不完整或已保存。');
 return {...record,schemes:[...(record.schemes??[]),scheme],activeScheme:scheme.id};
}
export function selectFirstScheme(record,id){
 const selected=record.schemes?.find(s=>s.id===id);
 if(!selected)throw Error('找不到所选历史方案。');
 return {...record,root:selected.root,choices:selected.choices,current:selected.summary,
   previous:null,activeScheme:id};
}
export function attachFirstDraft(record,draft){
 if(!savedPattern.test(draft??''))throw Error('草稿编号异常。');
 const legacyDrafts=record.draft&&record.draft!==draft&&!record.schemes?.some(s=>s.drafts.includes(record.draft))
   ?[...new Set([...(record.legacyDrafts??[]),record.draft])]:record.legacyDrafts;
 return {...record,draft,...legacyDrafts&&{legacyDrafts},...record.schemes&&{schemes:record.schemes.map(s=>s.id===record.activeScheme
   ?{...s,drafts:[...new Set([...s.drafts,draft])]}:s)}};
}
export function checkedFirst(value,id,agent){
 if(value?.version!==1||value.session!==id||value.agent!==agent||!idPattern.test(id??'')||!idPattern.test(agent??'')||
    typeof value.question!=='string'||!value.question.trim()||value.question.length>160||
    value.root!=null&&!idPattern.test(value.root)||!validChoices(value.choices)||
    value.current!=null&&!validSummary(value.current)||value.previous!=null&&!validSummary(value.previous)||
    value.draft!=null&&!savedPattern.test(value.draft)||
    value.legacyDrafts!=null&&(!Array.isArray(value.legacyDrafts)||!value.legacyDrafts.every(d=>savedPattern.test(d)))||
    value.schemes!=null&&(!Array.isArray(value.schemes)||!value.schemes.every(validScheme)||
      new Set(value.schemes.map(s=>s.id)).size!==value.schemes.length)||
    value.activeScheme!=null&&!value.schemes?.some(s=>s.id===value.activeScheme))throw Error('无法核对这段会话的搭建记录。');
 return value;
}
export async function readFirst(files,id,agent,pages){
 if(!files||!id)return null;
 try{
   if(!await hasSessionFile(files,firstPath(id),pages))return null;
   const {data,metadata}=await files.readFile(firstPath(id));
   if(data.size>maxFirstBytes||metadata.mime!=='application/json')throw Error('搭建记录格式异常。');
   return {record:checkedFirst(JSON.parse(await data.text()),id,agent),revision:metadata.revision};
 }catch(e){if(e.status===404)return null;throw e}
}
export async function writeFirst(files,record,revision){
 const value=checkedFirst(record,record.session,record.agent);
 const json=JSON.stringify(value);
 if(new TextEncoder().encode(json).length>maxFirstBytes)throw Error('本会话方案记录已达到文件容量，请保留已存方案另开会话。');
 await files.writeFile(firstPath(value.session),json,revision?{ifMatch:revision}:{ifNoneMatch:'*'});
 const latest=await readFirst(files,value.session,value.agent);
 if(JSON.stringify(latest?.record)!==JSON.stringify(value))throw Error('搭建记录已在另一窗口更新，请重开会话核对。');
 return latest;
}
