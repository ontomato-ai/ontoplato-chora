// Presentation transforms shared by the query preview and the installed reader.
export type Series = {
  basis?:{type:string;field:string;title:string;unit:string;grain:string;rollup:"SUM"|"AVG"|"MAX"|"MIN"|"VALUE"};
  detail?:{source:string;dimension:string;key:string};
  source:string; dimension:string; measure?:string; task:"trend"|"rank"|"share"; ranked:boolean;
  operation:"COUNT"|"SUM"|"AVG"|"MIN"|"MAX"|"VALUE"; parent?:{source:string;key:string};
};
export function seriesRows(records:Record<string,unknown>[], spec:Series, parents:unknown[] = []) {
  const {dimension,measure,task,operation,ranked} = spec;
  if (Boolean(measure)===(operation==="COUNT")) return;
  if (spec.basis && spec.basis.rollup!==operation) return;
  const groups = new Map<string, {value: number; n: number}>();
  for (const key of parents) groups.set(String(key),{value:0,n:0});
  for (const row of records) {
    if (typeof row[dimension]!=="string" && typeof row[dimension]!=="number") return;
    const key = String(row[dimension]);
    const value = measure ? row[measure] : 1;
    if (typeof value !== "number" || !Number.isFinite(value)) return;
    const prev = groups.get(key);
    if (!prev) groups.set(key,{value,n:1});
    else {
      if (measure && operation === "VALUE") return;
      prev.value = !measure ? prev.value + 1 : operation === "MIN" ? Math.min(prev.value,value)
        : operation === "MAX" ? Math.max(prev.value,value) : prev.value + value;
      prev.n++;
    }
  }
  const rows = Array.from(groups, ([key,g]) => ({key,value: measure && operation === "AVG" ? g.value/g.n : g.value}));
  if (rows.some(r => !Number.isFinite(r.value) || (task === "share" && r.value < 0))) return;
  if (task === "share" && rows.length && !rows.some(r => r.value > 0)) return;
  if (task === "rank" && ranked) rows.sort((a,b) => b.value-a.value);
  if (task === "trend") {
    if (rows.some(r=>!Number.isFinite(Date.parse(r.key))) || new Set(rows.map(r => Date.parse(r.key))).size !== rows.length) return;
    rows.sort((a,b) => Date.parse(a.key) - Date.parse(b.key));
  }
  return rows;
}

// A presentation-only category filter requires the complete per-group distribution to agree on every read.
export function matchesGroups(summary:{key:string;value:number}[], rows:Record<string,unknown>[], detail:NonNullable<Series["detail"]>) {
  const counts=new Map<string,number>();
  const keys=new Set<string>();
  for (const row of rows) {
    const key=row[detail.key], value=row[detail.dimension];
    if ((typeof key!=="string" && !Number.isSafeInteger(key)) || !String(key).trim() || keys.has(String(key)) ||
        typeof value!=="string" || !value.trim()) return false;
    keys.add(String(key));
    counts.set(value,(counts.get(value)??0)+1);
  }
  return counts.size===summary.length && summary.every(r=>counts.get(r.key)===r.value);
}

// Resolve only a pinned platform preset or the current definition's exact defaults.
// The application never stores resolved subject attributes or raw input values.
export type MetricSelector = {mode:"preset";bindingId:string}|{mode:"defaults"};
type ParameterValue = null|string|number|string[]|number[];
export function metricInputs(selector:MetricSelector|undefined,defs:Record<string,unknown>[]) {
  if (selector?.mode==="preset" && typeof selector.bindingId==="string" && selector.bindingId.trim())
    return {bindingId:selector.bindingId};
  if (!selector && defs.length || selector && (selector.mode!=="defaults" || !defs.length)) return;
  const params:Record<string,ParameterValue>={};
  for (const def of defs) {
    const {name,type,value}=def;
    if (typeof name!=="string" || !name.trim() || Object.hasOwn(params,name) || Object.hasOwn(Object.prototype,name) ||
        name==="prototype" || typeof type!=="string" || !Object.hasOwn(def,"value")) return;
    const item=type.replace(/_ARRAY$/,"");
    if (!["TYPE_STRING","TYPE_NUMBER","TYPE_TIME"].includes(item)) return;
    if (value===null) { params[name]=null;continue; }
    const ref=typeof value==="string" && /^\{\{[^{}]+\.[^{}]+\}\}$/.test(value);
    if (ref && (type==="TYPE_STRING" || type==="TYPE_STRING_ARRAY")) { params[name]=value;continue; }
    const accepts=(v:unknown)=>item==="TYPE_NUMBER" ? Number.isFinite(v) : typeof v==="string";
    if (type.endsWith("_ARRAY") ? !Array.isArray(value) || !value.every(accepts) : !accepts(value)) return;
    params[name]=value as ParameterValue;
  }
  return {parameters:params};
}
