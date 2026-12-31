import {featureVersion} from './editor-version.mjs';
import {previewCard} from './preview-card.mjs';
import {hasCoverageFiles,prepareCards} from '../geo-agent/run-dashboard.mjs';
import {writeFileSync} from 'node:fs';
import {digest,editorLocation,parseReference,portablePlan} from './protocol.mjs';
import {openEditor} from './storage.mjs';
import {readMap} from './data.mjs';
import {keySelector} from '../src/multi/model.mjs';
import {validVersion} from '../geo-agent/request-coverage.mjs';

export function suggest(version,text,run){
 if(!validVersion(version)||typeof text!=='string'||!text.trim())
   throw Error('请先 observe_display 获取地图的当前版本，并提供一条修改要求。');
 return {state:{proposal:JSON.stringify({version,text,run})},delivery:'用 present 将 state 原样发回当前地图，再 observe_display 核对 editorState.receipt。review 表示正等待用户确认，rejected 表示未送达有效建议。不能把打开页面当成已应用或已保存。'};
}
// Only a missing navigation route or an empty match means the old host.
// Do not convert a broken registration or a denied request into a write.
export async function availableEditor(api,{preview=false}={}){
 return editorLocation(async(path,options)=>{
   try{return await api(path,options)}catch(e){
     if(e.status===404&&path.endsWith('?purpose=navigation'))return {data:[]};
     throw e;
   }
 },true,undefined,{preview});
}
// Before 1.0.3 the component rejects the default selection of a comparison.
// Keep the interactive HTML (including both selectors) usable during upgrades.
export async function acceptsSelectors(api,plan){
 if(!plan.nodes.some(keySelector))return true;
 const pkg=await api('/api/component-packages/chora-editor');
 const version=/^(\d+)\.(\d+)\.(\d+)$/.exec(featureVersion(pkg.version));
 if(pkg.name!=='chora-editor'||!version)return false;
 const [major,minor,patch]=version.slice(1).map(Number);
 return major>1||major===1&&(minor>0||patch>=3);
}
export async function deliverEditor({result,plan,policy,api,env}){
 const {definition,path}=result;
 const fallback=(plan.analysisRecipe?'[查看分析结果](':'[原始地图预览](')+path+')';
 const response={...result,warnings:[...result.warnings],delivery:fallback};
 const app=policy.destination==='dashboard';
 if(policy.blocked){
   response.writeBlocked=true;
   response.warnings.push('已按本轮预览要求阻止保存。');
 }
 try{
   const editor=await availableEditor(api,{preview:!policy.draft&&!policy.destination});
   if(!editor)return null;
   const clean=portablePlan(plan);
   if(clean.analysisRecipe){
     const pkg=await api('/api/component-packages/chora-editor');
     if(pkg.name!=='chora-editor'||!/^2[.](?:[7-9]|[1-9]\d+)[.]\d+$/.test(featureVersion(pkg.version)))
       throw Error('需要支持分析结果的编辑器。');
   }
   if(!await acceptsSelectors(api,clean)){
     const issue='当前编辑器不支持方案选择器，请使用原始可交互预览。编辑此图需更新 chora-editor 至 1.0.3 或以上。未保存或发布。';
     return {...response,delivery:fallback+' '+issue,warnings:[...response.warnings,issue],editorUnavailable:true};
   }
   const text=JSON.stringify(clean);
   const ref=[env.ONTOMATO_SESSION_ID,env.ONTOMATO_RUN_ID,definition.slice(4,-5),await digest(text)].join('.');
   const artifact=parseReference(ref).path;
   writeFileSync(artifact,text,{flag:'wx'});
   let target=editor.path+'?sourceRef='+ref;
   if(policy.draft){
     if(policy.destination){
       const pkg=await api('/api/component-packages/chora-editor');
       if(pkg.name!=='chora-editor'||!/^2[.]\d+[.]\d+$/.test(featureVersion(pkg.version)))throw Error('请先核对地理可视化版本。');
       if(app&&Number(pkg.version.split('.')[1])<2)return {...response,editorUnavailable:true,
         delivery:fallback+' 保存应用需要地理可视化 2.2.0 或以上版本，本轮未保存。',warnings:[...response.warnings,'当前版本缺少数字孪生应用列表。']};
     }
     const saving=performance.now();
     const session=await openEditor(api,ref,clean);
     if(session.draft)throw Error('已有同来源草稿，请从页面核对。');
     const draft=await session.save(clean,p=>readMap(api,p),undefined,
       policy.destination==='native'?{session:env.ONTOMATO_SESSION_ID,run:env.ONTOMATO_RUN_ID}:undefined);
     const publishing=performance.now();
     response.title=draft.plan.title;
     response.renamed=clean.title!==draft.plan.title;
     if(response.renamed)target=session.ids.address;
     response.timingMs={...result.timingMs,save:Math.round(publishing-saving)};
     if(policy.destination)target=session.ids.address;
     response.draft={href:session.ids.address,projectionId:session.ids.draft,revision:draft.revision};
     if(policy.destination){
       const inline=policy.destination==='native'&&draft.link&&hasCoverageFiles(env.ONTOMATO_RUN_ID);
       const published=policy.destination==='native'
         ?await session.native(draft.plan,p=>readMap(api,p),{session:env.ONTOMATO_SESSION_ID,run:env.ONTOMATO_RUN_ID},undefined,undefined,inline?prepareCards:undefined)
         :await session.publish(draft.plan,p=>readMap(api,p),policy.destination);
       if(published.awaitingFiles){
         response.timingMs.table=Math.round(performance.now()-publishing);
         const next='geo finish '+target.split('sourceRef=')[1];
         return {...response,next,present:{target},delivery:'已保存地图和统计表。先用 present 打开 target 显示发布进度，立即单独调用 '+next+' 完成图表发布。不要等待、重复创建或提前回答。'};
       }
       if(!published.accessible)throw Error('无法确认发布入口。');
       response.timingMs.publish=Math.round(performance.now()-publishing);
       response.published={...published,destination:policy.destination};
       if(app)return {...response,present:{target:published.list},
         delivery:'用 present 打开 target。已保存应用，交付 [数字孪生应用]('+published.list+')、[打开应用]('+published.path+')'};
     }
   }
   response.present={target};
   if(!policy.draft){
     const card=previewCard(clean.title,target);
     return {...response,title:clean.title,preview:{mode:'link',card},
       delivery:'仅在原会话按下列 Markdown 原样交付，不调用展示工具，不另附文件或底图链接。仅预览，未保存或发布。\n\n'+card};
   }
   const published=response.published;
   if(published?.destination==='native'){
     response.delivery='先调用 present 打开 target。地图仅保存为[私有草稿]('+response.draft.href+')，本次未发布正式地图。统计已发布到左侧仪表盘，[打开平台仪表盘]('+published.path+')。';
     return response;
   }
   const label=published&&editor.panel!=='chora-spatial-workbench'?'打开地理可视化':'打开地图';
   response.delivery='先调用 present 打开 target，只交付一个入口 ['+label+']('+(published?.path??target)+')。'+
     (published?'正式地图已发布。':response.draft?'仅已保存私有草稿。':'尚未保存或发布。');
 }catch(e){
   const issue=response.draft?'已保存 [私有草稿]('+response.draft.href+')，'+(app?'应用保存':'发布')+'未确认，请核对入口，禁止重发。':policy.draft?'草稿未确认，请先核对已保存内容。':'此地图暂未进入编辑器。';
   response.warnings.push(issue+(e.status?'HTTP '+e.status:'请检查会话、直接绑定和入口权限。'));
   response.delivery=fallback+' '+issue+(policy.destination==='native'?' 请在左侧仪表盘核对已创建卡片，缺少正式取数时请在编辑器中选择合规会话。':'');
   response.editorUnavailable=true;
 }
 return response;
}
