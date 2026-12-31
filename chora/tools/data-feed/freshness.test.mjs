import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {monitorDefinition} from './freshness.mjs';

const config={source:'station',field:'sample_at',age:90,limit:10,name:'monitor_station'};
test('拒绝模板填充中非法字段及非正阈值',()=>{
 for(const item of [{source:'bad-name'},{field:'""'},{age:0},{limit:0.5}])
   assert.throws(()=>monitorDefinition({...config,...item}),/invalid-monitor/);
});
test('只读来源时间，验证新鲜、断档、空结果、截断与无时区时间',t=>{
 const cwd=mkdtempSync(join(tmpdir(),'freshness-'));
 t.after(()=>rmSync(cwd,{recursive:true,force:true}));
 const main=monitorDefinition(config).function.files[0].content;
 writeFileSync(join(cwd,'query_runtime.py'),`import os
from datetime import datetime, timezone, timedelta
def query(dsl):
    step = dsl["answer"]["steps"][0]
    assert step["output"]["fields"] == [{"variable":"v", "field":"sample_at", "as":"source_time"}]
    mode = os.environ["CASE"]
    if mode == "empty":
        return []
    now = datetime.now(timezone.utc)
    age = 200 if mode == "gap" else 10
    return [{"source_time": "2026-01-01" if mode == "invalid" else (now - timedelta(seconds=age)).isoformat()}]
`);
 for(const [mode,reason] of [['ok',null],['gap','GAP'],['empty','EMPTY'],['cut','INCOMPLETE'],['invalid','TIMEZONE_REQUIRED']]){
   writeFileSync(join(cwd,'query-status.json'),JSON.stringify({truncated:mode==='cut'}));
   const run=spawnSync('python3',['-c',main],{cwd,encoding:'utf8',timeout:5000,env:{PATH:process.env.PATH,CASE:mode}});
   if(reason){
     assert.equal(run.status,1);
     assert.ok(run.stderr.includes('FRESHNESS_'+reason));
   }else{
     assert.equal(run.status,0);
     assert.equal(JSON.parse(run.stdout).answer.state,'fresh');
   }
 }
});
