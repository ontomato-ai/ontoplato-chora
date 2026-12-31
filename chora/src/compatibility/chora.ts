// Names are translated only in declaration slots. Do not touch instance IDs,
// titles, column names, source hashes, user data or executable panel content.
export function choraComponent(value: string): string {
  if (value === "local-carto-operations:InspectionMap") return "chora-operations:ChoraInspectionMap";
  return value.replace(/^local-carto-lab:/u, "chora:").replace(/^(chora:)?Carto(?=[A-Z])/u, "$1Chora");
}

export function choraPlan(value: unknown): unknown {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  const plan = value as Record<string, unknown>;
  const next = { ...plan };
  let changed = false;
  if (plan.version === "carto-map-v1") {
    next.version = "chora-map-v1";
    changed = true;
  }
  for (const key of ["nodes", "controls", "panels"]) {
    const list = plan[key];
    if (!Array.isArray(list)) continue;
    next[key] = list.map((item: unknown) => {
      if (!item || typeof item !== "object" || !("component" in item) || typeof item.component !== "string") return item;
      const component = choraComponent(item.component);
      if (component === item.component) return item;
      changed = true;
      return { ...item, component };
    });
  }
  return changed ? next : value;
}

export function choraComposition(value: unknown): unknown {
  if (!value || typeof value !== "object") return value;
  if ("version" in value && value.version === "analysis-v1" && "map" in value) {
    const map = choraPlan(value.map);
    return map === value.map ? value : { ...value, map };
  }
  if ("version" in value && (value.version === "analysis-live-v1" || value.version === "analysis-live-v2") && "view" in value) {
    const view = choraPlan(value.view);
    return view === value.view ? value : { ...value, view };
  }
  return choraPlan(value);
}

export function choraProjection<T extends { componentId: string; config: Record<string, unknown> }>(input: T): T {
  const id = input.componentId;
  if (!id.startsWith("local-carto-lab:") && id !== "local-carto-operations:InspectionMap" &&
      id !== "chora:ChoraMap" && id !== "chora-operations:ChoraInspectionMap" && id !== "local-analysis-page:AnalysisPage") return input;
  const componentId = choraComponent(id);
  let config = input.config;
  for (const key of ["definition", "liveAnalysis"]) {
    const text = config[key];
    if (typeof text !== "string" || !/carto-map-v1|local-carto-lab:|Carto[A-Z]/u.test(text)) continue;
    const original: unknown = JSON.parse(text);
    const converted = choraComposition(original);
    if (converted !== original) config = { ...config, [key]: JSON.stringify(converted) };
  }
  return componentId === id && config === input.config ? input : { ...input, componentId, config };
}
