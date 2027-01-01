import {scenes,allowsTour} from './map-scene.mjs';
// New tool inputs only. History replays the accepted config without normalization.
const fleetScenes=scenes.filter(s=>!['flat','globe'].includes(s));
const globeScenes=['globe',...fleetScenes.filter(s=>s!=='track')];

const layout=['dashboard','immersive'];
const fix='scene 和 presentation 与 type、view 同级；船型和采样列由系统核验，不传 view.fleet、typeField、sequence 或 samples。';

function move(layer,view,key,target,valid,changes){
 if(!Object.hasOwn(view,key))return;
 const value=view[key];
 if(!valid.includes(value))throw Error('请核对 view.'+key+'，可用值为 '+valid.join('/')+'。'+fix);
 const current=layer[target];
 // A generic globe can be refined by an explicit globe mode, never a flat map.
 const refinement=key==='fleet'&&current==='globe'&&globeScenes.includes(value);
 if(current!==undefined&&current!==value&&!refinement)
   throw Error('请核对 '+target+' 与 view.'+key+' 冲突。'+fix+'若需要 '+value+'，用图层顶级 '+target+'="'+value+'"；若选 flat 或 track 则移除 presentation。');
 changes.push({from:'view.'+key,to:target,value,previous:current??null});
 layer[target]=value;
 delete view[key];
}

export function sceneInput(layers){
 const corrections=[];
 const config=layers.map((input,index)=>{
   if(!input||typeof input!=='object'||Array.isArray(input))throw Error('请核对图层对象');
   const layer={...input};
   const changes=[];
   if(Array.isArray(input.widgets))layer.widgets=input.widgets.map((w,i)=>{
     if(w?.component!=='ChoraTable'||!Array.isArray(w.config?.columns))return w;
     const {columns,...rest}=w.config;
     if(Object.hasOwn(rest,'displayColumns')||!columns.length||!columns.every(k=>typeof k==='string')||new Set(columns).size!==columns.length)
       throw Error('请核对 ChoraTable.config.columns，只接受不重复的授权字段名数组，不可重复声明 displayColumns');
     const path='widgets['+i+'].config.';
     changes.push({from:path+'columns',to:path+'displayColumns',previous:columns,value:JSON.stringify(columns)});
     return {...w,config:{...rest,displayColumns:JSON.stringify(columns)}};
   });
   if(input?.view?.component==='ChoraPointLayer'){
     const view={...input.view};
     move(layer,view,'scene','scene',scenes,changes);
     move(layer,view,'fleet','scene',fleetScenes,changes);
     move(layer,view,'presentation','presentation',layout,changes);
     if(['typeField','sequence','samples'].some(key=>Object.hasOwn(view,key)))
       throw Error('请核对船位绑定。'+fix+'点图层最小写法为 view={"component":"ChoraPointLayer"}。');
     layer.view=view;
   }
   if(layer.scene!==undefined&&!scenes.includes(layer.scene))throw Error('请核对 scene，可用值为 '+scenes.join('/')+'。');
   if(layer.presentation!==undefined&&(!layout.includes(layer.presentation)||!globeScenes.includes(layer.scene)))
     throw Error('请核对三维展示布局。flat 和 track 不传 presentation；球面场景可选 immersive 或 dashboard。'+fix);
   if(fleetScenes.includes(layer.scene)&&(layer.view?.live||layer.view?.adaptive||
      Array.isArray(layer.widgets)&&layer.widgets.some(w=>w?.component==='ChoraPlayback')))
     throw Error('请核对船位场景，不能与 live、adaptive 或 ChoraPlayback 并用。逐船序列由场景自动绑定。');
   if(changes.length)corrections.push({index,changes});
   return layer;
 });
 return {config,corrections};
}

export function sceneGuidance(sources,question){
 const fleet=sources.filter(s=>s.options?.fleet);
 if(!fleet.length)return '';
 const replay=fleet.some(s=>s.options.fleet.scenes.includes('follow'));
 const models=fleet.map(s=>s.options.fleet.model).filter(Boolean);
 return '可用模型 '+models.join('/')+'。飞机和车辆沿用相同场景枚举，回放使用 voyage，近看单一目标用 follow。实时或已有 ChoraPlayback 时按目标选 flat 或 globe，保留已有控件，不新增时钟。按各来源 options.fleet.scenes 选择，位置分布、查找与分类用 flat，静态船模用 fleet。'+
   (replay?'历史航行选 track 或 voyage；单船近看沿途用 follow，系统按有效轨迹选船，不虚构速度阈值。'+
     (allowsTour(question)?'无人操作、从全域轮流近看多个对象用 tour。':'本轮不选 tour。')+'船位演示可用 presentation="immersive"。':'')+
   fix+'动态船位场景只需 view={"component":"ChoraPointLayer"}，不加 ChoraPlayback、live、adaptive。';
}
