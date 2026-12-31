import {defaultMapConfig} from './default-map-config.mjs';
import React from 'react';
import {language,t,mapLocale} from './locale.mjs';
import {createRoot} from 'react-dom/client';
import {Provider} from 'react-redux';
import {applyMiddleware,combineReducers,createStore} from 'redux';
import {KeplerGlSchema} from '@kepler.gl/schemas';
import KeplerGl from '@kepler.gl/components';
import {initApplicationConfig} from '@kepler.gl/utils';
import reducer,{enhanceReduxMiddleware} from '@kepler.gl/reducers';
import {addDataToMap,wrapTo} from '@kepler.gl/actions';
import {getLayerOrderCommand,getLayerOptionsCommand,getSetLayerOptionsCommand} from '@kepler.gl/mcp';
import {z} from 'zod';
import {stations,initial,validated,defaults} from './data.mjs';
import * as maplibregl from 'maplibre-gl';
import {registerAmap,amapStyle} from './amap.mjs';
import {globalStyle} from './base.mjs';
const assetUrl=path=>new URL(path,location.href).href;
initApplicationConfig({showInlineTilesetExamples:false,cdnUrl:assetUrl('./kepler'),sqlJsUrl:assetUrl('./wasm/sql/'),parquetWasmUrl:assetUrl('./wasm/parquet_wasm_bg.wasm')});
const host=document.querySelector('#root');
const status=text=>{document.querySelector('#status').textContent=text};
const store=createStore(combineReducers({keplerGl:reducer.initialState({uiState:{locale:language==='zh-CN'?'cn':'en'}})}),applyMiddleware(...enhanceReduxMiddleware()));
const root=createRoot(host);
registerAmap(maplibregl);
const styles=[{id:'global',label:'OpenFreeMap',style:globalStyle(),url:assetUrl('./global-style.json')},
  {id:'amap',label:'高德地图',style:amapStyle(),url:assetUrl('./amap-style.json')}];
const localeMessages={en:{},cn:{modal:{loadData:{pasteData:'粘贴数据',pasteLabel:'粘贴数据',autoCreateLayers:'自动创建图层',autoCreateLayersInfo:'根据数据字段自动创建地图图层。',readyToAdd:'可以添加',processingLayers:'正在处理图层数据',storageShort:'从存储加载',pasteHelp:'支持 <strong>GeoJSON</strong>、含表头的 <strong>CSV</strong> 和 <strong>H3 单元编号</strong>。',pasteHelpWithoutH3:'支持 <strong>GeoJSON</strong> 和含表头的 <strong>CSV</strong>。'}}}};
function draw(){root.render(<Provider store={store}><KeplerGl localeMessages={localeMessages} id="lab" width={host.clientWidth} height={host.clientHeight} mapStyles={styles} mapStylesReplaceDefault bottomMapContainerProps={{locale:mapLocale}} theme="dark"/></Provider>)}
const resize=new ResizeObserver(draw);resize.observe(host);draw();
const state=()=>store.getState().keplerGl.lab;
const dispatch=action=>store.dispatch(wrapTo('lab',action));
const ontology=new URLSearchParams(location.search).get('source')==='ontology';
document.title=t('Kepler.gl 地图编辑器','Kepler.gl map editor');
status(t('正在加载地图编辑器…','Loading map editor…'));
let socket;
function loadDataset(rows,label,device,saved=null){
  const fields=device?['id','name','latitude','longitude','status']:['name','latitude','longitude','value'];
  const data={fields:fields.map(name=>({name,type:['longitude','latitude','value'].includes(name)?'real':'string'})),rows:rows.map(row=>fields.map(name=>row[name]??null))};
  const config=saved??defaultMapConfig(rows[0],device,styles[0].id);
  if(saved?.config.mapStyle?.styleType==='local')saved.config.mapStyle.styleType='global';
  dispatch(addDataToMap({datasets:{info:{id:'sites',label},data},options:{centerMap:!saved&&device&&rows.length>1},config}));
  status(label+' · '+rows.length+t(' 条记录',' records'));connect();
}
const unsubscribe=store.subscribe(()=>{
  if(!state())return;
  unsubscribe();
  queueMicrotask(()=>{
    if(!ontology){loadDataset(stations.map(s=>({...s,longitude:s.lon,latitude:s.lat})),t('海淀合成站点','Haidian sample stations'),false);return}
    bindDeviceMap();

  });
});
function bindDeviceMap(){
  const button=document.querySelector('#save-map');
  button.textContent=t('保存到本体','Save to ontology');
  button.hidden=false;
  button.disabled=true;
  let previous, timer, panel;
  const reload=t('请重新打开发生问题的设备图层编辑页，核对本域配置。','Reopen the device layer editor to check the domain configuration.');
  function receive(event){
    if(event.origin!==location.origin||event.source!==parent)return;
    const msg=event.data;
    if(msg?.kind==='load-map'){
      try{
        if(msg.failed)throw Error('read');
        const saved=msg.config?JSON.parse(msg.config):null;
        if(saved){panel=saved.config.ontoPlatoPanel;delete saved.config.ontoPlatoPanel}
        loadDataset(msg.rows,msg.type,true,saved);
        previous=msg.revision;
        button.disabled=false;
        if(msg.config)status(t('已打开本域保存的地图配置','Loaded the saved domain map'));
      }catch{status(t('本体地图配置读取失败。','Failed to load the ontology map. ')+reload)}
    }else if(msg?.kind==='save-map'){
      clearTimeout(timer);
      if(msg.conflict||msg.failed){status(t('保存未确认。','Save not confirmed. ')+reload);return}
      previous=msg.revision;
      button.disabled=false;
      status(t('已保存到当前域本体','Saved to this domain’s ontology'));
    }
  }
  button.onclick=()=>{
    if(Object.keys(state().visState.datasets).some(id=>id!=='sites')){
      status(t('仅支持保存本体设备图层，请先移除临时导入的数据集。','Remove imported datasets before saving ontology device layers.'));return;
    }
    const saved=KeplerGlSchema.getConfigToSave(state());
    if(Object.keys(saved.config.mapStyle?.mapStyles||{}).length){
      status(t('保存设备地图前请选择内置底图并移除自定义底图。','Select the built-in basemap and remove custom basemaps before saving.'));return;
    }
    if(panel)saved.config.ontoPlatoPanel=panel;
    const config=JSON.stringify(saved);
    if(config.length>250000){status(t('配置过大，请减少图层或筛选条件。','Configuration too large. Reduce layers or filters.'));return}
    button.disabled=true;
    status(t('正在保存…','Saving…'));
    timer=setTimeout(()=>status(t('保存结果未知。','Save outcome unknown. ')+reload),55000);
    parent.postMessage({kind:'editor-save',previous,revision:crypto.randomUUID(),config},location.origin);
  };
  window.addEventListener('message',receive);
  parent.postMessage({kind:'editor-ready'},location.origin);
}
function connect(){
  const q=new URLSearchParams(location.search),token=q.get('mcp'),port=q.get('mcpPort')||'8765';
  if(!token || !/^\d{1,5}$/.test(port)) return;
  history.replaceState(null,'',location.pathname);
  const ctx={getVisState:()=>state().visState,dispatch};
  const commands=[getLayerOrderCommand(ctx),getLayerOptionsCommand(ctx),getSetLayerOptionsCommand(ctx),{
    id:'lab.apply-deck-json',description:'Apply the two-layer deck.gl style to the OntoPlato preview in this browser. Read lab.get-deck-json first.',inputSchema:z.object({config:z.unknown()}),
    execute:(_,input)=>{const config=validated(input.config);localStorage.setItem('chora.deck',JSON.stringify(config));return {success:true,data:{config}}}
  },{
    id:'lab.get-deck-json',description:'Read current validated deck.gl style for the local browser preview.',inputSchema:z.object({}),
    execute:()=>({success:true,data:{config:JSON.parse(localStorage.getItem('chora.deck')||localStorage.getItem('carto-lab.deck')||JSON.stringify(defaults))}})
  }];
  socket=new WebSocket('ws://127.0.0.1:'+port+'/ws?token='+encodeURIComponent(token));
  socket.onopen=()=>{socket.send(JSON.stringify({type:'hello',app:{name:'OntoPlato Chora'},commands:commands.map(c=>({id:c.id,description:c.description,inputSchema:z.toJSONSchema(c.inputSchema)}))}));status(t('Kepler MCP 已连接 · 可操作编辑器与 deck.gl 预览','Kepler MCP connected · editor and deck.gl preview ready'))};
  socket.onclose=()=>status(t('MCP 已断开 · 编辑器仍可手动操作','MCP disconnected · manual editing is available'));
  socket.onmessage=async({data})=>{const msg=JSON.parse(data);if(msg.type!=='call')return;let result;try{
    const cmd=commands.find(c=>c.id===msg.tool);if(!cmd)throw Error('工具未开放');
    result=await cmd.execute({},cmd.inputSchema.parse(msg.input));
  }catch(e){result={success:false,error:e.message}}
    socket.send(JSON.stringify({type:'result',callId:msg.callId,result:{...result,commandId:msg.tool}}));
  };
}
addEventListener('pagehide',()=>{resize.disconnect();socket?.close();root.unmount()},{once:true});
