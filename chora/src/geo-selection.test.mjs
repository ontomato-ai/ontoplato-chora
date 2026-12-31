import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {compose,evaluate} from '../geo-agent/compose.mjs';
import {applicationCheck} from '../geo-agent/application.mjs';
import {emphasis} from './multi/contract.mjs';
import {cases,loaded,bindings,datasets} from '../evaluation/composition-v4.mjs';
const renderer=fileURLToPath(new URL('../../dist/catalog/',import.meta.url));
const catalog=JSON.parse(readFileSync(renderer+'catalog.json'));
const plan=spec=>compose(spec,loaded,bindings);
const expected={map:[],chart:['ChoraTimeSeries','ChoraCategoryControl'],table:['ChoraTable'],
  split:['ChoraTable','ChoraCategoryControl'],compare:['ChoraFormula','ChoraFormula','ChoraDateRangeControl','ChoraDateRangeControl']};
for(const [mode,spec] of Object.entries(cases))test('v4 按需选择、目录校验和完整预览回读 '+mode,()=>{
  const original=structuredClone(spec);
  const p=plan(spec);
  assert.deepEqual(spec,original);
  assert.deepEqual(p.nodes.map(n=>n.component),expected[mode]);
  assert.deepEqual(p.controls,spec.controls??[]);
  assert.deepEqual(p.panels,spec.panels??[]);
  assert.equal(emphasis(p)?.mode,({chart:'primary',table:'primary',split:'split'})[mode]);
  assert.equal(p.maps.length,mode==='compare'?2:1);
  applicationCheck(p,catalog);
  const html=execFileSync('python3',['-I','-B',renderer+'render.py','--composition-stdin'],
    {input:JSON.stringify({...p,datasets}),encoding:'utf8',maxBuffer:32*1024*1024});
  const saved=JSON.parse(html.match(/id="composition">([\s\S]*?)<\/script>/)[1]);
  for(const key of ['nodes','layers','panels','controls','maps','filterBindings','links'])
    assert.deepEqual(saved[key],JSON.parse(JSON.stringify(p[key])));
});
test('对比日期只影响本侧地图和计数，状态联动可选择地图或仅趋势',()=>{
  const result=evaluate(plan(cases.compare),loaded.data,[{owner:'beforeDate',field:'day',time:true,source:'sites',
    range:[Date.parse('2026-01-01T00:00:00Z'),Date.parse('2026-01-01T23:59:59Z')]}]);
  assert.deepEqual(result.layers.map(l=>l.count),[3,12]);
  assert.deepEqual(result.widgets.slice(0,2).map(n=>n.count),[3,12]);
  const status=[{owner:'status',source:'sites',field:'status',values:['异常']}];
  for(const mode of ['split','chart']){
    const {widgets,layers}=evaluate(plan(cases[mode]),loaded.data,status);
    assert.deepEqual(widgets.map(w=>w.count),[4,12]);
    assert.equal(layers[0].count,mode==='split'?4:12);
  }
});
test('对比筛选不允许交叉覆盖同一目标',()=>{
  const bad=structuredClone(cases.compare);
  bad.filterBindings[1].targets.push('beforePins');
  assert.throws(()=>plan(bad),/重复的筛选条件/);
});
test('位置、字段、时间、关联、链接和来源不允许越界，声明不带行数据',()=>{
  const spec=cases.table,n=spec.nodes[0];
  assert.equal(plan(spec).nodes[0].config.targetLayer,'pins');
  const card={id:'card',name:'详情',source:'sites',component:'ChoraInfoCard',side:'right',config:{device:'id'}};
  const links=[{from:'pins.activeId',to:'card.selectedDevice'}];
  assert.deepEqual(plan({...spec,nodes:[card],links}).links,links);
  for(const override of [{links:[{from:'pins.activeId',to:'records.code'}]},
    {filterBindings:[{from:'pins',scope:'targets',targets:['missing']}]},
    {nodes:[{...n,side:'top'}]},{nodes:[n,{...n,id:'other'}]},
    {nodes:[{...n,config:{related:{source:'sites',field:'status',key:'id'}}}]},
    {nodes:[{...n,source:'hidden'}]},{nodes:[{...n,config:{targetLayer:'missing'}}]},
    {nodes:[{...n,config:{displayColumns:'["hidden"]'}}]},
    {nodes:[{...n,component:'ChoraTimeSeries',config:{dimension:'name'}}]},
    {nodes:[{...n,component:'ChoraBar',config:{dimension:'status',operation:'SUM',measure:'name'}}]},
    {nodes:[{...n,config:{script:'unsafe'}}]},{maps:[{id:'left'},{id:'right'}]}])
    assert.throws(()=>plan({...spec,...override}));
  assert(!JSON.stringify(plan(spec)).includes('S01'));
});
