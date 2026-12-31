import {plain} from '../src/multi/model.mjs';
import {arrange} from '../src/multi/free-arrange.mjs';
import {frames,collisions,parts,updateFrames,gap} from '../src/multi/free-geometry.mjs';
import {beautify,looks} from './beautify.mjs';
import {sameConfig} from '../src/spatial-assets.mjs';

const layouts=['左右分栏','上下分区','地图优先'];
const themes=Object.keys(looks);
export function profileCanvas(p){
 const boxes=frames(p);
 const locked=[...boxes].filter(([,b])=>b.locked).length;
 const charts=p.nodes.filter(n=>/Bar|Category$|Pie|TimeSeries|Histogram/.test(n.component)).length;
 const metrics=p.nodes.filter(n=>/Formula$/.test(n.component)).length;
 const overlaps=collisions(boxes).size;
 const layout=p.maps.length>1?'地图优先':charts&&charts<=2?'左右分栏':'上下分区';
 const theme=p.maps[0]?.background==='dark'?'ember':p.freeTheme??'blue';
 return {layout,theme,locked,overlaps,description:p.maps.length+' 张地图、'+p.nodes.length+' 个组件（含 '+metrics+' 张指标卡、'+charts+' 张图表），'+overlaps+' 个对象重叠，'+locked+' 个位置锁定'};
}
export function optimizeQuestion(p){
 const d=profileCanvas(p);
 return '请优化整个画布。'+d.description+'。请选择一种排版（左右分栏、上下分区、地图优先）和一种风格（清透蓝、青绿街区、暮色暖橙），只回复“排版名称，风格名称”。';
}
export function readChoice(text){
 if(typeof text!=='string'||text.length>100)return null;
 const values=text.replace(/[「」“”\s。]/g,'').split(/[,，、；;]/);
 if(values.length!==2)return null;
 const [a,b]=values.map(v=>v.replace(/^(?:整图|整体|画布|地图|布局|排版|风格|样式|配色)*(?:采用|选择|使用|改为|设为|调整为|：)?/,''));
 const layout=layouts.find(v=>a===v||values[0]===v);
 const theme=themes.find(k=>b===looks[k].name);
 return theme&&layout?{layout,theme}:null;
}
export function placement(p,layout,richMetrics=false){
 const original=frames(p),next=arrange(p,layout,richMetrics);
 const fixed=[...original].filter(([,f])=>f.locked);
 // Rows sharing a locked area move together. Keep the original locked rectangles.
 const rows=new Map(),result=new Map(fixed);
 for(const [id,f] of next){
   if(original.get(id)?.locked)continue;
   if(!rows.has(f.y))rows.set(f.y,[]);
   rows.get(f.y).push([id,f]);
 }
 for(const [y,row] of [...rows].sort(([a],[b])=>a-b)){
   let top=y;
   for(const block of [...result.values()].sort((a,b)=>a.y-b.y)){
     if(row.some(([,f])=>f.x<block.x+block.w&&block.x<f.x+f.w&&top<block.y+block.h&&block.y<top+f.h))
       top=block.y+block.h+gap;
   }
   for(const [id,f] of row)result.set(id,{...f,y:top});
 }
 if(collisions(result).size)throw Error('锁定位置存在重叠，请先手动解锁或移开组件。');
 return result;
}
export function optimize(p,answer,choice){
 if(!p.freeBoard)throw Error('请先切换到自由布局。');
 const profile=profileCanvas(p);
 const assistant=readChoice(answer);
 const {layout,theme}=choice??assistant??profile;
 if(!layouts.includes(layout)||!themes.includes(theme))throw Error('请重新选择排版和样式。');
 const next=plain(p);
 updateFrames(next,placement(next,layout));
 const planned=beautify(next,theme,false,true);
 const initial=frames(p);
 const moved=parts(planned.next).filter(n=>!sameConfig(n.freeBox,initial.get(n.id))).length;
 return {...planned,base:JSON.stringify(p),comparison:true,theme,layout,
   origin:choice?'手动选择':assistant?'助手建议':'本地建议',
   fallback:answer!==undefined&&!assistant&&!choice?'助手回复未匹配可用方案，已按当前画布生成本地预览。':'',
   lines:[profile.description,layout+' · 调整 '+moved+' 个位置或尺寸',...planned.lines],
   identical:sameConfig(p,planned.next)};
}
