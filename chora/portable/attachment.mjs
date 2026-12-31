import {digest,parseReference} from './protocol.mjs';

// Only a session reference can address a snapshot. Never derive a session
// from a draft, a publication, the viewer account or a matching map title.
export async function readAttachment(api,ref,html=false){
 const {session,run,path,sha}=parseReference(ref);
 if(!session)throw Error('缺少原会话来源。');
 const file=html?path.replace('outputs/geo-','outputs/map-').replace(/\.json$/,'.html'):path;
 return verifiedFile(api,session,run,file,html?null:sha);
}
export async function readHistoricalHtml(api,ref){
 const {session,run,path,sha}=parseReference(ref);
 if(!session)throw Error('缺少地图来源。');
 return verifiedFile(api,session,run,path.replace('outputs/geo-','outputs/map-').replace(/\.json$/,'.html'),sha);
}
async function verifiedFile(api,session,run,file,sha){
 const prefix='/api/assistant/sessions/'+session;
 const {artifact:a}=await api(prefix+'/runs/'+run+'/artifacts/resolve?path='+encodeURIComponent(file));
 if(!a||a.runId!==run||a.sessionId!==session||a.path!==file||!/^[-\w]+$/.test(a.id)||
    !/^[a-f0-9]{64}$/.test(a.sha256)||sha!==null&&a.sha256!==sha)
   throw Error('无法核对这次会话的地图附件，生成结束后请重试或打开原始预览。');
 const text=await api(prefix+'/artifacts/'+a.id+'/content',{text:true});
 if(typeof text!=='string'||await digest(text)!==a.sha256)throw Error('地图附件摘要不一致，已停止加载。');
 return {text,createdAt:a.createdAt};
}
