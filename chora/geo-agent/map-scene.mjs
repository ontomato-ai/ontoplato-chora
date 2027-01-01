import {defaultControls} from '../src/multi/contract.mjs';
import {samplesOf} from '../src/multi/observations.mjs';
import {fleetFields} from '../src/multi/globe/mobile-profile.mjs';
export {fleetFields};

import {mobileModels} from '../src/multi/globe/mobility.mjs';
export const scenes=['flat','globe','fleet','track','voyage','follow','tour'];
const flat=/二维|2d|平面图|(?:不要|不用|无需|关闭)(?:用)?(?:三维|3d)/i;
const globe=/三维地球|地球仪|球面|3d(?!柱)|三维(?!柱)|立体地图|全球飞入/i;
const motion=/回放|复盘|航迹|轨迹|时间轴|跟拍|跟随|环绕|运镜|巡航|飞入/;
const tour=/自动(?:切换目标|巡航|运镜|导览)|环绕|轮巡/;
// An unattended briefing permits the model to choose a tour, but never forces one.
const briefing=/无人值守|不用.{0,6}(?:操作|点选|切换)|无需.{0,6}(?:操作|点选|切换)|自行切换|轮流.{0,8}(?:展示|观察|看看)|自动演示|大屏轮播/;
const manual=/(?:不要|无需|关闭|不用|禁止|手动).{0,5}(?:运镜|巡航|环绕|切换目标|轮巡)|(?:只|仅|全程).{0,5}(?:一艘|一架|一辆|单车|单船|同一目标)/;
export function allowsTour(q){
 return (tour.test(q)||briefing.test(q))&&!manual.test(q);
}
function checkPresentation(choices){
 for(const c of choices)if(c.presentation!==undefined&&(!['immersive','dashboard'].includes(c.presentation)||!['globe','fleet','voyage','follow','tour'].includes(c.scene)))
   throw Error('请核对三维展示布局');
}

// Record the decision on new requests only. Older attachments keep their original hash.
export function sceneChoices(config,question){
 const q=question.normalize('NFKC').replace(/《[^》]*》/g,'');
 if(config.some(c=>c.scene==='tour')&&!allowsTour(q))
   throw Error('请核对自动运镜意图');
 checkPresentation(config);
 if(!config.length)return config;
 if(config.length!==1||config[0].view?.live||config[0].widgets?.some(w=>w.component==='ChoraPlayback')){
   const primary=config.findIndex(c=>c.scene!==undefined);
   const scene=flat.test(q)?'flat':globe.test(q)?'globe':undefined;
   if(!scene)return config;
   return config.map((c,i)=>{
     if(i!==Math.max(0,primary))return c;
     const result={...c,scene};
     if(scene==='flat')delete result.presentation;
     return result;
   });
 }
 const [layer]=config;
 const point=!layer.view||layer.view.component==='ChoraPointLayer';
 const requested=layer.scene;
 if(requested!==undefined&&!scenes.includes(requested))throw Error('请核对地图场景');
 const mobile=/船舶|船队|船只|航运|船模|\bAIS\b/i.test(q)||['voyage','follow','track','tour','fleet'].includes(requested);
 const playback=point&&mobile&&!layer.widgets?.some(w=>w.component==='ChoraPlayback')&&
   (motion.test(q)||['voyage','follow','track','tour'].includes(requested));
 let scene=requested;
 if(/(?:不要|无需|关闭|不用).{0,3}(?:回放|轨迹|时间轴)|仅看位置/.test(q))scene=!flat.test(q)&&globe.test(q)?'globe':'flat';
 else if(flat.test(q))scene=playback?'track':'flat';
 else if(playback&&tour.test(q)&&allowsTour(q)&&!/不要|无需|关闭|不用|手动/.test(q))scene='tour';
 else if(playback&&/跟随|跟拍/.test(q)&&!/不要|无需|关闭|不用/.test(q))scene='follow';
 else if(globe.test(q)&&!['tour','follow','voyage','fleet'].includes(scene))scene=playback?'voyage':'globe';
 else if(!scene&&playback)scene='voyage';

 if(!scene)return config;
 const result={...layer,scene};
 if(scene==='flat'||scene==='track')delete result.presentation;
 return [result];
}

const gapMs=15*60*1000;
function sequence(source,rows,profile){
 const candidates=Object.keys(source.display.labels).filter(k=>rows.every(r=>typeof r[k]==='string'&&r[k].startsWith('[[')));
 const valid=[];
 for(const field of candidates){
   let first=Infinity,last=-Infinity,target,score=-1;
   try{
     for(const row of rows){
       const fixes=samplesOf(row[field]),[end,x,y]=fixes.at(-1);
       const elevated=fixes[0].length===6;
       if((elevated&&!profile?.altitude)||fixes.some(r=>(r.length===6)!==elevated))
         throw Error('请核对有序高度序列，航空高度统一使用米');
       if(x!==row[source.x]||y!==row[source.y])throw Error('末点不匹配');
       last=Math.max(last,end);
       const [start,lon,lat,,speed]=fixes[0];
       // The director uses 0.5 knots to distinguish moving targets from berth drift.
       const weight=fixes.length>1&&(profile||speed>0.5)&&fixes[1][0]-start<=gapMs?fixes.length:0;
       if(start<first||start===first&&(weight>score||weight===score&&String(row[source.key])<String(target.selected))){
         first=start;score=weight;target={selected:row[source.key],center:[lon,lat]};
       }
     }
     if(first<last)valid.push({samples:field,...target});
   }catch(error){
     if(!/末点不匹配|请核对有序/.test(error.message))throw error;
   }
 }
 if(valid.length!==1)throw Error('请核对唯一可用的有序船位序列、时间范围与末次位置');
 return valid[0];
}

export function applyScene(plan,data,choices){
 const active=choices.filter(c=>c.scene!==undefined);
 checkPresentation(choices);
 if(!active.length)return;
 if(active.length!==1||!scenes.includes(active[0].scene))throw Error('请核对单一主场景');
 const {scene}=active[0],map=plan.maps[0];
 map.globe=!['flat','track'].includes(scene);
 if(map.globe)map.background='dark';
 if(active[0].presentation)map.presentation=active[0].presentation;
 if(scene==='flat')return;
 const source=plan.sources[choices.indexOf(active[0])];
 const layer=plan.layers.find(l=>l.source===source.id),rows=data[source.id];
 const fleet=layer.type==='Point'&&source.x&&source.y&&fleetFields(source,rows);
 const busy=layer.live||layer.adaptive||plan.nodes.some(n=>n.component==='ChoraPlayback');
 if(scene==='globe'&&(!fleet||busy)||scene==='fleet'&&fleet&&busy)return;
 if(!fleet||busy)
   throw Error('请核对船舶本体或其他移动对象标识与点图层，轨迹回放不能叠加实时刷新、聚合或第二个播放器');
 const {model,typeField,name}=fleet;
 const profile=mobileModels[model];
 layer.voyage={model,...typeField?{typeField}:{}};
 if(!plan.controls&&choices.length===1){
   plan.controls=defaultControls(plan).filter(c=>c.component!=='ChoraLayerManager');
   for(const c of plan.controls)c.side='top';
 }
 if(choices.length===1)layer.name=profile?.label??'船舶';
 if(name)Object.assign(layer,{label:name,labelZoom:11,infoTitle:name});
 if(!layer.measure)Object.assign(layer,{size:4,color:'#27cbd9'});
 if(scene==='fleet'||scene==='globe')return;
 const {samples,selected,center}=sequence(source,rows,profile);
 layer.infoFields=JSON.stringify(Object.keys(source.display.labels).filter(k=>k!==samples));
 Object.assign(layer.voyage,{samples,selected,trail:true,timeline:true,rate:profile?.rate??20,width:4,gapMs});
 if(scene==='follow'){
   layer.voyage.follow=true;
   Object.assign(map,{center,zoom:profile?.zoom??15.45,pitch:model==="aircraft"?30:57,bearing:32});
 }
 if(scene==='tour')layer.voyage.director=true;
}
