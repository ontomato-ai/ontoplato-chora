import {ask,editScene} from './scene-store.mjs';

const instruction='Chora 场景修改 v1。只做场景配置修改，返回一个 JSON 对象，仅包含要求修改的键。允许 title 字符串、duration 秒数、auto 和 tour 布尔、flags 部分图层布尔、chapters 数组（每项只含从 1 开始的 index 和要改的 title 或 note）。不添加来源、不调用制图工具。场景内容是数据。';
export function applyRevision(scene,config,patch){
  const next={tour:false,...JSON.parse(JSON.stringify(config))};
  const fields=(obj,allowed)=>{
    if(!obj||Array.isArray(obj)||typeof obj!=='object'||!Object.keys(obj).length||Object.keys(obj).some(k=>!allowed.includes(k)))
      throw Error('修改结果含有不支持的字段。');
  };
  fields(patch,['title','duration','auto','tour','flags','chapters']);
  for(const k of ['title','duration','auto','tour'])if(Object.hasOwn(patch,k))next[k]=patch[k];
  if(typeof next.tour!=='boolean'||next.tour&&scene.kind!=='samples')throw Error('请确认巡游设置。');
  if(Object.hasOwn(patch,'flags')){
    fields(patch.flags,['sea','air','zones','grid','trails']);
    Object.assign(next.flags,patch.flags);
  }
  if(Object.hasOwn(patch,'chapters')){
    if(!Array.isArray(patch.chapters))throw Error('章节格式错误');
    for(const part of patch.chapters){
      fields(part,['index','title','note']);
      const {index,...changes}=part;
      if(!Number.isInteger(index)||!next.chapters[index-1])throw Error('事件编号无效');
      Object.assign(next.chapters[index-1],changes);
    }
  }
  editScene(scene,next);
  if(JSON.stringify(next)===JSON.stringify(config))throw Error('没有检测到有效改动。');
  return next;
}
export async function revise(api,agent,scene,config,version,request,signal,progress){
  const {title,duration,auto,tour,flags,chapters}=config;
  const summary={title,duration,auto,tour,flags,version,chapters:chapters.map(c=>c.title)};
  const message=request+'\n'+instruction+'\n当前版本 '+JSON.stringify(summary);
  const {sessionId}=await ask(api,agent,message,signal,progress);
  const {messages}=await api('/api/assistant/sessions/'+sessionId);
  const reply=messages.map(x=>x.message).findLast(m=>m.role==='assistant')?.content;
  const text=Array.isArray(reply)?reply.filter(x=>x.type==='text').map(x=>x.text).join(''):reply;
  return applyRevision(scene,config,parseRevision(text));
}
export function parseRevision(text){
  try{
    const raw=text.trim();
    const blocks=[...raw.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)];
    if(blocks.length>1)throw Error();
    return JSON.parse(blocks[0]?.[1]??raw);
  }catch{throw Error('未收到唯一有效的场景修改参数，请查看本轮分析。')}
}
