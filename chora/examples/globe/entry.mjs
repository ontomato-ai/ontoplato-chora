import {Composer} from '../../src/multi/page.mjs';
import {replayMap} from '../../src/multi/globe/plan.mjs';
import {createApp,h} from 'vue';
import {ChoraGlobe} from '../../src/multi/globe/component.mjs';
import feed from './quakes.json';
import {eventsOf,journey} from '../../src/multi/globe/series.mjs';
const end=feed.metadata.generated,start=end-86400000;
const routes=[
 ['悉尼 → 东京',[151,-34],[140,36]],
 ['吉隆坡 → 首尔',[102,3],[127,37]],
 ['珀斯 → 香港',[116,-32],[114,22]],
 ['奥克兰 → 新加坡',[175,-37],[104,1]],
 ['曼谷 → 迪拜',[101,14],[55,25]],
 ['巴厘岛 → 墨尔本',[115,-9],[145,-38]],
 ['东京 → 马尼拉',[140,36],[121,15]],
 ['孟买 → 雅加达',[73,19],[107,-6]],
 ['悉尼 → 斐济',[151,-34],[177,-18]],
 ['伦敦 → 纽约',[-.45,51],[-74,41]],
 ['洛杉矶 → 西雅图',[-118,34],[-122,47]],
 ['南印度洋',[74,-24],[96,-20],[112,-18]],
 ['西太平洋',[151,15],[154,-2],[158,-9]],
 ['孟加拉湾',[88,15],[87,9],[92,4]],
 ['南太平洋',[-161,-19],[-141,-17]]
].map(([name,...stops],i)=>journey({name,stops,kind:i<11?'air':'sea',id:'SIM-'+(i+1)},start,end));
const plan=replayMap(),events=eventsOf(feed);
createApp({render:()=>h(Composer,{plan,adapters:{externalRefresh:true}},{
  globeReplay:()=>h(ChoraGlobe,{events,routes,start,end,engine:window.Cesium})
})}).mount('#app');
