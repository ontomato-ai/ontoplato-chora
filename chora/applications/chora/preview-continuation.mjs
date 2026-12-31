import {sameConfig} from '../../src/spatial-assets.mjs';

// A static receipt remains immutable. Only an adjacent presentation change
// can derive a separate live view from the preceding verified live request.
export function precedingRun(messages,runId){
 const users=messages.filter(m=>m.message?.role==='user').sort((a,b)=>a.messageSeq-b.messageSeq);
 const i=users.findIndex(m=>m.runId===runId);
 if(i<1||!(users[i-1].messageSeq<users[i].messageSeq))return;
 const id=users[i-1].runId;
 if(id&&id!==runId)return id;
}
export function continuation(previous,current,question){
 if(previous?.version!==3||!previous.facts?.live||previous.config?.length!==1||current?.length!==1)return;
 if(/静态|历史快照|固定时间|停止更新|(?:不要|关闭|取消|禁用|停止|不再).{0,5}(?:刷新|实时|更新|动态)|static|snapshot|stop refreshing/i.test(question))return;
 const [{view:before,widgets:oldWidgets,...source}]=previous.config;
 const [{view:after,widgets,...next}]=current;
 if(!before?.live||!after||!sameConfig(source,next)||!source.type||source.join)return;
 if(widgets?.some(w=>!oldWidgets?.some(old=>old.component===w.component)))return;
 const {adaptive,live,observed,...rest}=before;
 const {adaptive:choice,live:nextLive,observed:nextObserved,...shape}=after;
 if(nextLive!==undefined&&nextLive!==live||nextObserved!==undefined&&nextObserved!==observed)return;
 if(!sameConfig(rest,shape)||adaptive===choice)return;
 return [{...current[0],view:{...after,live,...observed&&{observed}}}];
}

// A legacy static result may omit playback while changing point grouping.
export function groupingOnly(question){
 return /聚合|分组显示|cluster/i.test(question)&&!/历史|回放|轨迹|时间|控件|工具|组件|面板|图表|playback|history|track|timeline/i.test(question);
}
export function replayContinuation(previous,current,question){
 const derived=continuation(previous,current,question);
 if(!derived||!groupingOnly(question))return derived;
 const widgets=previous.config[0].widgets;
 if(widgets?.some(w=>w.component==='ChoraPlayback')&&sameConfig(widgets.filter(w=>w.component!=='ChoraPlayback'),derived[0].widgets)){
   return [{...derived[0],widgets}];
 }
 return derived;
}

export function regroup(previous,enabled){
 const layer=previous?.config?.[0];
 if(previous?.config?.length!==1||layer?.view?.component!=='ChoraPointLayer'||typeof enabled!=='boolean')
   throw Error('仅支持上轮单层点图的聚合设置');
 const {adaptive,...view}=layer.view;
 return [{...layer,view:enabled?{...view,adaptive:true}:view}];
}
export function appliedFeatures(config,facts){
 return config.map(({view,widgets,scene,presentation})=>({
   ...scene?{scene}:{},...presentation?{presentation}:{},
   layer:view?.component,grouped:view?.adaptive===true,live:!!facts.live,
   playback:['track','voyage','follow','tour'].includes(scene)||widgets.some(w=>w.component==='ChoraPlayback'),
   history:widgets.some(w=>w.component==='ChoraPlayback'&&w.config?.history)
 }));
}
