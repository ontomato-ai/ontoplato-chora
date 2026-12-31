import {layerClocks} from './globe/layer-clocks.mjs';
import {aisClock} from './globe/ais-clock.mjs';
import {segments,contextFrame} from './track-analysis.mjs';
import {historyFrame,trailPaths,age} from './motion.mjs';
import {chosenTrack,replayPoints} from './observations.mjs';
import {comparisonRows} from './scheme-comparison.mjs';
import {projectColumns} from './source-columns.mjs';
import {computed,reactive,ref,watch,shallowReactive,shallowRef} from 'vue';
import {byId,checkPlan,keySelector,plain,scoped,tiles} from './model.mjs';
import {checkedRows,fields,readSource,relatedSummary} from './data.mjs';
import {describe,trails} from './features.mjs';
import {categoryScale} from '../analysis/symbols.mjs';

export const contextKey='chora:multi:v1';
export function createState(plan,snapshot,adapters={},read=readSource){
  const p=reactive(checkPlan(plain(plan)));
  const rows=shallowReactive({}),errors=reactive({}),loading=reactive({}),warnings=reactive({});
  const filters=reactive(new Map()),zoom=reactive({}),runtime=shallowReactive(new Map()),generation=new Map();
  const active=ref(p.layers.at(-1)?.id),edit=ref(!p.layers.length),tab=ref('图层'),message=ref(''),epoch=ref(0);
  const sessions=shallowReactive(new Map()),bounds=shallowReactive(new Map()),follow=shallowRef(null);
  const insights=shallowReactive(new Map());
  const ages=reactive(new Map()),now=ref(Date.now());
  const data=computed(()=>{
    const source=projectColumns(p,rows);
    return comparisonRows(p,adapters.projectRows?.(source)??source);
  });
  const hover=shallowRef(null),cursors=shallowReactive(new Map());
  function observation(player){
    const layer=byId(p.layers,player.config.targetLayer);
    if(!layer)return null;
    if(sessions.has(player.source))return null;
    const selected=pickFor(layer.map);
    return chosenTrack(views.value[player.id].rows,player.config,selected?.source===player.source?selected:null);
  }
  // Transient analysis emphasis is separate from picks, filters and the saved plan.
  const emphasis=shallowRef(new Map());
  function highlightRows(items,layerIds=[]){
    const next=new Map(layerIds.map(id=>[id,new Set()]));
    for(const {layer,row} of items){
      if(!next.has(layer.id))next.set(layer.id,new Set());
      next.get(layer.id).add(row);
    }
    emphasis.value=next;
  }
  // Page-only choices never enter p, the draft history or published definition.
  const localRules=shallowReactive(new Map());
  watch(edit,editing=>{if(editing)localRules.clear()},{flush:'sync'});
  const displayPlan=computed(()=>localRules.size?{...p,filterBindings:[
    ...p.filterBindings.filter(b=>!localRules.has(b.from)),...localRules.values()]}:p);
  const layers=computed(()=>edit.value&&adapters.studio?.trial?.layers||p.layers);
  const voyages=layerClocks(p,data);
  const displayData=computed(()=>{
    const display={...data.value};
    for(const l of p.layers){
      const replay=sessions.get(l.source),source=byId(p.sources,l.source);
      if(!display[l.source])continue;
      const voyage=voyages.clocks.get(l.id);
      if(voyage?.clock&&voyage.timeline&&!replay){
        const {frames,index}=voyage.clock;
        display[l.source]=frames[index.value].rows;
      }
      if(replay){
        const identity=new Map(display[l.source].map(row=>[row[source.key],row]));
        display[l.source]=historyFrame(replay,source,l,identity);
      }else if(ages.get(l.source)){
        const limit=ages.get(l.source);
        display[l.source]=display[l.source].filter(r=>{
          const ms=age(r,l,now.value);
          return ms!=null&&ms<=limit;
        });
      }
    }
    return display;
  });
  const visibleFilters=computed(()=>[...filters.values()].filter(f=>!sessions.has(f.source)||f.kind==='pick'));
  const views=computed(()=>{
    const extra=p.layers.filter(l=>l.aggregate).map(l=>({id:l.id+':aggregate',owner:l.id,source:l.aggregate,type:l.type}));
    return scoped({...displayPlan.value,layers:[...layers.value,...extra]},displayData.value,visibleFilters.value);
  });
  const summaries=computed(()=>Object.fromEntries(p.layers.filter(l=>l.summary||l.measure==='$count').map(l=>[l.id,relatedSummary(displayPlan.value,data.value,l,[...filters.values()],scoped)])));
  const rendered=computed(()=>{
    const result={};
    for(const l of layers.value){
      if(errors[l.source]||errors[l.aggregate]){result[l.id]={error:'数据不可用'};continue}
      try{
        const z=zoom[l.map]??p.maps.find(m=>m.id===l.map)?.zoom??10;
        const summary=l.summary??p.layers.find(a=>a.source===(l.aggregate||l.source)&&a.summary)?.summary;
        if(l.measure==='$count'&&(!summary||errors[summary.source]))throw Error('关联统计不可用，请检查明细来源');
        const h=hover.value,view=views.value[l.id];
        const picking=edit.value&&adapters.studio?.mode==='联动'&&adapters.studio.rule?.scope==='targets';
        const marking=picking&&adapters.studio.rule.targets.includes(l.id);
        const highlight=marking?new Set(view.rows):h?.id===l.id?new Set(h.rows):emphasis.value.get(l.id);
        const local=highlight?{...views.value,[l.id]:{...view,highlight}}:views.value;
        const preview=adapters.studio?.geometryPreview;
        const layer=preview?.id===l.id?{...l,[preview.key]:preview.value}:l;
        const level=layer.resolution==null?adapters.gridResolution?.(layer.type,z):undefined;
        result[l.id]=describe(p,level===undefined?layer:{...layer,resolution:level},local,summaries.value,z);
        if(layer.category){
          const rows=data.value[l.source]??[];
          result[l.id].categoryColor=categoryScale(rows.map(row=>row[layer.category]),l.palette);
        }
        const player=p.nodes.find(n=>n.component==='ChoraPlayback'&&n.config.targetLayer===l.id&&n.config.track);
        const replay=sessions.get(l.source);
        if(layer.observed){
          const at=replay?replay.times[replay.index]:now.value;
          result[l.id].at=at;
          if(layer.fadeMinutes)result[l.id].fadeMs=layer.fadeMinutes*60000;
        }
        const tools=insights.get(l.id),scene=result[l.id];
        if(tools){
          scene.zones=tools.zones;
          if(tools.overlay)scene.context=contextFrame(tools.overlay,scene.at);
          if(replay)scene.stops=tools.stops;
        }
        if(replay){
          if(tools?.gap||tools?.field)scene.pathsByObject=segments(replay.groups,scene.at,scene.data,tools,replay.colors??(()=>l.color||'#168d9a'));
          else if(replay.colors)scene.pathsByObject=trailPaths(replay.groups,scene.at,scene.data,
            (path,key)=>({path,color:replay.colors(key)}));
          else scene.trails=trailPaths(replay.groups,scene.at,scene.data);
        }
        else if(player?.config.samples)replayPoints(result[l.id],observation(player),cursors.get(player.id));
        else if(player){
          const until=filters.get(player.id)?.range?.[1]??Infinity;
          result[l.id].trails=trails(local[player.id].rows,result[l.id].source,player.config,until);
        }
        if(l.summary&&errors[l.summary.source])result[l.id].warning='关联统计不可用';
      }catch(e){result[l.id]={error:e.message}}
    }
    return result;
  });
  const cancelled=ref(false);
  let disposed=false;
  function begin(source){
    const {id}=source;
    generation.get(id)?.abort();
    const controller=new AbortController();
    generation.set(id,controller);
    loading[id]=true;
    delete rows[id];delete errors[id];
    return {source,id,signal:controller.signal};
  }
  async function collect(job,reader){
    const {source,signal}=job;
    if(signal.aborted)return;
    try{
      const list=await reader(source,snapshot,signal);
      if(!signal.aborted)job.rows=checkedRows(list,source);
    }catch(e){
      if(!signal.aborted)job.error=e?.message||'读取失败，请重试。';
    }
  }
  function finish({id,signal,rows:next,error}){
    if(signal.aborted)return;
    if(error)errors[id]=error;
    else rows[id]=state.ais?.source.id===id?state.ais.frames[state.ais.index.value].rows:next;
    loading[id]=false;generation.delete(id);
  }
  async function load(source,reader=read){
    if(disposed)return;
    const job=begin(source);
    await collect(job,reader);
    finish(job);
  }
  async function reload(reader=read){
    if(disposed)return;
    cancelled.value=false;
    reset();
    // Invalidate the whole queue before awaiting the first SDK read. Reads stay
    // sequential so a transport refusal cannot take out unrelated sources.
    const queue=p.sources.filter(s=>s.kind!=='member').map(begin);
    for(const job of queue){
      await collect(job,reader);
      if(!p.spatialProject)finish(job);
    }
    // Show linked data together. A missing source isn't an empty collection.
    if(p.spatialProject)queue.forEach(finish);
    if(!disposed)adapters.onRoundLoaded?.({p,data,set});
  }
  function cancel(){
    if(generation.size&&!disposed)cancelled.value=true;
    for(const [id,controller] of generation){
      controller.abort();loading[id]=false;
      if(!disposed)errors[id]='已停止读取。';
    }
    generation.clear();
  }
  function set(id,value){
    const node=byId(p.nodes,id);
    if(node&&keySelector(node)){
      const targets=p.filterBindings.find(b=>b.from===id)?.targets??[];
      for(const map of p.maps)if(p.layers.some(l=>l.map===map.id&&targets.includes(l.id))){
        runtime.get(map.id)?.close();
        for(const [key,f] of filters)if(f.owner===map.id||targets.includes(f.owner))clear(key);
      }
    }
    if(!value){filters.delete(id);return}
    filters.set(id,value);
  }
  function clear(id){
    const f=filters.get(id);
    if(f?.kind==='draw')runtime.get(f.owner)?.clear();
    if(f?.kind==='view')runtime.get(f.owner)?.stopView();
    filters.delete(id);
    if(f?.kind==='pick')for(const map of runtime.values())map.close();
    epoch.value++;
  }
  const pickSlot=id=>p.schemeComparison&&!p.schemeComparison.sync?'pick:'+id:'pick';
  const pickFor=id=>filters.get(pickSlot(id));
  function comparisonMode(sync){
    if(!p.schemeComparison||p.schemeComparison.sync===sync)return;
    reset();
    p.schemeComparison.sync=sync;
    const shared=p.maps[0]&&runtime.get(p.maps[0].id)?.camera();
    for(const map of p.maps){
      map.syncGroup=sync?'schemeComparison':undefined;
      if(sync&&shared&&map!==p.maps[0]){
        const peer=runtime.get(map.id);
        peer?.sync(shared,true);peer?.settleSync();
      }
    }
  }
  function rowEvent(n,port,row){
    hover.value=null;
    const l=byId(p.layers,n.config.targetLayer),source=byId(p.sources,n.source);
    if(!row||!l)return;
    const binding=p.filterBindings.find(b=>b.from===n.id);
    if(binding?.scope==='view')return;
    const key=n.config.rowKey||source.key;
    if(!key||row[key]==null){message.value='请绑定表格行的对象标识';return}
    const f={owner:n.id,source:n.source,field:key,values:[row[key]],kind:'pick',label:n.name+' · '+row[key]};
    const projected=scoped({...p,filterBindings:[{from:n.id,scope:'highlight'}]},data.value,[f])[l.id];
    const hits=views.value[l.id].rows.filter(r=>sessions.has(n.source)?r[key]===row[key]:projected.highlight?.has(r));
    if(port==='rowHover'){hover.value={id:l.id,rows:hits};return}
    if(!hits.length||l.visible===false){message.value='没有可定位的可见关联对象，请检查关系与图层';return}
    set(pickSlot(l.map),f);
    runtime.get(l.map)?.locate(l,hits);
  }
  function reset(){
    highlightRows([]);
    hover.value=null;
    for(const map of runtime.values()){map.clear();map.stopView();map.close()}
    follow.value=null;ages.clear();sessions.clear();cursors.clear();filters.clear();epoch.value++;
  }
  function select(layer,item,shift=false){
    if(!item.ids||tiles(layer.type)||layer.action==='view'||p.filterBindings.some(b=>b.from===layer.id&&b.scope==='view'))return;
    const prev=pickFor(layer.map);
    const values=new Set(shift&&prev?.owner===layer.id?prev.values:[]);
    for(const id of item.ids)if(values.has(id))values.delete(id);else values.add(id);
    set(pickSlot(layer.map),values.size?{owner:layer.id,source:layer.source,field:layer.key||byId(p.sources,layer.source).key,
      kind:'pick',values:[...values],label:layer.name+' · '+values.size+' 项'}:null);
  }
  function remove(id){
    if(p.nodes.some(n=>n.conditionLayer===id)){message.value='请先移除依赖此条件图层的图表。';return}
    hover.value=null;
    if(p.controls)p.controls=p.controls.filter(c=>c.layer!==id);
    for(const c of p.controls??[])if(c.owners)c.owners=c.owners.filter(k=>k!==id);
    for(const n of p.nodes)if(n.config.targetLayer===id)delete n.config.targetLayer;
    for(const list of [p.layers,p.nodes]){const i=list.findIndex(v=>v.id===id);if(i>=0)list.splice(i,1)}
    p.links=p.links.filter(l=>![l.from,l.to].some(k=>k.split('.')[0]===id));
    p.filterBindings=p.filterBindings.filter(b=>b.from!==id);
    for(const b of p.filterBindings)if(b.targets)b.targets=b.targets.filter(k=>k!==id);
    p.filterBindings=p.filterBindings.filter(b=>b.scope!=='targets'||b.targets?.length);
    for(const [key,f] of filters)if(f.owner===id)clear(key);
    active.value=p.layers.at(-1)?.id;
  }
  const state={p,voyages,now,follow,bounds,insights,sessions,ages,displayData,observation,cursors,localRules,adapters,rows,errors,warnings,loading,active,edit,tab,message,filters,runtime,views,data,zoom,epoch,
    layers,rendered,snapshot,summaries,load,reload,set,select,pickSlot,pickFor,comparisonMode,rowEvent,highlightRows,clear,reset,remove,fields:id=>fields(data.value[id]||[]),
    cancelled,cancel,dispose(){disposed=true;voyages.dispose();state.ais?.pause();state.businessTiles?.dispose();cancel();runtime.clear()}};
  if(adapters.aisReplay)state.ais=aisClock(state,adapters.aisReplay);
  if(adapters.tileStore)state.businessTiles=adapters.tileStore(state);
  return state;
}
