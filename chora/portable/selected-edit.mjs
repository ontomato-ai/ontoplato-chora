import {chartCommand} from '../src/multi/chart-mode.mjs';
import {frames} from '../src/multi/free-geometry.mjs';
import {mapCommand} from './map-actions.mjs';
import {plain,byId,kinds,widgetKinds,nameOf} from '../src/multi/model.mjs';
import {canonical} from '../src/multi/contract.mjs';
import {layerColor} from '../src/multi/revise.mjs';
import {reorder} from '../src/multi/layer-order.mjs';
import {portablePlan} from './protocol.mjs';
import {sameConfig} from '../src/spatial-assets.mjs';

export function selection(s){
 const ui=s.adapters?.studio;
 if(!ui)return null;
 const {p}=s;
 if(ui.mode==='组件')return byId(p.nodes,ui.selected)??p.nodes[0]??null;
 if(ui.mode==='地图')return byId(p.maps,ui.mapId)??p.maps[0];
 if(ui.mode==='图层')return byId(p.layers,s.active.value)??p.layers.at(-1)??null;
 return null;
}
const schemes={落日:'Sunset',多彩:'Prism',鲜明:'Bold',青红:'TealRose',柔和:'Safe'};
const sides={左侧:'left',左边:'left',右侧:'right',右边:'right',上方:'top',顶部:'top',底部:'bottom',下方:'bottom',下面:'bottom'};
const paintable=['Point','Line','Polygon','Choropleth','Column','Arc','Cluster','H3','Quadbin'];
function numeric(layer,text){
 const m=/^(不透明度|透明度|半径|柱子半径|热区半径|高度倍数|高度倍率|高度|线宽|动画速度|速度|字号|大小|尺寸|最小缩放|最大缩放)(?:改成|改为|调到|设为|设置为|调成|为)?(\d+(?:\.\d+)?)(%|米|像素|倍)?$/.exec(text);
 if(!m)return false;
 const [,name,raw,unit]=m;
 const n=Number(raw),type=layer.type;
 if(['不透明度','透明度'].includes(name)){
   if(unit&&unit!=='%')throw Error('请使用百分比，例如不透明度 70%。');
   const ratio=unit||n>1?n/100:n;
   if(ratio>1)throw Error('请输入 0% 到 100% 的数值。');
   layer.opacity=name==='透明度'?1-ratio:ratio;
   return true;
 }
 const rule=[
   [/^(半径|柱子半径|热区半径)$/,'radius',1,500,['Column','Heatmap','Cluster'],type==='Column'?'米':'像素'],
   [/^高度/,'height',0,1000,['Column','H3','Quadbin','Arc'],'倍'],
   [/速度/,'speed',0,5,['Arc'],'倍'],[/线宽/,'width',0,30,['Line','Arc','Point','Cluster','Polygon','Choropleth','H3','Quadbin'],'像素'],
   [/字号/,'fontSize',8,40,paintable,'像素'],[/大小|尺寸/,'size',1,100,['Point','Cluster','VectorTile'],'像素'],
   [/最小缩放/,'minZoom',0,22],[/最大缩放/,'maxZoom',0,22]
 ].find(([pattern])=>pattern.test(name));
 if(!rule)return false;
 const [,key,min,max,types,expected]=rule;
 if(types&&!types.includes(type))throw Error('当前图层不支持'+name+'。');
 if(n<min||n>max||unit&&unit!==expected)throw Error(name+'范围为 '+min+'–'+max+(expected??'')+'。');
 layer[key]=n;
 return true;
}
function paint(layer,text){
 const match=/^(起点颜色|终点颜色|描边颜色|文字颜色|颜色|配色|色板)?(?:改成|改为|设为|换成|设置为|用)(.+)$/.exec(text);
 if(!match)return false;
 const [,name,value]=match;
 if(Object.hasOwn(schemes,value)&&!['RasterTile','VectorTile'].includes(layer.type)){
   layer.palette=schemes[value];return true;
 }
 const color=layerColor(value);
 if(!color||!paintable.includes(layer.type))return false;
 if(name==='终点颜色'||name==='起点颜色'){
   if(layer.type!=='Arc')return false;
 }
 if(name==='描边颜色'&&!['Point','Polygon','H3','Cluster','Quadbin','Choropleth'].includes(layer.type))return false;
 if(name==='终点颜色'||name==='描边颜色')layer.stroke=color;
 else if(name==='文字颜色')layer.labelColor=color;
 else{layer.color=color;delete layer.palette;delete layer.category}
 return true;
}
function layerChange(p,l,text){
 if(numeric(l,text)||paint(l,text))return true;
 if(/^(显示|打开|隐藏|关闭)$/.test(text)){l.visible=['显示','打开'].includes(text);return true}
 if(/^(上移|下移|置顶|置底|移到最上面|移到最下面)(一层)?$/.test(text)){
   const direction=/上|顶/.test(text)?1:-1;
   for(let i=0;i<p.layers.length;i++){
     const next=reorder(p.layers,l,direction);
     if(next===p.layers)break;
     p.layers=next;
     if(/^[上下]移/.test(text))break;
   }
   return true;
 }
 if(/^(关闭|隐藏|打开|显示)(弹窗|详情卡|点击|悬停|标签)$/.test(text)){
   const enabled=/^(打开|显示)/.test(text);
   if(text.endsWith('标签')){
     if(enabled)throw Error('请在标签中选择要显示的内容。');
     delete l.label;
   }else if(text.endsWith('悬停'))l.infoHover=enabled?'on':'off';
   else if(text.endsWith('点击'))l.click=enabled;
   else l.popup=enabled;
   return true;
 }
 const label=/^(?:标签改为|标签显示|显示标签)(.+)$/.exec(text);
 if(!label)return false;
 const fields=Object.entries(byId(p.sources,l.source)?.display?.labels??{}).filter(([,v])=>v===label[1]);
 if(fields.length!==1)throw Error('请在标签中选一个已有字段。');
 l.label=fields[0][0];
 return true;
}
function widgetChange(n,text){
 if(chartCommand(n,text.replace(/^(?:这张图表|这张图|这个图表|图表|图)/,'')))return true;
 const kind=canonical(nameOf(n.component));
 const place=/^(?:放在|放到|移动到|移到)(?:地图)?(.+)$/.exec(text);
 if(place&&Object.hasOwn(sides,place[1])){delete n.panel;n.side=sides[place[1]];return true}
 const size=/^(宽度|高度|字号)(?:改为|改成|设为|调到)?(\d+)(?:像素)?$/.exec(text);
 if(size){
   if(size[1]==='字号'&&kind!=='ChoraFormula')return false;
   (n.cardStyle??={})[({宽度:'width',高度:'height',字号:'fontSize'})[size[1]]]=Number(size[2]);return true;
 }
 const m=/^(?:数字颜色|配色|颜色|色板)?(?:改成|改为|设为|换成)(.+)$/.exec(text);
 if(m&&kind==='ChoraFormula'&&layerColor(m[1])){(n.cardStyle??={}).color=layerColor(m[1]);return true}
 if(m&&['ChoraCategory','ChoraBar','ChoraPie'].includes(kind)&&Object.hasOwn(schemes,m[1])){n.config.palette=schemes[m[1]];return true}
 if(kind==='ChoraCategoryControl'&&n.config.initialValue===undefined&&/^(打开|关闭)多选$/.test(text)){
   n.config.multiple=text.startsWith('打开');return true;
 }
 return false;
}
export function selectedEdit(s,request,allowSame=false){
 const target=selection(s);
 if(!target)return null;
 const p=plain(s.p);
 const kind=target.type?'layers':target.component?'nodes':'maps';
 const item=byId(p[kind],target.id);
 const key=target.type?kinds[target.type]:target.component?widgetKinds[canonical(nameOf(target.component))]:'地图';
 const names=[target.name,target.id,key,'这个','它',target.type?'图层':target.component?'组件':'地图',
   ...target.type==='Column'?['三维柱子','柱子']:[]].filter(Boolean).sort((a,b)=>b.length-a.length);
 let text=request.trim().replace(/[。！]$/u,'').replace(/^请(?:帮我)?/,'').replace(/^(?:把|将)/,'').replace(/^(当前选中的?|选中的?|当前)/,'');
 text=text.replace(/^(图层|组件|地图)(?:中|内)的?/,'').replace(/[,，]\s*(其余|其他)(?:设置|配置|属性)?(?:保持)?不变$/,'');
 if(kind==='maps'&&text==='视角设为默认')text='当前视角设为默认';
 const prefix=kind==='layers'&&/^线宽/.test(text)?null:names.find(v=>text.startsWith(v));
 if(prefix)text=text.slice(prefix.length).replace(/^的/,'');
 text=text.replace(/^的/,'');
 if(!/^(标题|改名|重命名)/.test(text))text=text.replace(/\s+/g,'');
 const rename=/^(?:标题改为|标题改成|改名为|重命名为)([^，。；]{1,80})$/.exec(text);
 const size=p.freeBoard&&kind!=='layers'&&/^(宽度|高度)(?:改成|改为|设为|调到|调整为)?(\d+(?:\.\d+)?)(%|像素)?$/.exec(text);
 if(size){
   if(item.freeBox?.locked)throw Error('位置已锁定，请先解锁。');
   const width=size[1]==='宽度';
   if(width?size[3]!=='%':size[3]==='%')throw Error('自由布局请用百分比设置宽度、像素设置高度。');
   item.freeBox={...frames(p).get(item.id),[width?'w':'h']:Number(size[2])*(width?10:1)};
 }else if(p.freeBoard&&kind==='nodes'&&/^(?:放在|放到|移动到|移到)/.test(text)){
   throw Error('请拖动标题定位，或用逗号分开多项修改后预览排版。');
 }else if(rename)item.name=rename[1];
 else if(kind==='maps'){
   if(!mapCommand(s,item,text))return null;
 }else if(!(kind==='layers'?layerChange(p,item,text):widgetChange(item,text)))return null;
 const locked=s.adapters.studio.locked;
 if(kind==='layers'&&locked?.size&&(
   locked.has(item.id)||s.p.layers.some((l,i)=>locked.has(l.id)&&p.layers[i].id!==l.id)
 ))throw Error('请先解锁图层。');
 const next=portablePlan(p);
 if(!allowSame&&sameConfig(next,s.p))throw Error('已经是这个设置了。');
 return {next,kind,id:item.id};
}
export function applySelected(s,edit){
 if(edit.kind==='maps')Object.assign(byId(s.p.maps,edit.id),byId(edit.next.maps,edit.id));
 else s.p[edit.kind]=edit.next[edit.kind];
}

// For an explicit chart switch, only use the validated user edit. No other
// model-proposed fields may be applied, including a second operation.
function confirmedSwitch(s,direct,answer){
 if(direct?.kind!=='nodes')return null;
 const before=selection(s),after=byId(direct.next.nodes,direct.id);
 if(before.component===after.component&&before.config.mark===after.config.mark)return null;
 const text=answer.replace(/[“”「」\s]/g,'').replace(/[。！]$/,'');
 if(/不要|不应|不能|无法|不可|失败|未能|拒绝|取消|删除|保存|发布|覆盖|授权|脚本|[?？]/.test(text))return null;
 const parts=text.split(/[，,；;。]/);
 const instruction=parts.shift();
 // Ignore preservation notes, never interpret them as additional edits.
 if(parts.some(v=>!(/^(?:并且?|且|同时)?(?:保留|保持|维持|沿用|不改变|不修改|不更改|不变更)/.test(v)||/不变$/.test(v))||
    /(?:切换|换成|改成|改为|改到|改名|设为|增加|新增|移除|调整|隐藏|执行|修改为)/.test(v)))return null;
 const op=instruction.replace(/^(?:请)?(?:把|将)?(?:当前|现在)?(?:选中|所选)?的?(?:这个|该)?(?:统计|可视化|图表)?(?:组件|图表|图形|柱状图|饼图|分类排行)?/,'');
 const candidate={...plain(before)};
 if(!chartCommand(candidate,op))return null;
 if(!sameConfig(candidate,after))throw Error('助手回复与输入不一致，未修改。');
 return direct;
}
export function assistantEdit(s,request,answer){
 if(typeof request!=='string'||/(?:保存|发布|删除|不要|不用|别改|取消|移除|覆盖|并且|然后|同时)/.test(request))return null;
 const direct=selectedEdit(s,request);
 const confirmed=confirmedSwitch(s,direct,answer);
 if(confirmed)return confirmed;
 const reply=selectedEdit(s,answer);
 if(direct&&reply&&!sameConfig(direct.next,reply.next))throw Error('助手回复与输入不一致，未修改。');
 if(!reply)return null;
 const numbers=str=>str.match(/\d+(?:\.\d+)?/g)?.map(Number)??[];
 if(numbers(request).some(v=>!numbers(answer).includes(v)))throw Error('助手回复中的数字与输入不同，未修改。');
 return reply;
}
