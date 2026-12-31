import {h,shallowReactive,watch,ref} from 'vue';
import {pyramid,reader} from './business-pyramid.mjs';
import {binding,filename,listTiles,readTiles,saveTiles} from './business-store.mjs';

const labels={VectorTile:'矢量瓦片',RasterTile:'栅格瓦片'};
import {tileIntent} from '../../geo-agent/tile-intent.mjs';
export {tileIntent};
const signature=l=>JSON.stringify([l.source,l.type,l.measure,l.x,l.y,l.geometry,l.key,l.where,l.equals,l.predicate]);
const eligible=(s,l)=>['Point','Line','Polygon'].includes(l?.type)&&!l.summary&&l.measure!=='$count'&&
  s.p.sources.some(a=>a.id===l.source&&['ontology','metric'].includes(a.kind));
function input(s,l){
  if(!eligible(s,l)||s.filters.size||s.errors[l.source]||s.loading[l.source])
    throw Error('请清除筛选并使用已加载的本体或指标点、线或面图层。');
  const item=s.rendered.value[l.id];
  if(!item?.data?.length||item.error||item.warning)throw Error('缺少有效点位，请核对主键、坐标和指标。');
  const points=l.type!=='Point'?item.data.map(d=>[d.geometry,d.value]):item.data.map(({position,value})=>[position[0],position[1],value]);
  return {points,source:item.source,density:!l.measure};
}
function message(e){
  if(e.status===412)return '另一页面已修改瓦片，请重新打开地图。';
  if([401,403].includes(e.status))return '访问被拒绝，请检查当前账号和应用权限。';
  if(e.name==='AbortError')return '已停止，原图层保留。';
  if(e.name==='TimeoutError')return '生成超时，请缩小范围重试。';
  if(/^(请选择|请清除|缺少有效|位置或指标|文件格式|超过平台|瓦片指标|来源已|身份已)/.test(e.message))return e.message;
  return '瓦片处理失败，请检查权限和存储空间后重试。';
}
export function businessTiles({files,draft,scope,verify,signal},s){
  const active=shallowReactive(new Map()),notes=shallowReactive(new Map()),busy=ref(''),stored=shallowReactive(new Map());
  let job,closed=false;
  const layer=id=>s.p.layers.find(l=>l.id===id);
  const show=(id,item)=>{active.set(id,item);notes.set(id,item.text)};
  const cancel=()=>job?.abort();
  const queue=new Map(),hidden=new Set();
  function schedule(id,op){
    if(closed)return;
    queue.set(id,op);
    if(!busy.value)void drain();
  }
  async function drain(){
    while(!closed&&queue.size){
      const [id,op]=queue.entries().next().value;
      queue.delete(id);
      if(op==='restore'&&(!stored.has(id)||hidden.has(id)||!eligible(s,layer(id))))continue;
      await run(id,op);
    }
  }
  function invalidate(){
    queue.clear();cancel();
    for(const id of active.keys())notes.set(id,'数据未通过复核，已隐藏瓦片。');
    active.clear();
  }
  async function run(id,op){
    const l=layer(id),entry=stored.get(id);
    job=new AbortController();
    const stop=AbortSignal.any([job.signal,signal,AbortSignal.timeout(120000)]);
    busy.value=id;
    try{
      if(op==='hide'){hidden.add(id);active.delete(id);notes.set(id,'已隐藏，本次保留原点位和私有文件。');return}
      const path=filename(draft,id);
      if(op==='delete'){
        await verify();stop.throwIfAborted();
        if(entry)await files.remove(path,{ifMatch:entry.revision});
        active.delete(id);stored.delete(id);hidden.delete(id);notes.set(id,'已删除私有瓦片，原图层未改动。');return;
      }
      const {points,source,density}=input(s,l),rows=s.rows[l.source],spec=signature(l);
      const check=()=>{
        stop.throwIfAborted();
        if(layer(id)!==l||signature(l)!==spec||s.rows[l.source]!==rows||s.filters.size||s.errors[l.source])throw Error('来源已变化，请刷新。');
      };
      notes.set(id,'正在核对数据及权限…');
      await verify(l,rows);check();
      const key=await binding([scope,path,source,l.measure??null],points);
      const prior=entry&&op!=='rebuild'?await readTiles(files,entry,key):null;
      const mode=labels[op]?op:prior?.mode??active.get(id)?.mode??'VectorTile';
      const pairs=prior?.pairs??await pyramid(points,density,stop,(z,max)=>{
        notes.set(id,'正在生成两种瓦片 · '+z+' / '+max);
      });
      check();
      const changed=!prior?.pairs||mode!==prior.mode;
      if(changed){
        notes.set(id,'正在保存私有瓦片…');
        await verify(l,rows);check();
        const next=await saveTiles(files,path,key,pairs,mode,entry?.revision,check);
        stored.set(id,next);
      }
      check();
      const revision=stored.get(id).revision;
      const text=(changed?(entry?'已更新':'已保存'):'已载入')+' · '+labels[mode]+' · '+points.length+(l.type==='Point'?' 个点 · ':' 个要素 · ')+pairs.size+' 对瓦片';
      hidden.delete(id);
      show(id,{mode,rows,spec,source:l.source,measure:l.measure,reader:reader(pairs,revision),text});
    }catch(e){active.delete(id);notes.set(id,message(e))}
    finally{busy.value='';job=null}
  }
  async function restore(){
    try{
      const entries=await listTiles(files,draft);
      if(closed)return;
      for(const [id,e] of entries)stored.set(id,e);
      for(const [id] of entries){
        if(closed)break;
        if(eligible(s,layer(id))&&s.rows[layer(id).source])schedule(id,'restore');
      }
    }catch{if(!closed)s.message.value='无法读取私有瓦片目录，原图层保留。'}
  }
  const stop=watch(()=>s.p.layers.map(l=>[l.id,s.rows[l.source],signature(l),s.errors[l.source],s.filters.size]),()=>{
    for(const [id] of stored){
      const l=layer(id),t=active.get(id);
      if(t&&l&&t.spec===signature(l)&&t.rows===s.rows[l.source]&&!s.errors[l.source])continue;
      active.delete(id);
      if(eligible(s,l)&&s.rows[l.source]&&!s.errors[l.source]&&!s.filters.size&&!hidden.has(id))schedule(id,'restore');
    }
  });
  const ready=restore();
  function execute(l,raw){
    const op=tileIntent(raw);
    if(!op||!l)return false;
    if(!eligible(s,l))throw Error('请选择本体或指标点、线或面图层。');
    if(busy.value)throw Error('瓦片正在处理中，请等待完成或停止生成。');
    void ready.then(()=>schedule(l.id,op));return true;
  }
  function controls(l){
    if(!l||(!eligible(s,l)&&!stored.has(l.id)))return null;
    const id=l.id,current=active.get(id);
    const button=(label,op)=>h('button',{type:'button',disabled:!!busy.value,'aria-pressed':current?.mode===op,
      onClick:()=>ready.then(()=>schedule(id,op))},label);
    return h('details',{class:'ce-group','data-business-tiles':id},[
      h('summary','私有业务瓦片'),
      h('div',{class:'ce-group-body'},[
        h('small','仅自己可见 · 按当前图层生成两种格式，重新打开时核对来源。'),
        h('div',{class:'ce-order'},[button('矢量瓦片','VectorTile'),button('栅格瓦片','RasterTile')]),
        stored.has(id)?h('div',{class:'ce-order'},[button('重建','rebuild'),button('隐藏','hide'),button('删除瓦片','delete')]):null,
        busy.value===id?h('button',{type:'button',onClick:cancel},'停止生成'):null,
        h('small',{role:'status'},s.filters.size?'筛选期间显示原图层。':notes.get(id)||'可用快捷指令「生成矢量瓦片」。')
      ])
    ]);
  }
  return {controls,execute,active,notes,invalidate,get(l){
    const t=active.get(l.id);
    return t&&t.spec===signature(l)&&t.rows===s.rows[l.source]&&!s.filters.size&&!s.errors[l.source]&&!s.loading[l.source]?t:null;
  },dispose(){closed=true;stop();invalidate()}};
}
