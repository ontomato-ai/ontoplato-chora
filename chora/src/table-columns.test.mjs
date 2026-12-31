import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {tableColumns,tableView} from './table-columns.mjs';
import {upgradeReports} from './compatibility/report-columns.mjs';
import {campus} from './multi/campus.mjs';
import {checkPlan} from './multi/model.mjs';
import {projectColumns} from './multi/source-columns.mjs';

test('typed columns keep exact source identities, empty labels, UTC conversion and row events',()=>{
  const meta=['code','Code','entity','date'].map(key=>({key}));
  const rows=[{code:0,Code:'B',entity:'invoice',date:'2026-01-01 19:30:00'},
    {code:null,Code:'C',entity:'invoice',date:null},{code:'x~y',entity:'invoice'},{code:3,entity:'bad/type'}];
  const displayColumns=JSON.stringify([{field:'code',title:'单号',type:'object',objectTypeField:'entity',empty:'未关联'},
    'Code',{field:'date',type:'datetime',timeZone:'Asia/Shanghai'}]);
  let clicked;
  const view=tableView({displayColumns},meta,rows,ref=>ref,{onRowClick:row=>clicked=row});
  const [id,other,date]=view.columns;
  assert.equal(id.headerName,'单号');
  assert.deepEqual(view.rows.map(r=>id.component(r[id.field])),[{id:'0',type:'invoice'},'未关联','x~y','3']);
  assert.equal(view.rows[0][other.field],'B');
  assert.equal(date.formatter(view.rows[0][date.field]),'2026-01-02 03:30:00');
  assert.equal(date.formatter(null),'—');
  view.onRowClick(view.rows[0]);assert.equal(clicked,rows[0]);assert.equal(clicked.code,0);
  assert.equal(rows[0].date,'2026-01-01 19:30:00');
});
test('table fields use verified result metadata by default and allow explicit plain text',()=>{
  const cols=[{key:'link',objectType:'asset'}];
  const view=tableView({displayColumns:'["link"]'},cols,[{link:'A'}],ref=>ref);
  assert.deepEqual(view.columns[0].component(view.rows[0].c0),{id:'A',type:'asset'});
  const text=tableView({displayColumns:'[{"field":"link","type":"text"}]'},cols,[{link:'A'}],ref=>ref);
  assert.equal(text.columns[0].component,undefined);
});
test('render.py and table runtime reject invalid, duplicate, unsafe and unavailable column bindings',()=>{
  const field='key',type='object',objectType='invoice';
  const cases=[[],[field,field],[null],['absent'],[{field,type}],[{field,type,objectType:'../bad'}],
    [{field,type,objectTypeField:'missing'}],[{field,type,objectType,objectTypeField:field}],
    [{field,type:'datetime',timeZone:'Bad/Zone'}],[{field,type:'datetime'}],
    [{field,type,objectType,url:'invalid'}],[{field,type:'script'}]];
  for(const value of cases)assert.throws(()=>tableColumns(JSON.stringify(value),[field]));
  execFileSync('python3',['-B','-c',`import render,json,sys
for value in json.load(sys.stdin):
    try: render.validate_table_columns(json.dumps(value), {"key"})
    except ValueError: pass
    else: raise AssertionError(value)
`],{cwd:'../dist/catalog',input:JSON.stringify(cases)});
});
test('historical map conversion is idempotent and unrelated sources never trigger automatic mappings',()=>{
  const p=campus(),before=structuredClone(p);
  for(const source of p.sources)delete source.display;
  const data={pumps:[{id:'A',alarm_state:'ALARM'}]};
  assert.deepEqual(projectColumns(p,data).pumps,data.pumps);
  const node=p.nodes.find(n=>n.id==='details');
  node.component='chora:InspectionReports';
  node.config={report:'id',time:'created_at',device:'pump_id',note:'note',order:'order_id',objectType:'pump_demo_order'};
  assert.throws(()=>checkPlan(p));
  const next=checkPlan(upgradeReports(p));
  assert.deepEqual(next,before);
  assert.equal(upgradeReports(next),next);
  assert.equal(node.component,'chora:InspectionReports');
});

test('自动时间列保留观测地偏移、秒和行引用，文本与非法日期不转换',()=>{
 const meta=[{key:'observed_at',label:'观测时间'}];
 const rows=[{observed_at:'2016-12-21T13:00+08:00'},{observed_at:'2016-12-21T13:00:45.250+08:00'}];
 let original;
 const view=tableView({},meta,rows,null,{onRowClick:r=>original=r});
 const [col]=view.columns;
 assert.match(col.headerName,/UTC\+08:00/);
 assert.equal(col.formatter(rows[0].observed_at),'2016-12-21 13:00');
 assert.equal(col.formatter(rows[1].observed_at),'2016-12-21 13:00:45.250');
 view.onRowClick(view.rows[0]);assert.equal(original,rows[0]);
 assert.equal(view.rows[0].c0,'2016-12-21T13:00+08:00');
 const mixed=tableView({},meta,[...rows,{observed_at:'2016-12-21T05:00Z'}]).columns[0];
 assert.equal(mixed.formatter(rows[0].observed_at),'2016-12-21 13:00 UTC+08:00');
 for(const sample of ['2016-02-31T00:00Z','2016-12-21T13:00','编号']){
   assert.equal(tableView({},meta,[{observed_at:sample}]).columns[0].formatter,undefined);
 }
 assert.equal(tableView({displayColumns:'[{"field":"observed_at","type":"text"}]'},meta,rows).columns[0].formatter,undefined);
});
