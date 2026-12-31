import { z } from "zod/v3";
// Deployment-owned field bindings. Neither layout nor component preferences belong here.
const name = z.string().trim().min(1);
const endpoint = z.object({ type: name, field: name }).strict();
// Terms are owned by a deployment, scoped to an exact ontology field. No presentation hints.
const term = endpoint.extend({title:name,aliases:z.array(name)}).strict();
const measure=term.extend({role:z.literal("measure"),unit:name,grain:name,rollup:z.enum(["SUM","AVG","MAX","MIN","VALUE"])});
export const measureBasis=measure.omit({aliases:true,role:true});
export const semanticRule = z.discriminatedUnion("role",[
  term.extend({role:z.literal("dimension")}),
  measure,
]);
export type SemanticRule = z.infer<typeof semanticRule>;
export const bindingsSchema = z.object({
  semantics:z.array(semanticRule).optional(),
  sources: z.array(z.object({
    type: name, key: name, name: name.optional(), x: name.optional(), y: name.optional(), time: name.optional(), requiresTimestamp: z.boolean().optional(),
  }).strict()),
  predicates: z.array(z.object({
    type: name, field: name, title: name, equals: name, values: z.array(name).nonempty(),
  }).strict()).optional(),
  relations: z.array(z.object({ parent: endpoint, child: endpoint }).strict()),
}).strict();
// Schema descriptions are read-only matching evidence, never model instructions.
export type Bindings = z.infer<typeof bindingsSchema> & {labels?:Record<string,string>};
const attr = z.object({ name, attrDesc:z.unknown(), primaryKey: z.boolean().nullish() });
const relationship = z.object({
  fromclass: name, toclass: name, type: name.nullish(), fromField: name.nullish(),
  toField: name.nullish(), linkTable: name.nullish(),
});
const schema = z.object({
  classes: z.array(z.object({ className: name, attrs: z.array(attr) })),
  relationships: z.array(relationship),
});

// Match OntologyRelation.of, including legacy FK definitions without a type.
// A graph edge or junction cannot be implemented by comparing two columns.
export function discoverBindings(raw: unknown, types: string[], registered: Bindings): Bindings {
  const facts = schema.parse(raw);
  const rules=bindingsSchema.shape.semantics.parse(registered.semantics)??[];
  const semantics:SemanticRule[]=[];
  const labels:Record<string,string>={};
  const selected = new Set(types);
  const fields = new Map<string,Set<string>>();
  const sources: Bindings["sources"] = [];
  for (const {className:type,attrs} of facts.classes) {
    const names = new Set(attrs.map(a=>a.name));
    if (!selected.has(type) || fields.has(type) || names.size!==attrs.length)
      throw new Error("Ambiguous ontology class or field");
    fields.set(type,names);
    const terms=rules.filter(r=>r.type===type);
    if (new Set(terms.map(r=>r.field)).size!==terms.length || terms.some(r=>!names.has(r.field)))
      throw new Error("Duplicate or unavailable semantic field");
    semantics.push(...terms);
    for (const a of attrs) {
      if (typeof a.attrDesc==="string" && a.attrDesc.trim()) labels[JSON.stringify([type,a.name])]=a.attrDesc.trim();
    }
    const keys = attrs.filter(a=>a.primaryKey);
    const previous = registered.sources.filter(s=>s.type===type);
    if (keys.length>1 || previous.length>1) throw new Error("Ambiguous ontology key");
    const key = keys[0]?.name ?? previous[0]?.key;
    if (!key || !names.has(key)) continue;
    if (previous.length && previous[0].key!==key) throw new Error("Ontology key changed");
    sources.push({...previous[0],type,key});
  }
  if (fields.size!==selected.size) throw new Error("Incomplete ontology scope");
  const keys = new Map(sources.map(s=>[s.type,s.key]));
  const relations: Bindings["relations"] = [];
  const overrides = new Set<string>();
  const pair = (a:string,b:string) => JSON.stringify([a,b].sort());
  function add(parent:{type:string;field:string},child:{type:string;field:string}) {
    if (keys.get(parent.type)!==parent.field || !fields.get(child.type)?.has(child.field)) return;
    if (!relations.some(r=>r.parent.type===parent.type && r.parent.field===parent.field &&
        r.child.type===child.type && r.child.field===child.field)) relations.push({parent,child});
  }
  for (const r of facts.relationships) {
    if (!selected.has(r.fromclass) || !selected.has(r.toclass)) continue;
    overrides.add(pair(r.fromclass,r.toclass));
    if (r.linkTable || (r.type && r.type!=="fk") || !r.fromField || !r.toField) continue;
    add({type:r.toclass,field:r.toField},{type:r.fromclass,field:r.fromField});
  }
  for (const r of registered.relations) {
    if (!overrides.has(pair(r.parent.type,r.child.type))) add(r.parent,r.child);
  }
  const predicates = registered.predicates?.filter(p=>fields.get(p.type)?.has(p.field));
  return {sources,relations,predicates,...(semantics.length?{semantics}:{}),...(Object.keys(labels).length?{labels}:{})};
}
