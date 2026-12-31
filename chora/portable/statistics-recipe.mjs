// The formal metric can be refreshed by a different viewer. Its only inputs
// are queries and a typed configuration. Never embed preview rows or results.
const program=String.raw`# ontomato-python:2
import json
from datetime import datetime, timedelta, timezone
from pathlib import Path
from query_runtime import query, parameters

def load(path):
    return json.loads(Path(path).read_text(encoding="utf-8"))

def text(v):
    if isinstance(v, bool):
        return "true" if v else "false"
    return str(v)

def period(v, step):
    zone = timezone(timedelta(hours=8))
    if isinstance(v, (float, int)):
        dt = datetime.fromtimestamp(v / 1000, zone)
    else:
        try:
            dt = datetime.fromisoformat(v.replace("Z", "+00:00"))
        except (TypeError, ValueError, AttributeError):
            return None
        dt = (dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)).astimezone(zone)
    if step != "minute":
        dt = dt.replace(minute=0)
    if step in ("day", "week", "month"):
        dt = dt.replace(hour=0)
    if step == "week":
        dt -= timedelta(days=dt.weekday())
    if step == "month":
        dt = dt.replace(day=1)
    return dt.strftime("%Y-%m-%d %H:%M")

def selected(records, metric, key):
    rows = records[metric["source"]]
    if "match" in metric:
        rows = [r for r in rows if r[metric["match"]] == key]
    if "where" in metric:
        rows = [r for r in rows if text(r[metric["where"]]) == metric["equals"]]
    return rows

def calculate(rows, metric):
    op = metric["operation"]
    if op == "COUNT":
        return len(rows)
    values = [r[metric["measure"]] for r in rows if r[metric["measure"]] is not None]
    if op == "DISTINCT":
        return len(set(v for v in values if v != ""))
    if not values or any(type(v) not in (int, float) for v in values):
        raise ValueError("invalid measure")
    if op == "AVG":
        return sum(values) / len(values)
    return {"SUM": sum, "MAX": max, "MIN": min}[op](values)

def grouped(records, spec):
    metrics = spec["metrics"]
    groups = {}
    for row in selected(records, metrics[0], None):
        value = row[spec["field"]]
        if value is None:
            continue
        label = period(value, spec["stepSize"]) if "stepSize" in spec else text(value)
        if label:
            groups.setdefault(label, []).append(row)
    result = [{"label": k, **{m["id"]: calculate(rows, m) for m in metrics}} for k, rows in groups.items()]
    return sorted(result, key=lambda r: r["label"] if "stepSize" in spec else -r["value0"])

def evaluate(records, spec):
    if spec["kind"] == "groups":
        return grouped(records, spec)
    result = []
    for side in spec.get("sides", [{}]):
        key = None
        label = "汇总"
        if spec["kind"] == "pair":
            parents = [r for r in records[spec["parent"]] if str(r[spec["parentKey"]]) == parameters[side["parameter"]]]
            if len(parents) != 1:
                raise ValueError("missing selection")
            key = parents[0][spec["parentKey"]]
            name = parents[0].get(side.get("labelField")) or key
            label = side["side"] + " · " + text(name)
        result.append({"label": label, **{m["id"]: calculate(selected(records, m, key), m) for m in spec["metrics"]}})
    return result

spec = load("scope.json")
records = {source: query(load(path)) for source, path in spec["queries"].items()}
for source, rows in records.items():
    ids = [r[spec["keys"][source]] for r in rows]
    if None in ids or len(set(ids)) != len(rows):
        raise ValueError("missing or duplicate key")
print(json.dumps({"answer": evaluate(records, spec)}, ensure_ascii=False, allow_nan=False))
`;

function queryFile(source,fields,path,question){
 const keys=[...new Set([source.key,...fields.filter(Boolean)])];
 if(![source.type,...keys].every(k=>typeof k==='string'&&/^[A-Za-z_][\w.:-]*$/.test(k))||
    !keys.every(k=>Object.hasOwn(source.display.labels,k)&&!source.display.derived?.some(f=>f.as===k)))
   throw Error('统计需要直接绑定可读的本体字段。');
 const variable='item';
 const dsl={problem:question,answer:{steps:[{
   graph:{patterns:[{objects:[{idx:0,variable,class:source.type}]}],pattern_logic:'and'},
   output:{fields:keys.map(field=>({variable,field,as:field})),to_user:true}
 }]}};
 return {path,content:JSON.stringify(dsl)};
}
export function statisticsRecipe(plan,stats){
 const {kind,metrics,field,stepSize,parent,sides}=stats;
 const scope={kind,metrics:metrics.map(({title,type,...cfg})=>cfg),keys:{},queries:{},field,stepSize};
 const parameters=parent?{choraLeft:String(sides[0].value),choraRight:String(sides[1].value)}:{};
 if(parent)Object.assign(scope,{parent,parentKey:plan.sources.find(s=>s.id===parent).key,
   sides:sides.map(({side,labelField},i)=>({parameter:i?"choraRight":"choraLeft",side,labelField}))});
 const question=kind==='pair'?'按地图左右选择的主键关联记录，分别汇总各项指标。':
   kind==='total'?'按地图指标的聚合方式汇总可读记录。':'按地图的分组字段和统计方式聚合可读记录。';
 const files=[{path:'main.py',content:program}];
 for(const source of plan.sources){
   const fields=metrics.filter(m=>m.source===source.id).flatMap(m=>[m.measure,m.match,m.where,field]);
   if(source.id===parent)fields.push(...sides.map(s=>s.labelField));
   if(!fields.length)continue;
   scope.keys[source.id]=source.key;
   scope.queries[source.id]='queries/source'+files.length+'.json';
   files.push(queryFile(source,fields,scope.queries[source.id],question));
 }
 files.push({path:'scope.json',content:JSON.stringify(scope)});
 const columnLabels={label:stats.dimension,...Object.fromEntries(metrics.map(m=>[m.id,m.title]))};
 return {title:'地图指标统计',question,recipe:{kind:'files',parameters,files,columnLabels},
   assumptions:['只统计当前身份可读的记录。'],decisionIds:[],
   selfCheck:{scope:'地图已绑定的本体来源',filters:question,grain:kind==='pair'?'每侧一行':kind==='groups'?'每组一行':'汇总一行',
     denominator:'直接按指标定义聚合，不重算百分比',nullGroups:'数值聚合排除空值，记录计数保留空值，缺少选中主键时停止'}};
}

export function statisticCharts(stats,path,legacy=false){
 return stats.metrics.map(({title,type,id})=>{
   const pie=type==='pie';
   const encode=pie?{itemName:'label',value:id}:{x:'label',y:id};
   // The native card already shows its heading. Reserve both category slots
   // explicitly so the host's compact axis does not drop the second side.
   if(stats.kind==='pair'&&!legacy){
     const axisLabel={interval:0,hideOverlap:false,width:146,overflow:'break',lineHeight:17,margin:10};
     const label={show:stats.rows.every(row=>Number.isSafeInteger(row[id])),position:'top',color:'#274154'};
     return {title:{text:title,show:false},tooltip:{trigger:'axis'},color:['#087a69','#3868ad'],
       grid:{left:12,right:12,bottom:12,top:32,containLabel:true},
       dataset:[{id:'metric',dimensions:['label',id],source:[]}],
       xAxis:{type:'category',axisLabel},yAxis:{type:'value'},
       series:[{id,type,datasetId:'metric',encode:{...encode,label:id},colorBy:'data',barMaxWidth:100,label}],
       ontomato:{dataset:{path}}};
   }
   return {title:{text:title},tooltip:{},dataset:[{id:'metric',dimensions:['label',id],source:[]}],
     ...pie?{legend:{bottom:0}}:{xAxis:{type:'category'},yAxis:{type:'value'}},
     series:[{id,type,datasetId:'metric',encode}],ontomato:{dataset:{path}}};
 });
}
