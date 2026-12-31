import {withoutChartStyle} from './chart-mode.mjs';
import {computed,ref,shallowRef,watch} from 'vue';
import {checkPlan,plain} from './model.mjs';
import {request,sameConfig} from '../spatial-assets.mjs';
import {readRows} from '../read-rows.mjs';

// Only the SDK's current answer is authoritative. Neither an error's previous
// answer nor a page from an interrupted refresh may contribute to totals.
export async function readProjectRows(source,read,signal){
  const records=await readRows(async params=>{
    signal?.throwIfAborted();
    let result;
    try{result=await read(source.id,params)}
    catch{throw Error('未能读取本体对象，请检查连接和数据绑定后重试。')}
    signal?.throwIfAborted();
    if(result?.status==='empty')return {rows:[],total:0};
    if(result?.status==='forbidden'||result?.status==='error'&&['OBJECT_FORBIDDEN','PRODUCT_FORBIDDEN','FORBIDDEN'].includes(result.code))
      throw Error('当前账号无权读取此来源。请联系管理员核对应用和数据权限。');
    if(result?.status==='error'&&result.code==='GRAPH_VERSION_CHANGED')
      throw Error('应用版本已变化，请重新打开页面。');
    if(result?.status==='error'&&result.unreachable)
      throw Error('无法连接数据服务，请检查网络后重试。');
    if(result?.status!=='ready'||!Array.isArray(result.value?.rows))
      throw Error('未能读取本体对象，请核对数据绑定或稍后重试。');
    return result.value;
  });
  return boundRows(source,records);
}

// Preserve the query's labels and aliases without exposing unrelated fields to widgets.
export function boundRows(source,records){
  const fields=Object.entries(source.fields??{});
  if(!fields.length||!Object.hasOwn(source.fields,source.key))throw Error('缺少本体字段映射，请在应用构建中核对来源');
  return records.map(({primaryKey,fields:values})=>Object.fromEntries(fields.map(([alias,field])=>{
    if(alias===source.key)return [alias,values?.[field]??primaryKey];
    if(!values||!Object.hasOwn(values,field))throw Error('字段不可读或已变化 · '+(source.display?.labels?.[alias]??field));
    return [alias,values[field]];
  })));
}
// Only visual layer changes can keep the current map selection across history steps.
// Never ignore identifiers, data bindings, filters, geometry or visibility changes.
const paintKeys=new Set(['color','stroke','palette','opacity','size','width','height','speed','fontSize','labelColor','icon']);
function withoutPaint(plan){
  const layers=plan.layers.map(l=>Object.fromEntries(Object.entries(l).filter(([k])=>!paintKeys.has(k))));
  return {...plan,layers};
}
function withoutFrames(plan){
 const strip=({freeBox,...rest})=>rest;
 return {...plan,nodes:plan.nodes.map(strip),maps:plan.maps.map(strip)};
}
function withoutPlacement(plan){
  const nodes=plan.nodes.map(({panel,side,layout,cardStyle,...node})=>node);
  nodes.sort((a,b)=>a.id.localeCompare(b.id));
  return {...plan,nodes};
}
const maxSteps=50;
export function historyFor(state){
  const {p}=state;
  const steps=[JSON.stringify(p)],position=ref(0),length=ref(1);
  const stop=watch(()=>JSON.stringify(p),value=>{
    if(steps[position.value]===value)return;
    steps.splice(position.value+1,steps.length,value);
    if(steps.length>maxSteps+1)steps.shift();
    length.value=steps.length;position.value=steps.length-1;
  });
  function go(offset){
    const next=position.value+offset;
    if(!steps[next])return;
    const item=JSON.parse(steps[next]);
    if(state.adapters?.studio&&sameConfig(withoutPaint(plain(p)),withoutPaint(item))){
      position.value=next;
      p.layers=item.layers;
      state.adapters.studio.preview=null;
      state.adapters.studio.notice='';
      return;
    }
    if(state.adapters?.studio&&sameConfig({...plain(p),filterBindings:[]},{...item,filterBindings:[]})){
      position.value=next;p.filterBindings=item.filterBindings;
      state.adapters.studio.rule=null;state.adapters.studio.notice='';return;
    }
    // Layout changes can reorder cards. Compare by id and retain both selections
    // only when bindings, filters and the other project data are unchanged.
    if(state.adapters?.studio&&p.nodes&&item.nodes&&sameConfig(withoutPlacement(plain(p)),withoutPlacement(item))){
      position.value=next;
      p.nodes=item.nodes;
      state.adapters.studio.notice='';
      return;
    }
    if(state.adapters?.studio&&p.nodes&&item.nodes&&sameConfig(withoutChartStyle(plain(p)),withoutChartStyle(item))){
      position.value=next;p.nodes=item.nodes;
      state.adapters.studio.notice='';
      return;
    }
    if(state.adapters?.studio&&p.nodes&&item.nodes&&p.maps&&item.maps&&sameConfig(withoutFrames(plain(p)),withoutFrames(item))){
      position.value=next;
      for(const key of ['nodes','maps'])item[key].forEach(({freeBox},i)=>{
        if(freeBox)p[key][i].freeBox=freeBox;
        else delete p[key][i].freeBox;
      });
      state.adapters.studio.notice='';return;
    }
    state.reset();position.value=next;
    for(const k of Object.keys(p))if(!(k in item))delete p[k];
    // A mounted canvas holds its map spec by identity. Keep it attached across undo and redo.
    if(item.maps)item.maps=item.maps.map(map=>{
      const current=p.maps.find(m=>m.id===map.id);
      if(!current)return map;
      for(const key of Object.keys(current))if(!(key in map))delete current[key];
      return Object.assign(current,map);
    });
    Object.assign(p,item);
    if(!state.adapters?.studio||!p.layers.some(l=>l.id===state.active.value))state.active.value=p.layers.at(-1)?.id;
    if(state.adapters?.studio)state.adapters.studio.notice='';
  }
  return {back:()=>go(-1),forward:()=>go(1),canBack:computed(()=>position.value>0),
    canForward:computed(()=>position.value<length.value-1),stop};
}

const validCommit=value=>typeof value==='string'&&/^[a-f0-9]{40}$/.test(value);
export function compareDraft(base,local,remote){
  if(!validCommit(remote.head)||!remote.definition||remote.definition.spatialProject!==base.spatialProject)
    throw Error('未能核对应用身份与草稿版本。');
  if(sameConfig(local,remote.definition))return 'matched';
  if(sameConfig(base,remote.definition))return 'local';
  if(sameConfig(base,local))return 'remote';
  return 'conflict';
}
export function compatibleScope(local,remote){
  return local.spatialProject===remote.spatialProject&&sameConfig(local.sources,remote.sources)&&
    sameConfig(local.relations,remote.relations);
}

export function projectEditor(state,member,api=request){
  const {p,message}=state;
  const id=p.spatialProject;
  if(!id||member?.projection?.editable!==true||!/^#\/app-builder(?:[/?]|$)/.test(location.hash))return;
  const route='/api/app-builder/spatial/projects/'+encodeURIComponent(id);
  const head=ref(''),saving=ref(false),baseline=ref(JSON.stringify(p));
  const dirty=computed(()=>!sameConfig(p,JSON.parse(baseline.value)));
  const versions=shallowRef(null),checking=ref(false),reviewing=ref(false),problem=ref('');
  const unresolved=ref(false);
  const comparison=computed(()=>versions.value?compareDraft(JSON.parse(baseline.value),p,versions.value):null);
  const blocked=computed(()=>unresolved.value||checking.value||['conflict','remote'].includes(comparison.value));
  const history=historyFor(state);
  let closed=false;
  function failure(e){
    if(e.status===409)return '草稿已更新或正在编辑，请刷新后再试。当前更改尚未保存。';
    if(e.status===403)return '没有维护此应用的权限，请联系管理员。';
    if(e.status===422||e.status===400)return '地图配置未通过校验，请核对数据来源和组件关联。';
    return e.message;
  }
  async function open(){
    try{
      const current=await api(route);
      if(closed)return;
      if(compareDraft(JSON.parse(baseline.value),p,current)!=='matched')throw Error('当前预览与最新版本不同，请切回最新草稿再编辑');
      head.value=current.head;
    }catch(e){message.value=failure(e)}
  }
  function saved(definition,commit,verified){
    baseline.value=JSON.stringify(definition);head.value=commit;
    unresolved.value=false;versions.value=null;
    message.value=(verified?'已回读确认草稿':'草稿已保存')+' · '+commit.slice(0,7)+
      (dirty.value?' · 此后还有未保存的更改':' · 发布后生效');
    if(!dirty.value)state.edit.value=false;
  }
  async function inspect(sent){
    if(checking.value||closed)return;
    checking.value=true;problem.value='';
    try{
      const result=await api(route+'/versions');
      if(closed)return;
      const base=JSON.parse(baseline.value);
      const stateOfDraft=compareDraft(base,p,result);
      if(!['verified','unconfirmed','no-release'].includes(result.status)||
         result.status==='verified'&&!validCommit(result.last?.commit))throw Error('没有可核实的发布信息。');
      if(sent&&sameConfig(result.definition,sent)){
        saved(sent,result.head,true);return;
      }
      if(stateOfDraft==='matched'||stateOfDraft==='local'){
        if(stateOfDraft==='matched'){
          const hadPendingChange=dirty.value||unresolved.value;
          head.value=result.head;baseline.value=JSON.stringify(result.definition);
          if(hadPendingChange)message.value='已回读确认本地内容与服务器草稿一致。';
        }else{
          head.value=result.head;
          if(sent||unresolved.value)message.value='服务器仍为原草稿。本地更改已保留，可重试保存。';
        }
      }
      unresolved.value=false;
      versions.value=result;
      if(sent)reviewing.value=true;
    }catch(e){
      if(closed)return;
      versions.value=null;
      problem.value=(unresolved.value?'尚无法确认保存结果。':'无法读取版本。')+
        (e.status===403?'请核对维护权限。':e.status===409?'应用正在编辑中。':'请检查连接后再次核对。')+'本地修改仍在本页。';
      reviewing.value=true;
    }finally{checking.value=false}
  }
  function review(){
    if(saving.value||checking.value)return;
    reviewing.value=true;versions.value=null;return inspect();
  }
  async function save(){
    if(!head.value||saving.value||blocked.value||!dirty.value)return;
    let definition;
    try{definition=checkPlan(plain(p))}
    catch(e){message.value='保存失败 · '+failure(e);return}
    saving.value=true;
    try{
      const result=await api(route,'PUT',{expectedHead:head.value,definition});
      if(!validCommit(result?.commit))throw Error('未收到提交版本。');
      if(!closed)saved(definition,result.commit,false);
    }catch(e){
      if(closed)return;
      if([400,401,403,404,413,422].includes(e.status)){message.value='保存失败 · '+failure(e);return}
      // A failed transport can follow a successful write. Only read back, never replay the write.
      unresolved.value=true;message.value='正在核对保存结果…';
      await inspect(definition);
      if(unresolved.value)message.value=problem.value;
      else if(blocked.value)message.value='草稿已更新。当前更改保留在本页，可核对版本后另存。';
    }finally{saving.value=false}
  }
  const copyName=ref(null),recovering=ref(false);
  let copyId;
  function beginCopy(recover=false){
    recovering.value=recover===true;
    copyName.value=recovering.value?p.title.slice(0,200):p.title.slice(0,195)+' · 副本';
    copyId=crypto.randomUUID();
  }
  async function duplicate(){
    const recover=recovering.value;
    if(!head.value||saving.value||checking.value||(!recover&&dirty.value)||!copyName.value?.trim())return;
    const target=versions.value;
    if(recover&&(!target||!compatibleScope(p,target.definition)))return;
    saving.value=true;
    try{
      const localDefinition=recover?checkPlan(plain(p)):undefined;
      const created=await api(route+'/copies','POST',{name:copyName.value.trim(),requestId:copyId,
        expectedHead:recover?target.head:head.value,...(recover?{localDefinition}:{})});
      if(closed)return;
      if(!/^app-spatial-[a-f0-9]{32}$/.test(created.appId)||created.appId===id)throw Error('应用标识无效');
      if(recover){
        const copy=await api('/api/app-builder/spatial/projects/'+created.appId);
        if(!sameConfig(copy.definition,{...localDefinition,spatialProject:created.appId,title:copyName.value.trim()}))
          throw Error('副本内容与本地版本不一致，请到应用列表核对。');
        if(closed||!sameConfig(p,localDefinition))throw Error('副本已创建，原页面仍有后续修改。');
      }
      copyName.value=null;reviewing.value=false;
      location.hash='/app-builder?app='+created.appId+'&pane=full';
    }catch(e){
      const text='复制失败 · '+failure(e);
      if(recover)problem.value=text;
      else message.value=text;
    }finally{saving.value=false}
  }
  function reopen(){
    if(saving.value||checking.value||!versions.value)return;
    if(dirty.value&&!window.confirm('放弃本页尚未保存的更改并重新打开服务器草稿？此操作无法撤销。'))return;
    window.removeEventListener('beforeunload',warn);
    location.reload();
  }
  function warn(e){
    if(dirty.value){e.preventDefault();e.returnValue=true}
  }
  window.addEventListener('beforeunload',warn);
  return {head,saving,dirty,open,save,history,copyName,beginCopy,duplicate,recovering,
    versions,review,reopen,reviewing,checking,problem,comparison,blocked,close(){
    closed=true;history.stop();window.removeEventListener('beforeunload',warn);
  }};
}
