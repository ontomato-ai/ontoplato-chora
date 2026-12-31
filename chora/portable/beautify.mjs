import {plain,nameOf} from '../src/multi/model.mjs';
import {canonical} from '../src/multi/contract.mjs';
import {arrange} from '../src/multi/free-arrange.mjs';
import {updateFrames} from '../src/multi/free-geometry.mjs';
import {portablePlan} from './protocol.mjs';
import {sameConfig} from '../src/spatial-assets.mjs';

export const looks={
 blue:{name:'清透蓝',color:'#165dce',palette:'Safe',base:'positron'},
 jade:{name:'青绿街区',color:'#087966',palette:'TealRose',base:'voyager'},
 ember:{name:'暮色暖橙',color:'#ad4710',palette:'Sunset',base:'dark'}
};
export function beautify(p,key,reflow,compare=false){
 if(!Object.hasOwn(looks,key)||!p.freeBoard)throw Error('请选择自由布局和可用的风格。');
 const look=looks[key],next=plain(p),lines=[look.name+' · 统一卡片标题、边框与背景'];
 if(reflow){
   updateFrames(next,arrange(next));
   lines.push('自动排版并整理间距');
 }
 next.freeTheme=key;
 let metrics=0,charts=0,maps=0;
 for(const node of next.nodes){
   const type=canonical(nameOf(node.component));
   if(type==='ChoraFormula'){
     node.cardStyle={...node.cardStyle,color:look.color,fontSize:node.freeBox?.w<300?28:34};metrics++;
   }
   if(['ChoraCategory','ChoraBar','ChoraPie'].includes(type)){
     node.config.palette=look.palette;charts++;
   }
 }
 for(const m of next.maps)if(!m.provider||m.provider==='planet'){m.background=look.base;maps++}
 if(metrics)lines.push(metrics+' 张指标卡的数字颜色和字号');
 if(charts)lines.push(charts+' 张图表的配色');
 if(maps)lines.push(maps+' 张地图的底图风格');
 if(!compare&&sameConfig(p,next))throw Error('当前已经是这个风格。');
 return {base:JSON.stringify(p),next:portablePlan(next),lines,beauty:true};
}
