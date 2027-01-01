import {bindDesign,hydrate} from './scene-asset.mjs';
import {allowsTour} from '../../geo-agent/map-scene.mjs';
import {identity} from '../../portable/current-user.mjs';
import {design,verifyDesign} from '../../geo-agent/design.mjs';
import {validateView,tourTargets} from '../../src/multi/scene-data.mjs';
import {receipt} from './design-context.mjs';

const folder='chora-scenes-v1/';
const sessions='/api/assistant/sessions';
export async function recent(api,agent){
  const result=await api(sessions+'?agentId='+encodeURIComponent(agent)+'&limit=30');
  return result.sessions.filter(s=>s.agentId===agent&&s.latestRun?.stopReason==='stop').map(s=>({
    sessionId:s.id,runId:s.latestRun.id,title:s.title||s.updatedAt
  }));
}
export async function ask(api,agent,message,signal,progress){
  if(!agent||!message.trim())throw Error('请确认应用智能体并输入业务需求。');
  const post=(path,body)=>api(path,{method:'POST',body,idempotencyKey:crypto.randomUUID()});
  const {session}=await post(sessions,{agentId:agent});
  signal.throwIfAborted();
  const path=sessions+'/'+session.id;
  await post(path+'/runs',{message});
  progress('智能体正在分析，已保留原始对话…');
  for(let n=0;n<90;n++){
    await new Promise(resolve=>setTimeout(resolve,3000));
    signal.throwIfAborted();
    const {session:{latestRun:r}}=await api(path);
    if(r?.status==='stopped'&&r.stopReason==='stop')return {sessionId:session.id,runId:r.id};
    if(['stopped','failed','cancelled'].includes(r?.status))throw Error('分析未正常完成，请在历史对话中查看。');
  }
  throw Error('等待超时，请稍后从最近对话导入。');
}
export async function generate(api,origin,signal){
  const rec=await receipt(api,origin);
  const result=await design(api,rec.config,rec.question,signal);
  verifyDesign(rec.facts,result.facts,rec.version);
  const sources=result.plan.sources.filter(s=>s.kind==='ontology'&&s.x&&s.y);
  if(!sources.length)throw Error('需要带坐标的本体来源。');
  const parts=[];
  for(const source of sources){
    const binding=await bindDesign({...result,plan:{...result.plan,sources:[source]}});
    parts.push(await hydrate(api,binding));
  }
  const [scene,...extra]=parts;
  scene.extra=extra;
  return {...scene,requestedTour:rec.question.includes('自动巡游')&&allowsTour(rec.question.replaceAll('巡游','巡航')),title:rec.question.trim().slice(0,45)||scene.title,selection:rec.config.map(c=>c.scene??'常规地图').join('、')};
}
export function editScene(scene,config){
  const {title,duration,chapters,flags,auto}=config;
  if(typeof title!=='string'||!title.trim()||title.length>200||!Number.isFinite(duration)||duration<5||duration>3600||
    !Array.isArray(chapters)||!chapters.length||chapters.length>100||typeof auto!=='boolean'||
    !['sea','air','grid','zones','trails'].every(k=>typeof flags?.[k]==='boolean'))throw Error('请检查名称、图层及回放时长（5–3600 秒）。');
  const scale=duration/scene.duration;
  const cues=chapters.map((ch,i)=>{
    const c=ch.original===null?{time:'自定义',source:'编辑备注',detail:''}:scene.cues[ch.original??i];
    if(!c||typeof ch.title!=='string'||!ch.title.trim()||ch.title.length>160||
       ch.note!=null&&(typeof ch.note!=='string'||ch.note.length>2000))throw Error('请检查事件标题与说明。');
    const at=(ch.at??c.at)*scale;
    if(!Number.isFinite(at)||at<0||at>duration||(i===0&&at!==0))throw Error('首个事件需在开头，其余事件须在回放范围内。');
    return {...c,title:ch.title,at,view:validateView(ch.view),note:ch.note};
  });
  if(cues.some((c,i)=>i&&c.at<=cues[i-1].at))throw Error('事件时间需按先后排列，不能重复。');
  const edited={...scene,duration,cues};
  return {...scene,title,duration,cues,flags,auto,tour:config.tour===true,targets:scene.series?tourTargets(edited):[],freeze:scene.freeze*scale,groups:scene.groups.map(g=>({...g,start:g.start*scale}))};
}
export function initial(scene){
  return {title:scene.title,duration:scene.duration,auto:true,tour:scene.kind==='samples'&&(scene.selection==='tour'||!!scene.requestedTour),flags:{air:true,sea:true,zones:true,trails:true,grid:true},
    chapters:scene.cues.map((c,i)=>({original:i,at:c.at,note:'',title:c.title,view:[...c.view]}))};
}
export async function savedScenes(api,files){
  const owner=await identity(api),entries=[],seen=new Set();
  let cursor;
  do{
    const page=await files.listFiles({prefix:folder,limit:100,cursor});
    for(const f of page.entries){
      if(!/^chora-scenes-v1\/[a-f0-9]{32}\.json$/.test(f.path))continue;
      const {data,metadata}=await files.readFile(f.path);
      const row=JSON.parse(await data.text());
      if(row.version===1&&row.owner?.id===owner.id&&row.owner.domainId===owner.domainId&&metadata.revision)
        entries.push({...row,path:f.path,revision:metadata.revision});
    }
    cursor=page.nextCursor;
    if(cursor&&seen.has(cursor))throw Error('场景目录分页异常');
    seen.add(cursor);
  }while(cursor);
  return entries.sort((a,b)=>b.updated.localeCompare(a.updated));
}
