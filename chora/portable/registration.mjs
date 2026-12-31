import {editorPanel,editorId,viewerId,panel} from './protocol.mjs';
import {mapGroup} from '../src/component-purpose.mjs';
export const packageName='chora-editor';
export {canonicalName as agentName,skillName} from '../geo-agent/identity.mjs';
export const editor={panel:editorPanel,projection:'chora-editor-map'};
const text={kind:'scalar',type:'string'};
const inputs={sourceRef:text,proposal:text};
const outputs={editorState:text};
const ports={props:[],events:[],slots:[]};
const base={module:packageName,role:'presentation',ports};
export const standardComponents=[
 {...base,componentId:editorId,exportName:'ChoraMapEditor',meaning:'Chora · 对话地图编辑器，打开当前会话定义，核对修改并单独保存和发布。',
   config:[],inputs,outputs,data:{}},
 {...base,componentId:viewerId,exportName:'ChoraPublishedMap',meaning:'Chora · 正式地图，按访问者权限读取绑定对象。',
   config:[{name:'definition',type:'string',required:true,description:'chora-map-v1 地图声明'},
     {name:'baseRevision',type:'string',required:true,description:'草稿或正式版本的来源修订'}],
   inputs:{},outputs:{},data:{'*':{results:['panelRecordQuery'],required:false,runtimeParams:['size','filters','cursor']}}}
];
export const mapComponents=standardComponents.map(({module,role,...rest})=>({module,role,group:mapGroup,...rest}));
export const grouped=typeof CHORA_MAP_GROUP==='undefined'||CHORA_MAP_GROUP;
export const components=grouped?mapComponents:standardComponents;
const name='Chora 地图';
const state={sourceRef:{type:text,deepLink:true,default:null},proposal:{type:text,default:null},editorState:{type:text,default:null}};
export const registration={
 projection:{name,description:name,visibility:'private',componentId:editorId,inputs,outputs,data:{},operations:{},config:{}},
 panel:panel(name,editor.projection,state,{inputs:{sourceRef:{state:'sourceRef'},proposal:{state:'proposal'}},
   outputs:{editorState:{state:'editorState'}}})
};
