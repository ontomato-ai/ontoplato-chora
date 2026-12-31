import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {exercise,fixture} from './geo-harness.mjs';
import {delta} from '../examples/retail/model.mjs';
import {scoped} from '../src/multi/model.mjs';

// Replays the authorized sample under the same schema, without a live model.
const read=async file=>JSON.parse(await readFile(file,'utf8'));
const [folder,exportDir,variant]=process.argv.slice(2);
assert(variant===undefined||variant==='--editor');
const data=await read(join(exportDir,'retail.json'));
const baseline=await read(new URL('../../docs/verification/chora-retail-generation-20261215.json',import.meta.url));
const question=n=>baseline.records.find(r=>r.sample===n).question;
const classes=delta.classDefs.map(c=>({className:c.name,classDesc:c.showName,rows:data[c.name],
 attrs:c.attrs.map(a=>({name:a.name,primaryKey:a.primaryKey,type:a.type,attrDesc:a.desc}))}));
const edges=Object.entries(delta.relationshipDefs).map(([name,r])=>({name,type:'fk',fromclass:r.fromClass,toclass:r.toClass,
 fromField:r.fromField,toField:r.toField}));
const source='retail_plan',via='retail_plan_site',target='retail_candidate',grids='retail_demand';
const rank={source,via,target,filters:[['radius_m','eq',800],['site_count','gte',1],['site_count','lte',2],['rent_month','lte',60000]]
 .map(([field,operator,value])=>({field,operator,value})),orderBy:[{field:'gain_day',direction:'desc'},{field:'rent_month',direction:'asc'}],
 limit:3,metrics:['gain_day','rent_month','demand_pct','blind_day']};
const title='空间组合比较';
const ids=rows=>rows.map(r=>r.id).sort();
const test=await exercise(folder,fixture(classes,edges),async({run,snapshot,files})=>{
 const discovery=await run(question(2),'discover');
 assert.deepEqual(discovery.ranking?.paths,[{source,via,target}]);
 assert.equal(discovery.create.rank.via,via);
 assert(!discovery.fields[grids]);
 assert((await run(question(2),'discover','--full')).fields[grids]);
 const best=await run(question(2),'create',{title,rank});
 assert.deepEqual(best.comparison.rows.map(r=>r.values.id),['R800_BH','R800_BD','R800_EH']);
 assert.deepEqual(best.comparison.rows.map(r=>ids(r.members)),[['B','H'],['B','D'],['E','H']]);
 assert.equal(best.comparison.firstMinusSecond.gain_day,24);
 assert.equal(best.comparison.firstMinusSecond.rent_month,1800);
 const checked=async res=>{
   const p=await snapshot(res);
   assert.deepEqual(ids(p.datasets[target].rows),['B','H']);
   assert.deepEqual(ids(p.datasets[via].rows),['R800_BH_B','R800_BH_H']);
   assert.deepEqual(p.datasets[source].rows,[data[source].find(r=>r.id==='R800_BH')]);
   const view=scoped(p,data,[]);
   assert.deepEqual(ids(view.members.rows),['B','H']);
   assert.deepEqual(ids(view.memberList.rows),['B','H']);
   assert.equal(p.layers.filter(l=>l.type==='Polygon'&&l.fill).length,1);
   assert(!res.draft);
 };
 await checked(best);
 await checked(await run('','refresh',best.definition));
 const many=await run(question(2),'create',{title,rank:{...rank,metrics:[...rank.metrics,'area_pct','total_day']}});
 const manyPlan=await snapshot(many);
 assert.equal(manyPlan.nodes.filter(n=>n.component==='ChoraFormula').length,4);
 assert.deepEqual(JSON.parse(manyPlan.nodes.find(n=>n.id==='focusMeasures').config.displayColumns).map(c=>c.field),
   [...rank.metrics,'area_pct','total_day']);
 const full=await run(question(2),'create',{title,app:{},sources:[source,via,target,'retail_area',grids],
   maps:[{id:'map',focus:{source,id:'R800_BH'}}],layers:[{source,type:'Polygon',fill:true},
   {source:target,id:'members',type:'Point'},{source:grids,id:'remaining',type:'Point'}],
   nodes:[{source:target,component:'ChoraTable',config:{targetLayer:'members'},id:'memberList'}]});
 await checked(full);
 const remainder=(await snapshot(full)).datasets[grids].rows;
 assert.equal(remainder.length,149);
 assert.equal(remainder.reduce((n,g)=>n+g.demand_day,0),5721);
 const condition={source:grids,where:'covered_base',equals:0};
 const gap=await run(question(3),'create',{title:'范围检查',sources:[grids],app:{},
   layers:[{...condition,type:'Point',id:'dots'}],
   nodes:[{...condition,id:'rows',component:'ChoraTable',config:{targetLayer:'dots'}},
     {...condition,id:'count',component:'ChoraFormula',config:{operation:'COUNT'}},
     {...condition,id:'total',component:'ChoraFormula',config:{operation:'SUM',measure:'demand_day'}}]});
 const filtered=await snapshot(gap);
 if(variant==='--editor'){
   assert.match(gap.present.target,/^\/applications\/app-[a-f0-9-]+\/map\?sourceRef=/);
   assert(gap.delivery.includes(gap.present.target)&&!gap.delivery.includes(gap.path));
   assert.equal(gap.delivery.match(/\]\(/g)?.length,1);
   assert.match(gap.path,/^outputs\/map-[a-f0-9-]+\.html$/);
 }else{
   assert.equal(gap.present,undefined);
   assert(gap.delivery.includes(gap.path));
 }
 assert(filtered.controls.some(c=>c.tools?.includes('box')&&c.tools.includes('clear')));
 const rows=filtered.datasets[grids].rows;
 assert.deepEqual(ids(rows),ids(data[grids].filter(r=>r.nearest_m>800)));
 assert.equal(rows.reduce((n,g)=>n+g.demand_day,0),8888);
 assert(gap.widgets.every(w=>w.count===204));
 const stores=await run(question(1),'create',{title,sources:['retail_store',target],app:{},nodes:[]});
 assert.deepEqual(stores.layers.map(l=>l.count),[5,8]);
 const before=await files();
 for(const [override,reason] of [[{via:grids},/路径|关系/],[{metrics:['unreadable']},/字段/],
     [{filters:[{field:'id',operator:'eq',value:'unknown'}]},/无可比较/],
     [{orderBy:[{field:'radius_m',direction:'asc'}]},/并列/]]){
   await assert.rejects(run(question(2),'create',{title,rank:{...rank,...override}}),reason);
 }
 assert.deepEqual(await files(),before);
 return {eligible:best.comparison.eligible,points:best.counts[target],remaining:remainder.length,baseline:rows.length,
   top:best.comparison.rows.map(r=>r.values.id),unchangedOnFailure:true};
},{editor:variant==='--editor'});
console.log(JSON.stringify(test));
