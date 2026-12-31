import {publishComparisonApp} from './comparison-app.mjs';
import {firstCompareDialog} from './first-compare-dialog.mjs';
import {personalLibrary,personalDialog,deletePersonal} from './personal-library.mjs';
import {pointDrafts,updatePointDraft} from './point-drafts.mjs';
import {startDialog} from './start-dialog.mjs';
import {firstDesignDialog} from './first-design-dialog.mjs';
import {StylePicker} from './style-picker.mjs';
import {snapshot,checkSnapshot,recordedPoints} from './turn-snapshot.mjs';
import {projectColumns} from '../../src/multi/source-columns.mjs';
import {attachTurns} from './turn-overlay.mjs';
import {compareViews,markTurn,evaluate} from './turn-difference.mjs';
import {pointProof,proofLocation} from './point-proof.mjs';
import {createReplayData,captureDataset} from './replay-data.mjs';
import {captureView,checkedView,applyView} from './replay.mjs';
import {archiveEntry} from './archive.mjs';
import {mapAccess} from './access.mjs';
import {createAccessTransport} from './access-transport.mjs';
import {inject} from 'vue';
import {centers,readStores,attachGuide} from './direction-guide.mjs';
import {recoverMaps,analysisSources,rememberAnalysis} from './history-maps.mjs';
import {conversationPreview} from './conversation-preview.mjs';
import {partition,readZones,validRule} from './direction.mjs';
import {isGridGroup} from './grid-difference.mjs';
import {quickLink} from './quick-link.mjs';
import {ShareDialog} from './share-view.mjs';
import {registry,options} from './resources.mjs';
import {MetricTools} from './metric-tools.mjs';
import {readGraph} from './metric-catalogue.mjs';
import {Recovery} from './recovery.mjs';
import {Maker} from './maker.mjs';
import {studio} from './studio.mjs';
import editorStyle from './editor.css';
import {thumbnail,savedDirectoryImage} from './thumbnails.mjs';
import {directoryImageStore} from './directory-image-store.mjs';
import {appIcon} from '@ontomato/sdk/panel';
import {MapLibrary} from './map-library.mjs';
import {mapAddress,workspaceLocation,canAnalyze} from './maps.mjs';
import {defineComponent,watch,onBeforeUnmount,computed,h,ref,shallowRef} from 'vue';
import {createMapEditor} from '../../portable/entry.mjs';
import {selectionReport,mockOrders} from './selection.mjs';

const pageSize=5;
const tabs={objects:'全部对象',alerts:'告警及离线',orders:'模拟工单',maintenance:'检修'};
function matching(items,mode){
  if(mode==='orders')return items.flatMap(i=>i.orders.map(order=>({...i,order})));
  if(mode==='alerts')return items.filter(i=>i.alert);
  if(mode==='maintenance')return items.filter(i=>i.status==='检修');
  return items;
}
function createFocus(state){
  function clear(){
    state.highlightRows([]);
  }
  function highlight(items,locate=false){
    state.highlightRows(items);
    const first=items[0];
    if(!first)return;
    const rows=items.filter(i=>i.layer.id===first.layer.id).map(i=>i.row);
    if(locate)state.runtime.get(first.layer.map)?.locate(first.layer,rows);
  }
  return {highlight,clear};
}
function displayRow(item,locate,devices,orders){
  const {name,layer,id,kind,order,status,building}=item;
  const button=h('button',{type:'button',class:'chora-locate',disabled:!id,
    title:'在地图定位 '+name,onClick:()=>locate(item)},id||name);
  return h('tr',{key:JSON.stringify([layer.id,id,order?.id])},[
    h('td',button),h('td',kind||name),h('td',building||layer.name),
    devices?h('td',{class:item.alert?'chora-danger':''},status||'—'):null,
    orders?h('td',order?[h('strong',order.id),' · '+order.subject+' · '+order.status]:
      item.orders.length?item.orders.map(o=>o.id).join('、'):item.device&&kind?'—':'未绑定'):null]);
}
function table({entries,offset,locate,move,devices,orders}){
  const count=entries.length;
  if(!count)return h('p',{class:'chora-small'},'当前范围没有符合此分类的记录。');
  return h('div',{class:'chora-grid'},[
    h('table',[h('thead',h('tr',['定位','名称 / 类型',devices?'厂区 / 图层':'图层',...devices?['设备状态']:[],...orders?['模拟工单']:[]].map(t=>h('th',{scope:'col'},t)))),
      h('tbody',entries.slice(offset,offset+pageSize).map(i=>displayRow(i,locate,devices,orders)))]),
    count>pageSize?h('footer',[h('span',(offset+1)+'–'+Math.min(offset+pageSize,count)+' / '+count),
      h('button',{type:'button',disabled:offset===0,onClick:()=>move(-pageSize)},'上一页'),
      h('button',{type:'button',disabled:offset+pageSize>=count,onClick:()=>move(pageSize)},'下一页')]):null]);
}
function details(result,mode,offset,select,locate,move){
  const entries=matching(result.items,mode);
  const bound=result.summary.workOrders.kind==='模拟工单';
  const filters=Object.entries(tabs).filter(([k])=>k==='objects'||result.summary.deviceCount&&(k!=='orders'||bound));
  return h('section',{class:'chora-inspect','aria-label':'选区分析'},[
    h('div',{class:'chora-tabs'},[
      ...filters.map(([k,label])=>h('button',{type:'button','aria-pressed':mode===k,onClick:()=>select(mode===k?'':k)},
        k==='objects'&&result.summary.rows.length>1?
          label+' · '+result.summary.rows.length+' 个图层共 '+result.items.length+' 条记录（未去重）':
          label+' '+matching(result.items,k).length)),
      bound?h('span',{class:'chora-small'},'工单为应用内模拟数据'):null]),
    mode?table({entries,offset,locate,move,devices:!!result.summary.deviceCount,orders:bound}):null]);
}
const Selection=defineComponent({
  props:['refresh','api','analysis','shared','revision','state','source','output','fixture','domain','focus'],
  setup(props,{expose}){
    const historyData=createReplayData();
    let detach=[],layers,recorded,latest,legacy=false;
    function showPoints(sides,focus){
      hideOverlay();
      try{
        for(const [i,{id}] of props.state.p.maps.entries()){
          if(!sides[i].length)continue;
          const layer={id,focus,points:sides[i],rings:[],added:[],removed:[]};
          detach.push(props.state.runtime.get(id).attachOverlay(map=>attachTurns(map,layer)));
        }
      }catch(error){hideOverlay();throw error}
    }
    function hideOverlay(){
      for(const stop of detach)stop();
      detach=[];
    }
    function forget(){hideOverlay();layers=null;latest=null}
    function resetHistory(){forget();recorded=null;historyData.leave(props.state)}
    watch([()=>props.analysis,()=>props.source,()=>props.revision],resetHistory,{flush:'sync'});
    onBeforeUnmount(forget);
    expose({
      overlay(enabled,sets){
        hideOverlay();
        if(!enabled||props.analysis===false||!layers)return;
        const added=new Set(sets?.added),removed=new Set(sets?.removed);
        try{
          for(const layer of layers){
            const data=sets?{...layer,added:layer.added.filter(([id])=>added.has(layer.afterIds?.get(id)??id)),removed:layer.removed.filter(([id])=>removed.has(layer.beforeIds?.get(id)??id))}:layer;
            detach.push(props.state.runtime.get(layer.id).attachOverlay(map=>attachTurns(map,data)));
          }
        }catch(error){hideOverlay();throw error}
      },
      forget(){
        forget();
        if(legacy&&recorded&&props.analysis!==false)showPoints(recorded.sides,false);
      },
      latest(){resetHistory();return props.refresh?.()},
      refreshRows(data,analysis){
        if(historyData.active())throw Error('请先返回最新地图再刷新。');
        const state=props.state;
        if(Object.values(state.loading).some(Boolean))throw Error('地图正在加载，请稍后刷新');
        const changed=state.p.sources.some(s=>JSON.stringify(state.rows[s.id])!==JSON.stringify(data[s.id]));
        for(const s of state.p.sources)if(!Array.isArray(data[s.id]))throw Error('数据源不完整，已保留原图');
        const frame=analysis&&changed?captureView(state,props.source,props.revision):null;
        const before=frame?snapshot(state):null;
        const projected=projectColumns(state.p,data);
        const value=state.adapters.projectRows?.(projected)??projected;
        const after=before?evaluate({...state,rows:data,data:{value}},props.source,props.revision,frame):null;
        if(changed){
          select('');state.highlightRows([]);
          Object.assign(state.rows,data);
          if(!recorded)hideOverlay();
        }
        return {changed,pair:before&&after?[
          {...frame,objects:before,run:'@before'},{...frame,objects:after,run:'@latest'}]:null};
      },
      latestObjects(frame,data){
        if(props.analysis===false||!frame.objects)throw Error('无可比较的历史对象快照。');
        const projected=projectColumns(props.state.p,data);
        const value=props.state.adapters.projectRows?.(projected)??projected;
        const state={...props.state,rows:data,data:{value}};
        return evaluate(state,props.source,props.revision,{...frame,objects:undefined});
      },
      compare(a,b){
        if(props.analysis===false)throw Error('没有分析权限。');
        forget();
        const result=compareViews(props.state,props.source,props.revision,a,b);
        layers=result.layers;
        if(b.run==='@latest')latest=b.objects;
        return {sets:result.sets,sides:result.sides,sources:result.sources,key:result.key,label:result.label,modern:result.modern};
      },
      markChange(frame,ids,side){
        if(props.analysis===false||props.source!==frame.ref||frame.revision!==props.revision)return 0;
        const points=recordedPoints(frame.objects,ids,side);
        if(!points)return 0;
        showPoints(points,true);return ids.length;
      },
      mark(ids,side,useLatest){
        if(props.analysis===false)return 0;
        select('');
        if(!ids.length){hideOverlay();return 0}
        const basis=useLatest?latest:recorded;
        if(useLatest&&!basis)return 0;
        if(basis){
          const points=recordedPoints(basis,ids,side);
          if(!points)return 0;
          showPoints(points,true);
          focused.value={group:'turn',count:ids.length,grid:ids.length===1?ids[0]:null};
          return ids.length;
        }
        const count=markTurn(props.state,result.value?.grids,ids,side);
        if(count)focused.value={group:'turn',count,grid:ids.length===1?ids[0]:null};
        return count;
      },
      locateProof(frame,part,group,index){
        if(props.analysis===false||props.source!==frame.ref||props.revision!==frame.revision)return false;
        const target=proofLocation(props.state.p,frame,part,group,index);
        if(!target)return false;
        const {side,point}=target;
        const runtime=props.state.runtime.get(props.state.p.maps[side].id);
        if(!runtime)return false;
        runtime.close?.();
        runtime.attachOverlay(map=>{
          map.jumpTo({center:point.slice(1)},{synchronized:true});
          map.getContainer().scrollIntoView({block:'nearest'});
        });
        showPoints(props.state.p.maps.map((_,i)=>i===side?[point]:[]),true);
        return true;
      },
      capture(explain=false,freeze=false){
        if(props.analysis===false)return null;
        const frame=captureView(props.state,props.source,props.revision);
        if(frame){
          if(freeze)frame.dataset=captureDataset(props.state);
          const objects=snapshot(props.state);
          if(objects)frame.objects=objects;
          if(explain)frame.proof=pointProof(props.state,objects);
        }
        return frame;
      },
      apply(view){
        if(props.analysis===false||!props.state.p.maps.every(m=>props.state.runtime.has(m.id)))return false;
        const data=view.objects===undefined?null:checkSnapshot(view.objects);
        if(Object.values(props.state.loading).some(Boolean))return false;
        const apply=(s,v)=>applyView(s,props.source,props.revision,v);
        if(view.run){
          historyData.enter(props.state,view,(s,v)=>checkedView(s,props.source,props.revision,v),apply);
        }else{
          historyData.leave(props.state);
          apply(props.state,view);
        }
        hideOverlay();recorded=data;legacy=!view.dataset;
        if(legacy&&data)showPoints(data.sides,false);
        return true;
      }
    });
    const mode=ref(''),offset=ref(0),version=ref(''),result=shallowRef(null);
    const guide=inject('chora-direction-guide',null);
    if(guide){
      const active=computed(()=>props.analysis!==false&&guide.source.value===props.source&&
        guide.version.value===version.value&&!!result.value?.grids?.points?.size);
      watch(()=>active.value&&guide.open.value?result.value:null,(value,_,cleanup)=>{
        if(!value)return;
        let current=true;
        cleanup(()=>{current=false;guide.options.value=[];guide.message.value=''});
        const {sites,area}=centers(props.state,value.grids.summary.plans);
        guide.options.value=sites;
        guide.message.value='读取当前商圈门店…';
        readStores(props.api,area).then(stores=>{
          if(!current)return;
          guide.options.value=[...stores,...sites];
          guide.message.value=stores.length?'':'没有可用的现有门店，可点图取点。';
        }).catch(error=>{
          if(current)guide.message.value=[403,404].includes(error.status??error.http)?
            '当前账号无可读门店，可选择方案网点或点图取点。':'门店读取失败，可重新展开设置重试。';
        });
      });
      watch(()=>active.value&&guide.preview.value?
        [guide.preview.value,...props.state.runtime.values()]:null,(values,_,cleanup)=>{
        if(!values)return;
        const [config,...maps]=values;
        const stops=maps.map(runtime=>runtime.attachOverlay?.(map=>attachGuide(map,config)));
        cleanup(()=>stops.forEach(stop=>stop?.()));
      });
    }
    const binding=computed(()=>mockOrders(props.fixture,props.domain));
    const {clear,highlight}=createFocus(props.state);
    const focused=ref(null);
    function select(tab){
      if(tab&&!Object.hasOwn(tabs,tab))return;
      focused.value=null;mode.value=tab;offset.value=0;
      if(tab==='alerts'||tab==='orders'||tab==='maintenance')highlight(matching(result.value.items,tab));
      else clear();
    }
    let generation=0,rule=null,direction=null,source;
    function publish(value,next){
      direction=next;
      const summary={...value.summary};
      if(next){
        const report=summary.gridComparison;
        const groups=next.groups?.map(({label,count,ids})=>{
          const hits=new Set(ids);
          const subset=k=>report[k].filter(id=>hits.has(id));
          const sets={leftOnly:subset('leftOnly'),common:subset('common'),rightOnly:subset('rightOnly')};
          return {label,count,...sets,sizes:Object.fromEntries(Object.entries(sets).map(([k,v])=>[k,v.length]))};
        });
        summary.gridComparison={...report,evidence:{...report.evidence,direction:{...next,groups}}};
      }
      version.value=crypto.randomUUID();
      props.output(JSON.stringify({analysis:props.analysis,shared:props.shared,revision:props.revision,
        source:props.source,version:version.value,...summary,refreshSeconds:props.state.p.refreshSeconds??30}));
    }
    async function calculate(value){
      const request=++generation,stale=()=>generation!==request;
      select('');result.value=value;
      const points=value.grids?.points;
      if(!points?.size||props.analysis===false||!props.api){publish(value,null);return}
      if(rule){publish(value,partition(points,rule));return}
      publish(value,{available:false,loading:true,reason:'正在核对可读分区字段…'});
      let next;
      try{
        const lookup=await readZones(props.api,new Set(points.keys()),stale);
        next=lookup.zones?partition(points,null,lookup.zones):lookup;
      }catch(error){
        next={available:false,reason:[403,404].includes(error.status)?'本账号没有可用的分区字段，请指定中心点。':'分区读取失败，请重试或指定中心点。'};
      }
      if(!stale()){if(focused.value?.group!=='turn')select('');publish(value,next)}
    }
    watch([()=>selectionReport(props.state,binding.value),()=>props.analysis],([value])=>{
      if(source!==props.source){source=props.source;rule=null}
      void calculate(value);
    },{immediate:true});
    watch(()=>props.focus,raw=>{
      if(!raw)return;
      let action;
      try{action=JSON.parse(raw)}catch{return}
      if(action?.version!==version.value)return;
      if(action.tab==='clearGrid'){select('');return}
      if(action.tab==='directionRule'){
        if(props.analysis===false||!result.value?.grids?.points)return;
        if(action.rule!==null&&!validRule(action.rule))return;
        rule=action.rule&&{center:action.rule.center,parts:action.rule.parts,radius:action.rule.radius};
        void calculate(result.value);return;
      }
      if(isGridGroup(action.tab)||action.tab==='all'){
        const group=direction?.groups?.find(g=>g.label===action.zone);
        if(action.zone!=null&&!group)return;
        const target=result.value?.grids?.focus?.(action.tab,action.grid,group?.ids);
        if(!target)return;
        mode.value='';
        props.state.highlightRows(target.items,target.layerIds);
        focused.value={group:action.tab,zone:action.zone,count:target.count,grid:action.grid};
      }else if(Object.hasOwn(tabs,action.tab))select(action.tab);
    });
    onBeforeUnmount(()=>{generation++;clear();props.output(null)});
    return ()=>focused.value?h('section',{class:'chora-inspect chora-tabs','data-grid-focus':focused.value.group,role:'status'},[
      h('strong',({turn:'跨轮次对比',all:'两侧去重',leftOnly:'左侧独有',common:'两侧共有',rightOnly:'右侧独有'})[focused.value.group]+(focused.value.zone?' · '+focused.value.zone:'')),
      h('span',focused.value.count?'已高亮 '+(focused.value.grid||focused.value.count+' 个对象'):'没有匹配的网格'),
    ]):result.value?.summary.drawn?details(result.value,mode.value,offset.value,select,
      item=>highlight([item],true),delta=>{offset.value+=delta}):null;
  }
});
import {businessTiles} from './business-tiles.mjs';
import {removeTiles} from './business-store.mjs';
export const ChoraMapEditor=createMapEditor(Selection,{personalLibrary,personalDialog,deletePersonal,businessTiles,removeTiles,pointDrafts,updatePointDraft,startDialog,firstDesignDialog,firstCompareDialog,publishComparisonApp,archiveEntry,MetricTools,StylePicker,quickLink,ShareDialog,location:workspaceLocation,analysis:canAnalyze,registry,options,Maker,Recovery,readGraph,studio,MapLibrary,mapAddress,appIcon,editorStyle,thumbnail,directoryImageStore,savedDirectoryImage,conversationPreview,recoverMaps,mapAccess,createAccessTransport,analysisSources,rememberAnalysis});
