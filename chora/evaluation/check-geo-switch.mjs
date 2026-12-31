// Usage: node evaluation/check-geo-switch.mjs <retail export directory> <generated HTML> [--area|--rent]
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {checkFlows} from '../examples/retail/check-flow.mjs';
import {checkPlan,keySelector,scoped} from '../src/multi/model.mjs';
import {aggregate} from '../src/widget-values.mjs';
import {evaluate} from '../geo-agent/compose.mjs';
import {checkComparison} from '../geo-agent/compare.mjs';

const [directory,artifact,variant]=process.argv.slice(2);
assert([undefined,'--area','--rent'].includes(variant));
const [baseline,html]=await Promise.all([readFile(join(directory,'retail.json'),'utf8'),readFile(artifact,'utf8')]);
const expected=JSON.parse(baseline);
const {datasets,...plan}=JSON.parse(html.match(/id="composition">([\s\S]*?)<\/script>/)[1]);
const data=Object.fromEntries(Object.entries(datasets).map(([key,d])=>[key,d.rows]));
const {retail_flow:flows,retail_plan:records}=data;
const summary=checkFlows(expected,flows);
const p=checkPlan(plan);
checkComparison(p,data);
const sorted=rows=>rows.toSorted((a,b)=>a.id.localeCompare(b.id));
assert.deepEqual(sorted(records),sorted(expected.retail_plan));
const selectors=p.nodes.filter(keySelector);
const measures=['blind_day','demand_pct','gain_day'];
if(variant)measures.push('blind_km2');
if(variant==='--rent')measures.push('rent_month');
const ids=rows=>rows.map(r=>r.id).sort();
const toggle=(n,id)=>({owner:n.id,source:n.source,field:n.config.dimension,values:[id]});
function check(filters,selection){
 const views=scoped(p,data,filters);
 const result=evaluate(p,data,filters);
 for(const [i,n] of selectors.entries()){
   const row=records.find(r=>r.id===selection[i]);
   const matches=flows.filter(f=>f.plan_id===row.id);
   const targets=p.filterBindings.find(b=>b.from===n.id).targets;
   const cards=p.nodes.filter(c=>targets.includes(c.id));
   assert.deepEqual(ids(views[n.id].rows),ids(records));
   assert.deepEqual(cards.filter(c=>c.source===n.source).map(c=>c.config.measure).sort(),measures.toSorted());
   for(const c of cards){
     const {operation,measure}=c.config;
     const value=aggregate(views[c.id].rows,measure,operation);
     assert.equal(value,c.source===n.source?row[measure]:matches.length);
   }
   for(const l of p.layers.filter(l=>targets.includes(l.id))){
     const rows=l.type==='Polygon'?[row]:matches;
     assert.deepEqual(ids(views[l.id].rows),ids(rows));
     assert.equal(result.layers.find(t=>t.id===l.id).count,rows.length);
   }
   assert.equal(matches.reduce((sum,f)=>sum+f.demand_day,0),row.gain_day);
 }
}
const defaults=selectors.map(n=>n.config.initialValue);
assert.deepEqual(defaults,variant==='--rent'?['R800_BH','R800_BD']:['R800_BASE','R800_BH']);
check([],defaults);
for(const record of records){
 for(const [i,n] of selectors.entries())check([toggle(n,record.id)],defaults.with(i,record.id));
}
const same='R1000_BD';
check(selectors.map(n=>toggle(n,same)),[same,same]);
check([],defaults);
console.log(JSON.stringify({plans:summary.length,zero:summary.filter(s=>s.flows===0).map(s=>s.id),flows:flows.length,
 switches:records.length*selectors.length,same,defaults,reset:true}));
