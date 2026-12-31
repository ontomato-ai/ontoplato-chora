export {requestedFacts,checkCoverage} from './capabilities.mjs';

const missing='无法核对本轮用户需求，请检查会话与运行状态';
// AgentChat appends pageContextLine after a blank line. Only consume a complete
// Chora state record. A title, previous proposal or receipt is never a command.
export function userInstruction(raw,expected={}){
 const text=raw.replaceAll('\r\n','\n').trim();
 const at=text.lastIndexOf('\n\n');
 if(at<0)return text;
 const line=text.slice(at+2);
 if(['当前页面：已关闭','目前頁面：已關閉','Current page: closed'].includes(line)){
   if(expected.version)throw Error('当前页面已关闭，请重新打开地图。');
   return text.slice(0,at).trim();
 }
 const match=/^(?:(?:当前页面：|目前頁面：|Current page: )([^；\n]+)；)?(?:页面状态：|頁面狀態：|State: )(\{.*\})$/.exec(line);
 if(!match)return text;
 let page,state;
 try{
   page=JSON.parse(match[2]);
   if(page.editorState!==null&&typeof page.editorState!=='string')return text;
   state=page.editorState===null?null:JSON.parse(page.editorState);
 }catch{throw Error('页面状态格式不完整，请重新读取地图。')}
 const source=match[1]?.match(/[?&]sourceRef=([^&#\s）)]+)/)?.[1];
 // The list may retain a completed receipt, never an editable page version.
 if(!state||state.screen==='apps'){
   const home=page.sourceRef===null&&page.editorState===null;
   const list=/^apps(?:-[a-f0-9]{32})?$/.test(page.sourceRef)&&
     (page.editorState===null||state?.screen==='apps'&&Object.keys(state).every(k=>['screen','receipt'].includes(k)));
   if(!expected.version&&!expected.sourceRef&&(!source||source===page.sourceRef)&&
      page.proposal===null&&Object.keys(page).length===3&&(home||list))return text.slice(0,at).trim();
   if(page.editorState===null)return text;
 }
 if(source&&source!==page.sourceRef||Object.keys(page).some(k=>!['editorState','sourceRef','proposal'].includes(k))||
    typeof page.sourceRef!=='string'||!page.sourceRef||page.proposal!=null&&typeof page.proposal!=='string'||
    !validVersion(state?.version)||expected.version&&state.version!==expected.version||
    expected.sourceRef&&page.sourceRef!==expected.sourceRef)
   throw Error('页面来源或版本已变化，请重新读取地图。');
 expected.onEditorVersion?.(state.version);
 expected.onEditor?.({version:state.version,coverage:state.coverage,linked:state.linked===true});
 return text.slice(0,at).trim();
}

export const validVersion=value=>typeof value==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(value);

export async function runQuestion(api,env,expected={}){
 const session=env.ONTOMATO_SESSION_ID,runId=env.ONTOMATO_RUN_ID;
 if(!session&&!runId)return '';
 if(![session,runId].every(id=>typeof id==='string'&&/^[\w-]+$/.test(id)))throw Error(missing);
 const {run,messages}=await api('/api/assistant/sessions/'+session+'/runs/'+runId);
 if(run?.id!==runId||run.sessionId!==session||!Array.isArray(messages))throw Error(missing);
 expected.onToolResults?.(messages.filter(m=>m.runId===runId&&m.message?.role==='toolResult').map(m=>m.message.content));
 const entries=messages.filter(m=>m.runId===runId&&m.message?.role==='user');
 if(!entries.length||expected.version&&entries.length!==1)throw Error(missing);
 const text=entries.map(({message:{content}})=>{
   const body=typeof content==='string'?content:Array.isArray(content)?
     content.filter(p=>p?.type==='text'&&typeof p.text==='string').map(p=>p.text).join('\n'):'';
   return userInstruction(body,entries.length===1?expected:{...expected,onEditorVersion:undefined,onEditor:undefined});
 }).join('\n').trim();
 if(!text)throw Error(missing);
 return text;
}

// A preview request may produce an attachment, never a workspace or publication.
export function writePolicy(question,command,draft){
 const text=question.normalize('NFKC').replace(/\s+/g,'');
 const preview=/(?:只|仅|只需|只要|仅需|先)(?:给我|让我|看|查看|生成|提供|展示|做|出|看一下|交互|地图|一个|一份|可交互的|可交互)*预览|(?:不要|不用|不需要|不得|禁止|不|别)(?:再|自动|帮我|进行)?(?:保存|另存|存为|存草稿|写入|创建草稿)|\bpreview[- ]?only\b/i.test(text);
 const noPublish=/(?:不|别|禁止|不要|无需|不用|不需要)(?:再|自动|帮我|进行)?发布/.test(text);
 if(command==='publish'&&(preview||noPublish)||command==='save'&&preview)
   throw Error('本轮不允许该写入，已阻止保存或发布，请保留预览');
 return {draft:draft&&!preview,blocked:draft&&preview};
}

// A delivery requirement is not permission to write. The caller must still request --draft.
export function requiresDraft(question){
 if(!writePolicy(question,'create',true).draft)return false;
 const text=question.normalize('NFKC');
 if(/预览|演示|假设|举例|如何|怎么|能否|可否|不(?:要|用|必|需|想|做)|别做/.test(text))return false;
 if(/(?:^|[,。;!\s])(?:请|帮我|给我|并|再)*(?:另存为|保存为|保存)(?:我的)?(?:私有)?草稿(?:$|[,。;!\s])/u.test(text))return true;
 return /(?:^|[,。;！!\s])(?:请|麻烦|帮我|给我|替我|请你|再|先)*(?:创建|新建|搭建|做|生成|建|制作|搭)(?:一?个|一?份)?[^,。;!?？\n]{0,24}应用(?:$|[,。;！!\s])/u.test(text);
}
