import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cardOptions,featureCards,selectedKey} from './info-card-data.mjs';
import {inspectionCards} from '../workbench/src/inspection-info.mjs';
const columns=['id','name','load','ratio'].map(key=>({key,label:key}));
const metric={columns,rows:[{id:'A',name:'一号',load:1234,ratio:0.25},{id:'B',name:null,load:0}]};
const cfg={device:'id',infoTitle:'name',infoFields:JSON.stringify([{field:'load',label:'读数',format:'number'},{field:'ratio',format:'percent'}])};
test('card labels, formatting, nulls and conflicting rows',()=>{
  const cards=featureCards(metric,cfg);
  assert.deepEqual(cards.get('A'),{id:'A',title:'一号',items:[{key:'load',category:'读数',value:'1,234'},{key:'ratio',category:'ratio',value:'25%'}]});
  assert.equal(cards.get('B').title,'B');
  assert.deepEqual(cards.get('B').items.map(i=>i.value),['0','—']);
  const mixed=featureCards({...metric,rows:[...metric.rows,{id:'A',load:50}]},cfg);
  assert.equal(mixed.get('A').items[0].value,'多种取值');
});
test('card rejects unknown fields, formats, duplicates and invalid settings',()=>{
  for(const fields of [[],['id','id'],['missing'],[{field:'name',other:true}],[{field:'name',format:'constructor'}],[{field:'id',label:''}]]){
    assert.throws(()=>featureCards(metric,{...cfg,infoFields:JSON.stringify(fields)}));
  }
  assert.throws(()=>featureCards(metric,{...cfg,infoTitle:'missing'}));
  for(const key of ['infoMode','infoTheme','infoHover'])assert.throws(()=>cardOptions({[key]:'bad'}));
  assert.deepEqual(cardOptions(),{mode:'popup',theme:'light',hover:true});
  assert.deepEqual(cardOptions({infoMode:'panel',infoTheme:'dark',infoHover:'off'}),{mode:'panel',theme:'dark',hover:false});
});
test('only a unique selection can open the linked card',()=>{
  assert.equal(selectedKey('["A"]'),'A');
  for(const keys of [null,'[]','["A","B"]'])assert.equal(selectedKey(keys),null);
  for(const value of ['{}','[1]','A'])assert.throws(()=>selectedKey(value));
});
test('inspection summary groups by device, counts unique orders and finds latest Beijing report',()=>{
  const rows=[{id:'A',time:'2026-12-11T17:30:00Z',note:'复查',order:'1'},
    {id:'A',time:'2026-12-11T16:10:00Z',note:'初检',order:'1'},{id:'A',order:null}];
  const cards=inspectionCards(metric,{device:'id'},rows,{device:'id',time:'time',note:'note',order:'order'},true);
  const values=id=>cards.get(id).items.slice(1,5).map(item=>item.value);
  assert.deepEqual(values('A'),['3 条','1 张','2026-12-12 01:30','复查']);
  assert.deepEqual(values('B'),['0 条','0 张','暂无上报','—']);
});
test('旧属性卡以可读列名替代与字段键相同的标题，保留人工命名',()=>{
 const data={...metric,columns:columns.map(c=>c.key==='load'?{...c,label:'额定负载',originalLabel:'额定负载'}:c)};
 const label=name=>featureCards(data,{...cfg,infoFields:JSON.stringify([{field:'load',label:name}])}).get('A').items[0].category;
 assert.equal(label('load'),'额定负载');
 assert.equal(label('实时读数'),'实时读数');
});
