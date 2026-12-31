import {createApp,computed,markRaw,nextTick,onBeforeUnmount,onMounted,provide,ref,shallowRef,watch,watchEffect} from 'vue';
import {Composer} from '../../src/multi/page.mjs';
import {createState} from '../../src/multi/state.mjs';
import {checkedRows} from '../../src/multi/data.mjs';
import {types,speedText,timeText,geojson} from './ais.mjs';
import {choraPlan,dataset,route} from './plan.mjs';
import {chartStyle,inflate} from './basemap.mjs';
import {regions,mountChart} from './chart.mjs';
import {fetchFrame,refreshMs} from './refresh.mjs';
import {render} from './view.html';

const payload=JSON.parse(document.getElementById('ais-data').textContent);
const archive=JSON.parse(new TextDecoder().decode(inflate(payload.frames)));
const style=markRaw(chartStyle(payload.tiles));
const initial=archive.at(-1);
const day=ms=>timeText(ms).slice(0,10);
const clock=ms=>timeText(ms).slice(11);
const heading=n=>n==null?'—':n+'°';
function lag(ms){
  const n=Math.round(ms/1000);
  if(n<0)return '报告晚于快照';
  if(n<60)return n+' 秒';
  if(n<3600)return Math.floor(n/60)+' 分钟';
  return Math.floor(n/3600)+' 小时';
}
function save(frame,rows){
  const data=JSON.stringify(geojson({...frame,rows}));
  const url=URL.createObjectURL(new Blob([data],{type:'application/geo+json'}));
  const a=document.createElement('a');
  a.href=url;a.download='AIS-'+new Date(frame.time).toISOString().replaceAll(':','-')+'.geojson';
  a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
const speedOrder=(a,b)=>(b.sog??-1)-(a.sog??-1)||a.mmsi.localeCompare(b.mmsi);
function preferred(rows){
  return rows.filter(r=>r.category==='客船'&&r.lon>24.5&&r.lon<25.2&&r.lat>59.55&&r.lat<60.08&&r.name)
    .sort(speedOrder)[0]?.mmsi??null;
}
function filters(state,frame){
  const query=ref(''),kind=ref(''),status=ref(''),age=ref(''),visible=shallowRef(new Set()),local=ref(true);
  const options=computed(()=>[...new Set(frame.value.rows.map(r=>r.status))].sort());
  function apply(id,field,clause){
    state.set(id,clause?{owner:id,source:'ais',field,...clause}:null);
  }
  watchEffect(()=>{
    const data=dataset(frame.value.rows);
    state.rows.ais=checkedRows(data.ais.rows,state.p.sources[0]);
    apply('lookup','search',query.value.trim()?{text:query.value.trim()}:null);
    apply('classes','category',kind.value?{values:[kind.value]}:null);
    apply('states','status',status.value?{values:[status.value]}:null);
    apply('freshness','reported',age.value?{range:[frame.value.time-Number(age.value)*60000,frame.value.time]}:null);
  },{flush:'sync'});
  const features=computed(()=>state.rendered.value.ships.data??[]);
  const rows=computed(()=>features.value.map(f=>f.row).sort(speedOrder));
  const active=computed(()=>!!(kind.value||status.value||query.value||age.value));
  const list=computed(()=>local.value&&!query.value.trim()?rows.value.filter(r=>visible.value.has(r.mmsi)):rows.value);
  function clear(){query.value='';status.value='';kind.value='';age.value=''}
  return {query,kind,status,age,visible,local,active,features,rows,list,options,clear};
}
function timeline(){
  const frames=shallowRef(archive),index=ref(archive.length-1);
  const frame=computed(()=>frames.value[index.value]);
  const playing=ref(false),connected=ref(false),loading=ref(false),failure=ref(''),network=ref('');
  let playTimer,refreshTimer,job;
  function stop(){
    clearInterval(playTimer);playing.value=false;
  }
  function disconnect(){
    clearTimeout(refreshTimer);connected.value=false;
    job?.abort();job=null;loading.value=false;
  }
  function seek(i){
    disconnect();stop();index.value=Math.min(frames.value.length-1,Math.max(0,Number(i)));
  }
  function play(){
    if(playing.value){stop();return}
    disconnect();
    if(index.value===frames.value.length-1)index.value=0;
    playing.value=true;
    playTimer=setInterval(()=>{
      if(index.value<frames.value.length-1)index.value++;
      if(index.value===frames.value.length-1)stop();
    },1100);
  }
  async function refresh(){
    if(loading.value||!connected.value)return;
    const current=new AbortController();
    job=current;
    failure.value='';loading.value=true;
    const timer=setTimeout(()=>current.abort(),15000);
    try{
      const next=await fetchFrame(Date.now(),window.fetch.bind(window),current.signal);
      if(job!==current)return;
      const previous=frames.value.at(-1);
      if(next.time<previous.time)throw Error('接口快照早于本地快照');
      if(next.time!==previous.time){
        // Keep the bundled replay intact. Do not connect an archived position to a new session.
        const online=frames.value.filter(f=>f.online);
        frames.value=[...archive,...online.slice(-59),{...next,online:true}];
      }
      index.value=frames.value.length-1;
      network.value=next.time===previous.time?'接口暂无新快照':'每分钟更新';
      refreshTimer=setTimeout(refresh,refreshMs);
    }catch(e){
      if(job!==current)return;
      const why=current.signal.aborted?'请求超时':e instanceof TypeError?'网络或跨域访问受限':e.message;
      current.abort();failure.value=why+'，已停止更新并保留船位。';disconnect();
    }finally{
      clearTimeout(timer);
      if(job===current){job=null;loading.value=false}
    }
  }
  function connect(){
    if(connected.value){disconnect();return}
    stop();connected.value=true;network.value='';void refresh();
  }
  function pause(){stop();disconnect()}
  function visibility(){if(document.hidden)pause()}
  document.addEventListener('visibilitychange',visibility);
  onBeforeUnmount(()=>{pause();document.removeEventListener('visibilitychange',visibility)});
  return {frames,index,frame,seek,play,playing,connected,loading,failure,network,connect,pause};
}
const app=createApp({components:{Composer},render,setup(){
  provide('choraPreviewMapStyle',style);
  const timelineState=timeline(),{frame,frames,index}=timelineState;
  const state=createState(choraPlan(),{}, {readOnly:true});
  const filter=filters(state,frame);
  const {features,rows,visible,list}=filter;
  const selected=ref(preferred(initial.rows)),drawer=ref(false),info=ref(null),host=ref(null),scroll=ref(null);
  const ship=computed(()=>rows.value.find(r=>r.mmsi===selected.value));
  const error=ref(''),region=ref('芬兰湾'),analysis=ref(false),native=shallowRef(null);
  const detail=ref(false),limit=ref(60);
  const track=computed(()=>{
    if(!ship.value)return null;
    const series=frames.value.slice(0,index.value+1).filter(f=>!!f.online===!!frame.value.online);
    try{return route(series,selected.value)}catch(e){return {fixes:[],paths:[],error:e.message}}
  });
  const sorted=computed(()=>{
    const next=list.value.slice(0,limit.value);
    if(ship.value&&visible.value.has(selected.value)&&next[0]!==ship.value)
      return [ship.value,...next.filter(r=>r!==ship.value)];
    return next;
  });
  let chart,previous;
  function select(id,center=false){
    selected.value=id;detail.value=false;
    if(id)drawer.value=false;
    if(center&&ship.value){region.value='';chart?.around(ship.value)}
    if(scroll.value)scroll.value.scrollTop=0;
  }
  function go(name){
    region.value=name;
    if(name==='全部船位'&&rows.value.length)chart?.focus(features.value.map(f=>f.position));
    else chart?.fit(regions[name]);
  }
  function focus(){
    if(!ship.value)return;
    region.value='';
    const points=track.value.fixes.map(f=>[f.lon,f.lat]);
    detail.value=false;
    if(points.length>1)chart?.focus(points,true);
    else chart?.around(ship.value);
  }
  function paint(){
    chart?.update(features.value,ship.value?.mmsi,track.value);
  }
  function start(){
    error.value='';
    try{
      chart=mountChart(host.value,style,{select,moved:()=>{region.value=''},bounds:ids=>{visible.value=new Set(ids)},error:msg=>{error.value=msg}});
      if(previous)chart.restore(previous);else go('芬兰湾');
      paint();
    }catch{error.value='无法启动地图，请确认浏览器支持 WebGL 2。船舶清单仍可使用。'}
  }
  function close(){
    if(chart){previous=chart.camera();chart.dispose();chart=null}
  }
  function retry(){close();start()}
  async function tab(next){
    if(next===analysis.value)return;
    timelineState.pause();drawer.value=false;
    if(next){
      if(!rows.value.length)return;
      native.value={plan:choraPlan(),snapshot:dataset(rows.value),adapters:{readOnly:true,externalRefresh:true}};
      close();
    }
    analysis.value=next;await nextTick();
    if(!next)start();
  }
  watch([features,ship,track],paint);
  watch([filter.query,filter.kind,filter.status,filter.age,filter.local],()=>{
    if(!ship.value)selected.value=null;
    limit.value=60;
    if(scroll.value)scroll.value.scrollTop=0;
  });
  function esc(){
    if(info.value?.open)return;
    if(drawer.value)drawer.value=false;else if(!analysis.value)select(null);
  }
  onMounted(start);
  onBeforeUnmount(()=>{close();state.dispose()});
  return {...timelineState,...filter,types,regions,selected,ship,track,detail,scroll,sorted,limit,select,drawer,
    info,host,analysis,native,tab,esc,go,region,error,retry,focus,zoom:n=>{region.value='';chart?.zoom(n)},
    lag,day,clock,heading,speedText,save,renderError:computed(()=>state.rendered.value.ships.error)};
}});
app.mount('#app');
window.addEventListener('pagehide',event=>{if(!event.persisted)app.unmount()});
