import {computed,onBeforeUnmount,ref,watch} from 'vue';
import {groupSeries} from './motion.mjs';
import {timeline} from './track-analysis.mjs';

export function userZone(name,geometry,box){
  if(!name.trim())throw Error('请先填写区域名称');
  if(!geometry&&box){
    const [w,s,e,n]=box;
    geometry={type:'Polygon',coordinates:[[[w,s],[e,s],[e,n],[w,n],[w,s]]]};
  }
  const ring=geometry?.coordinates?.[0];
  if(geometry?.type!=='Polygon'||geometry.coordinates.length!==1||!Array.isArray(ring)||ring.length<4||
    ring.some(([x,y],i)=>!Number.isFinite(x)||Math.abs(x)>180||!Number.isFinite(y)||Math.abs(y)>90||
      Math.abs(x-ring[(i+1)%ring.length][0])>180)||ring.at(-1).some((v,i)=>v!==ring[0][i]))
    throw Error('请缩小视野，使用不跨日期线的单个闭合区域');
  return {name:name.trim(),geometry:JSON.parse(JSON.stringify(geometry))};
}
function readPrefs(key){
  const raw=localStorage.getItem(key);
  if(!raw)return {ids:[],zones:[],since:null,gap:''};
  const {ids,zones,since,gap,cursors=[]}=JSON.parse(raw);
  if(!Array.isArray(ids)||ids.some(k=>typeof k!=='string'&&!Number.isFinite(k))||
    !(since===null||Number.isFinite(since))||!(gap===''||Number(gap)>0&&Number.isFinite(Number(gap))))throw Error();
  if(!Array.isArray(cursors)||cursors.some(pair=>!ids.includes(pair[0])||!Number.isFinite(pair[1])))throw Error();
  return {ids,cursors,zones:zones.map(z=>userZone(z.name,z.geometry)),since,gap};
}
export function useWatchList(s,source,l,cfg){
  const prefs=ref({ids:[],zones:[],since:null,gap:''}),ready=ref(false),warning=ref(''),alerts=ref([]);
  const init=new AbortController();
  let key,owner,task;
  const enabled=id=>cfg.tools.includes(id);
  const rows=computed(()=>s.data.value[source.id]??[]);
  const byId=computed(()=>new Map(rows.value.map(r=>[r[source.key],r])));
  const ids=computed(()=>enabled('favorites')||enabled('monitor')?prefs.value.ids:[]);
  const zones=computed(()=>enabled('regions')?prefs.value.zones:[]);
  const gap=computed(()=>enabled('segments')?Number(prefs.value.gap)*60000:0);
  const current=computed(()=>Date.parse(rows.value[0]?.[l.live]));
  async function initialize(){
    try{
      owner=await s.adapters.trackRequest({action:'owner'},AbortSignal.any([init.signal,AbortSignal.timeout(12000)]));
      key='chora:watch:1:'+JSON.stringify([owner,source.type,source.key,cfg.history,cfg.period]);
      prefs.value=readPrefs(key);
      ready.value=true;
    }catch{if(!init.signal.aborted)warning.value='个人设置不可用，请检查登录状态和浏览器存储权限'}
  }
  function save(changes,reset=true){
    if(!ready.value)return;
    if(reset){task?.abort();alerts.value=[]}
    const next={...prefs.value,...changes};
    if(reset){
      next.since=next.since!=null&&next.ids.length?current.value:null;
      next.cursors=next.since==null?[]:next.ids.map(k=>[k,Date.parse(byId.value.get(k)?.[cfg.period])||current.value]);
    }
    try{
      localStorage.setItem(key,JSON.stringify(next));
      prefs.value=next;warning.value='';
    }catch{warning.value='本机设置保存失败，请检查存储权限'}
  }
  const monitored=computed(()=>enabled('monitor')&&prefs.value.since!=null&&ids.value.length>0);
  const toggle=()=>save({since:monitored.value?null:current.value});
  async function sync(){
    if(!monitored.value||!ready.value||document.hidden||task&&!task.signal.aborted)return;
    const since=prefs.value.since,to=current.value,keys=ids.value.filter(id=>byId.value.has(id));
    if(!keys.length||!(to>since))return;
    const cursors=new Map(prefs.value.cursors);
    const from=keys.reduce((t,k)=>Math.min(t,cursors.get(k)??since),since);
    const active=task=new AbortController();
    const signal=AbortSignal.any([active.signal,AbortSignal.timeout(60000)]);
    try{
      if(owner!==await s.adapters.trackRequest({action:'owner'},signal))throw Error();
      const reports=await s.adapters.loadHistory({source,layer:l,cfg,keys,from,to},signal);
      signal.throwIfAborted();
      const {groups}=groupSeries(reports,cfg.archive,source,l,cfg.period);
      const changes=timeline(groups,l,{events:true,zones:zones.value,gap:gap.value},to).filter(e=>e.t>(cursors.get(e.key)??since));
      alerts.value=changes.concat(alerts.value).slice(0,100);
      // Retain one previous report per object for the next transition, even if the
      // report is older than the snapshot. Never advance over an absent series.
      for(const k of keys)if(groups.has(k))cursors.set(k,groups.get(k).at(-1).t);
      save({since:to,cursors:[...cursors]},false);
      if(keys.length!==ids.value.length)warning.value='关注对象未全部出现在快照，缺失对象的检查时间保留';
    }catch{if(!active.signal.aborted)warning.value='提醒补查失败，请核对权限或重启监测缩短时段'}
    finally{if(task===active)task=null}
  }
  watch([current,ready,monitored],sync);
  document.addEventListener('visibilitychange',sync);
  initialize();
  onBeforeUnmount(()=>{init.abort();task?.abort();document.removeEventListener('visibilitychange',sync)});
  return {save,ids,zones,ready,warning,alerts,toggle,monitored,byId,gap,prefs,current};
}
