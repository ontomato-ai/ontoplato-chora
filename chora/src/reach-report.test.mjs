import test from 'node:test';
import assert from 'node:assert/strict';
import {reachReport} from '../geo-agent/reach-report.mjs';
import {analysisPlan} from '../geo-agent/result-map.mjs';

test('地理 34 完整保留前五行之后的方向，包括四条返回 E 的部分路段',()=>{
 const edges='EB ED EF EH BA BC BE DA DE DG FC FE FI HG HE HI'.split(' ');
 const times={E:0,H:160,F:175,D:190,B:205};
 const rows=edges.map(([from,to],i)=>({from,to,startSeconds:times[from],arrivalSeconds:times[to]??null,fraction:i<4?1:0.5}));
 const report=reachReport(rows);
 assert.deepEqual(report.split('\n'),[
  '可达节点 5 个，完整可达 4 条，部分可达 12 条（按方向统计）。',
  '节点最短耗时（秒）为 E 0、H 160、F 175、D 190、B 205。',
  '完整可达的方向为 E→B、E→D、E→F、E→H。',
  '部分可达的方向为 B→A、B→C、B→E、D→A、D→E、D→G、F→C、F→E、F→I、H→G、H→E、H→I。'
 ]);
 assert.doesNotMatch(reachReport([...rows,{...rows[0],to:'A](fake)'}]),/fake|→/);
 assert.doesNotMatch(reachReport(Array(500).fill(rows).flat()),/→/);
});

test('单向路段恰好达到时间上限，保留终点，不补反向',()=>{
 const sources=[{id:'r',kind:'snapshot',key:'id',geometry:'g',name:'路网'}];
 const data={r:[{id:'AB',a:'A',b:'B',s:20,g:{type:'LineString',coordinates:[[116,40],[116.1,40]]}}]};
 const query={op:'isochrone',from:'r',start:'A',seconds:20,startField:'a',endField:'b',secondsField:'s',bidirectional:false};
 const report=reachReport(analysisPlan({sources,data},query).datasets.result.rows);
 assert.match(report,/A 0、B 20/);
 assert.match(report,/A→B/);
 assert.doesNotMatch(report,/B→A|部分可达的方向/);
});
