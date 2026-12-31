import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {definition,schedule,atomicCandidate} from './ontology/server/action.mjs';
import {frameOf,profiles} from './ais.mjs';
import {append,openArchive,iso} from './archive.mjs';
import {history,snapshot,previewPoints} from './ontology/rows.mjs';
import {position,track,vessel} from './ontology/model.mjs';

function python(body,input){
  const code='import json,sys\nfrom fintraffic import *\nraw,ships,t=json.load(sys.stdin)\n'+body;
  const r=spawnSync('python3',['-B','-c',code],{input:JSON.stringify(input),encoding:'utf8',timeout:10000,
    cwd:new URL('ontology/server/',import.meta.url)});
  assert.equal(r.status,0,r.stderr);
  return JSON.parse(r.stdout);
}
const t=Date.parse('2026-12-29T09:23:53Z'),mmsi=276859000;
const ships=[{mmsi,name:' MYSTAR@@',shipType:60,callSign:'ESLR',timestamp:t-90000,imo:9892690},
  {mmsi,name:'stale',shipType:70,timestamp:t-100000}];
const point=(id,stamp=t,lon=24.822285)=>({type:'Feature',mmsi:id,geometry:{type:'Point',coordinates:[lon,59.802443]},
  properties:{mmsi:id,sog:22.2,cog:11.7,navStat:0,heading:10,timestampExternal:stamp}});
const raw=(...features)=>({type:'FeatureCollection',dataUpdatedTime:iso(t),features});

test('服务端组装与原采集、字段和历史键一致，保留未知资料，排除非船台',ctx=>{
  const missing=point(310000000);Object.assign(missing.properties,{navStat:9,sog:102.3,cog:0,heading:511});
  const input=raw(point(mmsi),point(mmsi,t-1000),missing,point(111111111),point(230705000,t,181));
  const db=openArchive(':memory:');ctx.after(()=>db.close());
  append(db,frameOf(input,profiles(ships)),t);
  const r=python(`
stamp,points=frame(raw,t)
changed,positions,observations=plan(stamp,points,profiles(ships),{},{},`+previewPoints+`)
print(json.dumps([changed,positions,missing(observations,{})]))`,[input,ships,t]);
  const s=snapshot(db);
  assert.deepEqual(r,[s[vessel],s[position],history(db,0,t,0,10)]);
});
test('重试、过旧观测、重复键冲突和轨迹预览上限',()=>{
  const result=python(`
stamp,points=frame(raw,t)
prior,known,stored={},{},{}
for i in range(35):
    fix=next(iter(points.values()))
    fix.update(reported=iso(t+1000*i),lon=24+i/1000)
    changed,pos,obs=plan(iso(t+1000*i),points,profiles(ships),prior,known,30)
    assert len(changed)==int(i==0)
    known.update({r["id"]:r for r in changed})
    stored.update(obs)
    prior={r["id"]:r for r in pos}
older=frame(raw,t)[1]
changed,pos,obs=plan(iso(t+45000),older,profiles(ships),prior,known,30)
lookup={k:stored[k] for k in obs}
assert not missing(obs,lookup) and not changed
assert pos[0]["reported"]==iso(t+34000)
next(iter(obs.values()))["lat"]=0
try:
    missing(obs,lookup)
    raise AssertionError("missed conflict")
except ValueError:
    pass
print(json.dumps([len(stored),len(json.loads(pos[0]["samples"]))]))`,[raw(point(mmsi)),ships,t]);
  assert.deepEqual(result,[35,previewPoints]);
});
test('无有效点、时间无时区、同一报告冲突坐标或空档案均中止',()=>{
  const result=python(`
for bad in [raw,dict(raw,features=[]),dict(raw,dataUpdatedTime="2026-12-29T09:23:53")]:
    try:
        frame(bad,t)
        raise AssertionError("accepted invalid upstream")
    except ValueError:
        pass
try:
    profiles([])
    raise AssertionError("empty metadata")
except ValueError:
    pass
print("true")`,[raw(point(mmsi),point(mmsi,t,22)),ships,t]);
  assert(result);
});
test('服务端动作无调用参数，只从固定源拉取，定时执行不需要模型或客户端',()=>{
  const spec=definition(),trigger=schedule('action', 'executor');
  assert.deepEqual(spec.function.parameters,[]);
  const source=spec.function.files.map(f=>f.content).join('\n');
  assert.match(source,/https:\/\/meri\.digitraffic\.fi\/api\/ais\/v1\//);
  assert.match(source,/allow_redirects=False/);
  assert(!source.includes('delete("'+track+'"'));
  assert(!source.includes('__POSITION__'));
  assert.deepEqual(trigger.content.activation,{kind:'action',id:'action',parameters:{}});
  assert.deepEqual(trigger.frequency,{kind:'interval',every:1,unit:'minute'});
});

test('断档只收录区间内早于当前的真实点，保留原始时间，重复补查不写入',()=>{
  const result=python(`
stamp,latest=frame(raw,t)
mid=dict(raw["features"][0])
mid["properties"]=dict(mid["properties"],timestampExternal=t-1000)
batch=dict(raw,features=[mid,mid,raw["features"][0]])
obs=gap_reports(batch,t-2000,t,t,latest)
assert len(obs)==1 and next(iter(obs.values()))["reported"]==iso(t-1000)
assert not missing(obs,obs)
assert not gap_reports(batch,t,t+1,t,latest)
assert not gap_reports(dict(raw,features=[]),t-2000,t,t,latest)
assert not gap_reports(batch,t-2000,t,t,{})
print("true")`,[raw(point(mmsi)),ships,t]);
  assert(result);
});

test('服务端只重试瞬断，限流、无权限、服务证书失败不连发',()=>{
 const main=definition().function.files.find(f=>f.path==='main.py').content;
 const calls=main.slice(main.indexOf('FETCH_BUDGET ='),main.indexOf('def read_rows'));
 const result=python(`
from types import SimpleNamespace
from unittest.mock import Mock
class TransportError(Exception):pass
class TLS(TransportError):pass
class Response:
    def __init__(self,code):self.status_code=code
    def __enter__(self):return self
    def __exit__(self,*args):pass
    def iter_content(self,n):yield b'{"ok":true}'
time=SimpleNamespace(monotonic=lambda:0,sleep=Mock())
requests=SimpleNamespace(exceptions=SimpleNamespace(SSLError=TLS,Timeout=TimeoutError,
    ConnectionError=TransportError,ChunkedEncodingError=TransportError,RequestException=TransportError))
MAX_BYTES=8192
${calls}
for error in [TimeoutError(),TransportError(),Response(503)]:
    requests.get=Mock(side_effect=[error,Response(200)])
    events=[]
    assert fetch("locations",{},27,3,events)=={"ok":True}
    assert len(events)==1 and requests.get.call_count==2
for error,count in [(Response(429),1),(Response(403),1),(TLS(),1),(Response(502),3)]:
    requests.get=Mock(side_effect=[error]*4)
    try:
        fetch("locations",{},27,3,[])
        raise AssertionError("unexpected success")
    except (TLS,Temporary,ValueError):pass
    assert requests.get.call_count==count
print("true")`,[raw(point(mmsi)),ships,t]);
 assert(result);
});

test('船位重试成功后资料超时沿用既有档案，补查独立追加且不回退当前时间',()=>{
 const main=definition().function.files.find(f=>f.path==='main.py').content;
 const calls=main.slice(main.indexOf('FIELDS ='),main.indexOf('def read_rows'));
 const run=main.slice(main.indexOf('def run()'),main.indexOf('print(json.dumps'));
 const result=python(`
from types import SimpleNamespace
from unittest.mock import Mock
class Response:
    status_code=200
    def __init__(self,data):self.data=data
    def __enter__(self):return self
    def __exit__(self,*args):pass
    def iter_content(self,n):yield json.dumps(self.data).encode()
time=SimpleNamespace(time=lambda:t/1000,monotonic=lambda:0,sleep=Mock())
original=dict(raw["features"][0])
def batch(ms):
    return dict(raw,dataUpdatedTime=iso(ms),features=[dict(original,properties=dict(original["properties"],timestampExternal=ms))])
requests=SimpleNamespace(exceptions=SimpleNamespace(SSLError=PermissionError,Timeout=TimeoutError,
    ConnectionError=ConnectionError,ChunkedEncodingError=ConnectionError,RequestException=OSError),
    get=Mock(side_effect=[TimeoutError(),Response(raw),TimeoutError(),TimeoutError(),Response(batch(t-60000))]))
${calls}
${run}
stamp,old=frame(batch(t-120000),t)
info,pos,_=plan(stamp,old,profiles(ships),{},{},30)
def read_rows(name,keys=None):
    return {r["id"]:r for r in {"${position}":pos,"${vessel}":info,"${track}":[]}[name]}
insert=Mock()
delete=Mock()
answer=run()
assert answer["added"]==answer["backfilled"]==1 and answer["profiles"]==0
assert answer["events"]==["locations:TimeoutError","vessels:TimeoutError","vessels:TimeoutError","vessels:retained"]
assert insert.call_args_list[-1][0][0]=="${position}"
assert insert.call_args_list[-1][0][1][0]["name"]=="MYSTAR"
assert insert.call_args_list[-1][0][1][0]["reported"]==iso(t)
assert insert.call_args_list[0][0][1][0]["reported"]==iso(t-60000)
assert delete.call_count==1
assert answer["gapReportsAdded"]==1
requests.get=Mock(side_effect=[Response(raw),Response(ships),TimeoutError(),Response(batch(t-60000))])
insert.reset_mock()
answer=run()
assert answer["gapReportsAdded"]==answer["backfilled"]==1
assert requests.get.call_args_list[-1].kwargs["params"]==requests.get.call_args_list[-2].kwargs["params"]=={"from":t-120000+1,"to":t-1}
assert answer["events"]==["locations:TimeoutError"]
assert insert.call_args_list[0][0][1][0]["reported"]==iso(t-60000)
requests.get=Mock(side_effect=TimeoutError())
insert.reset_mock()
delete.reset_mock()
try:
    run()
    raise AssertionError("network failure must stop")
except RuntimeError:pass
assert requests.get.call_count==3 and not insert.called and not delete.called
print("true")`,[raw(point(mmsi)),ships,t]);
 assert(result);
});

test('事务候选只向接收表提交当前批次，完成后核对目标，原动作仍可单独回退',()=>{
  const {inbox,action}=atomicCandidate();
  const source=action.function.files[0].content;
  assert.notEqual(action.name,definition().name);
  assert(!source.includes('delete("'+position+'"'));
  assert(!source.includes('insert("'+position+'"'));
  assert(!source.includes('__COMMIT_SNAPSHOT__'));
  assert(source.includes('insert("'+inbox+'"'));
  assert(source.includes('snapshot commit not confirmed'));
  assert(source.includes('insert("'+track+'"'));
  assert(definition().function.files[0].content.includes('insert("'+position+'"'));
});

test('主读取失败按最终阶段脱敏，保留失败状态且不进入本体读写',()=>{
 const main=definition().function.files[0].content;
 const result=python(`
from types import SimpleNamespace
from unittest.mock import Mock
class ReadTimeout(TimeoutError):pass
class ConnectTimeout(TimeoutError):pass
class ReadTimeoutError(Exception):pass
class TLS(OSError):pass
time=SimpleNamespace(time=lambda:t/1000,monotonic=lambda:0,sleep=Mock())
requests=SimpleNamespace(exceptions=SimpleNamespace(SSLError=TLS,Timeout=TimeoutError,
    ConnectionError=ConnectionError,ChunkedEncodingError=ConnectionError,RequestException=OSError))
${main.slice(main.indexOf('FIELDS ='),main.indexOf('def read_rows'))}
${main.slice(main.indexOf('def run()'),main.indexOf('print(json.dumps'))}
for error,kind,count in [(ReadTimeout(),"FeedReadTimeout",3),
    (ConnectTimeout(),"FeedConnectTimeout",3),(ConnectionError(ReadTimeoutError()),"FeedReadTimeout",3),
    (Temporary("HTTP 429"),"FeedRateLimit",1),(TLS(),"FeedTLS",1),
    (HTTPRejected(),"FeedHTTP",1),(Temporary("HTTP 503"),"FeedHTTP",3),
    (ValueError(),"FeedPayload",1),(ConnectionError(),"FeedTransport",3)]:
    request_json=Mock(side_effect=[error]*3)
    try:
        run()
        raise AssertionError("failure lost")
    except RuntimeError as exc:
        assert type(exc).__name__==kind and request_json.call_count==count
        assert str(exc)==f"feed/v1 {kind} attempts={count} elapsedMs=0"
assert str(feed_failure(["x:ReadTimeout","x:budget-before"],40))=="feed/v1 FeedBudget attempts=1 elapsedMs=40000"
print("true")`,[raw(point(mmsi)),ships,t]);
 assert(result);
});
