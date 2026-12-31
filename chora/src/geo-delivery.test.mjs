import {test} from 'node:test';
import assert from 'node:assert/strict';
import {deliveryData,sourceFilters} from '../geo-agent/delivery.mjs';
import {focusMenu,requireRange} from '../geo-agent/focus.mjs';
import {scoped} from './multi/model.mjs';

const site={id:'s',type:'branch',name:'门店',kind:'ontology',key:'code',x:'u',y:'v'};
const area={id:'z',kind:'zones',key:'id',geometry:'geometry'};
const log={id:'events',kind:'ontology',key:'eventId'};
const b={zones:true,sources:[site],predicates:[],focus:{anchor:site.type,terms:{branch:['门店']}},relations:[]};
const rectangle=(a,c)=>[[a,0],[c,0],[c,2],[a,2],[a,0]];
const zones=['河口','山上','码头'].map((name,i)=>({name,id:'R'+i,geometry:{type:'Polygon',coordinates:[rectangle(i*2,i*2+2)]}}));
const s=[1,2,3,5,8].map(u=>({u,v:1,code:'SHOP-'+u}));
const events=s.map(({code},eventId)=>({eventId,owner:code}));
const data={s,z:zones,events};
const datasets=Object.fromEntries([site,log].map(({id})=>[id,{columns:Object.keys(data[id][0]).map(key=>({key})),rows:data[id]}]));
const loaded={data,datasets};
const plan={sources:[site,area,log],maps:['R1','R0'].map(id=>({id,focus:{source:'z',id}})),
 layers:['R1','R0'].map(map=>({id:map+'pins',map,source:'s',type:'Point'})),nodes:[],
 relations:[{from:'s',to:'z',kind:'intersects',direction:'both'},{from:'s',to:'events',kind:'key',left:'code',right:'owner'}]};
test('双区只取并集，跨区点分别显示但仅交付一次，区外和无关明细不进入附件',()=>{
 const result=deliveryData(plan,loaded);
 assert.deepEqual(result.datasets.z.rows,zones.slice(0,2));
 assert.deepEqual(result.datasets.s.rows,s.slice(0,3));
 assert.deepEqual(result.datasets.events.rows,events.slice(0,3));
 const v=scoped(plan,result.data,[]);
 assert.deepEqual(v.R0pins.rows,s.slice(0,2));
 assert.deepEqual(v.R1pins.rows,s.slice(1,3));
 assert.equal(datasets.s.rows.length,5);
 assert.equal(JSON.stringify(result.datasets).includes('SHOP-5'),false);
});
test('非矩形边界按相交判定，洞内点和空范围不因查询外框而返回',()=>{
 const zone=structuredClone(zones[0]);
 zone.geometry.coordinates.push([[.5,.5],[1.5,.5],[1.5,1.5],[.5,1.5],[.5,.5]]);
 const view={...plan,maps:plan.maps.slice(1)};
 const result=deliveryData(view,{...loaded,data:{...data,z:[zone]}});
 assert.deepEqual(result.data.s,[s[1]]);
 assert.deepEqual(deliveryData(view,{...loaded,data:{...data,s:[s[2]]}}).datasets.events.rows,[]);
});
test('单对象及间接关联按登记键交付，拒绝孤立来源、缺失范围和错误标识',()=>{
 const leaf={id:'items',kind:'ontology',key:'item'};
 const items=[{item:'a',event:0},{item:'b',event:1}];
 const inputs={data:{s,events,items},datasets:{...datasets,items:{rows:items,columns:[]}}};
 const view={sources:[site,log,leaf],maps:[{focus:{source:'s',id:'SHOP-2'}}],
   relations:[plan.relations[1],{from:'events',to:'items',kind:'key',left:'eventId',right:'event'}]};
 assert.deepEqual(deliveryData(view,inputs).data,{s:[s[1]],events:[events[1]],items:[items[1]]});
 assert.throws(()=>deliveryData({...view,relations:[plan.relations[1]]},inputs),/无法核实/);
 assert.throws(()=>deliveryData({...view,maps:[...view.maps,{}]},inputs),/混用/);
 assert.throws(()=>deliveryData({...view,maps:[{focus:{source:'s',id:'missing'}}]},inputs),/未唯一命中/);
 assert.deepEqual(deliveryData({...view,maps:[{}]},inputs).data,inputs.data);
});
test('筛选参数使用主键和登记坐标，非数值列不按字典序比较',()=>{
 const meta={attrs:['u','v'].map(name=>({name,type:'double'}))};
 assert.deepEqual(sourceFilters(site,meta,[{focus:{source:'s',id:'X'}}],[],[]),[{field:'code',operator:'eq',value:'X'}]);
 assert.deepEqual(sourceFilters(site,meta,plan.maps,plan.sources,zones).map(f=>[f.field,f.operator,f.value]),
   [['u','gte',0],['u','lte',4],['v','gte',0],['v','lte',2]]);
 assert.deepEqual(sourceFilters(site,{attrs:[]},plan.maps,plan.sources,zones),[]);
});
test('单区、不同对象及高级组件不能以未限定或错误的范围交付',()=>{
 assert.equal(focusMenu('只看河口的门店',b,zones,()=>true).scopes[0].id,'R0');
 assert.equal(focusMenu('查一下 SHOP-3',b,zones,()=>true).scopes[0].id,'SHOP-3');
 requireRange('对比山上和河口的门店',b,zones,plan);
 for(const question of ['只看码头的门店','查门店 SHOP-1 的趋势','查河口门店热力图']){
   assert.throws(()=>requireRange(question,b,zones,plan),/指定范围/);
   assert.throws(()=>requireRange(question,b,zones,{...plan,maps:[{}]}),/指定范围/);
 }
});
