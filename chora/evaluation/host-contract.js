  function choraComponent(value) {
    if (value === "local-carto-operations:InspectionMap") return "chora-operations:ChoraInspectionMap";
    return value.replace(/^local-carto-lab:/u, "chora:").replace(/^(chora:)?Carto(?=[A-Z])/u, "$1Chora");
  }
  function choraPlan(value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return value;
    const plan = value;
    const next = { ...plan };
    let changed = false;
    if (plan.version === "carto-map-v1") {
      next.version = "chora-map-v1";
      changed = true;
    }
    for (const key of ["nodes", "controls", "panels"]) {
      const list = plan[key];
      if (!Array.isArray(list)) continue;
      next[key] = list.map((item) => {
        if (!item || typeof item !== "object" || !("component" in item) || typeof item.component !== "string") return item;
        const component = choraComponent(item.component);
        if (component === item.component) return item;
        changed = true;
        return { ...item, component };
      });
    }
    return changed ? next : value;
  }
  function choraComposition(value) {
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
  // The old workspace key hashes the original JSON, including property order.
  // This copy is only for matching a previous key and its exact panel contents.
  function legacyDraft(plan){
    if(plan.version==='analysis-v1'&&plan.map)return {...plan,map:legacyDraft(plan.map)};
    const old={...plan};
    if(old.version==='chora-map-v1')old.version='carto-map-v1';
    for(const key of ['nodes','controls','panels']){
      if(Array.isArray(plan[key]))old[key]=plan[key].map(item=>{
        if(typeof item.component!=='string')return item;
        const component=item.component.replace(/^(chora:)?Chora(?=[A-Z])/,'$1Carto').replace(/^chora:/,'local-carto-lab:');
        return {...item,component};
      });
    }
    return old;
  }
  // Convert a complete selection graph only. The host and the snapshot reader
  // both derive this declaration from the original attachment.
  function linkedSnapshot() {}
  const identifier=value=>typeof value==='string'&&/^[A-Za-z][\w-]{0,100}$/.test(value);
  // A draft pins a declaration to the original authorized query. Never import
  // row data or generated executable content into the workspace.
  const contentPath=/^\/api\/assistant\/sessions\/[a-zA-Z0-9_-]+\/artifacts\/[a-zA-Z0-9_-]+\/content$/;
  const declaration=html=>html.match(/<script\b[^>]*\bid="composition"[^>]*>([\s\S]*?)<\/script>/i)?.[1];
  const graphCatalog={"CategoryShare":[["dimension","measure","period"],["selectedPeriod","selectedCategory"],["selection"]],
    "TimeDistribution":[["dimension","measure"],[],["selection"]],
    "DevicePoints":[["device","longitude","latitude","period","infoTitle","infoFields","infoTheme","infoMode","infoHover"],["selectedPeriod","selectedDevice"],[]],
    "InspectionReports":[["report","time","period","device","note","order","orderType"],["selectedPeriod","selectedDevice"],[]],
    "FlowArcs":[["route","sourceLongitude","sourceLatitude","targetLongitude","targetLatitude"],["selectedRoute"],["selection"]],
    "CategoryList":[["dimension","measure","period"],["selectedPeriod","selectedCategory"],["selection"]],
    "PieChart":[["dimension","measure","period"],["selectedPeriod","selectedCategory"],["selection"]],
    "Formula":[["measure","operation","category","period"],["minimum","maximum","selectedBin","selectedCategory","selectedPeriod"],[]],
    "DataTable":[["displayColumns","measure","category","period"],["minimum","maximum","selectedBin","selectedCategory","selectedPeriod"],[]],
    "Histogram":[["measure","bins"],[],["selection"]],
    "NumericRange":[["measure"],[],["minimum","maximum"]],
    "ChoraFormula":[["measure","operation","category","period"],["minimum","maximum","selectedCategories","selectedBins","selectedTimes","selectedIds"],[]],
    "ChoraCategory":[["dimension","measure","replayTime"],["selectedCategories","chartKind","palette","selectedIds","selectedTimes"],["selection"]],
    "ChoraPie":[["dimension","measure","replayTime"],["selectedCategories","chartKind","palette","selectedIds","selectedTimes"],["selection"]],
    "ChoraHistogram":[["measure","bins"],[],["selection"]],
    "ChoraRange":[["measure"],[],["minimum","maximum"]],
    "ChoraTimeSeries":[["dimension","measure","stepSize"],[],["selection"]],
    "ChoraTable":[["displayColumns","measure","category","period"],["minimum","maximum","selectedCategories","selectedBins","selectedTimes","selectedIds"],[]],
    "ChoraBar":[["dimension","measure","replayTime"],["selectedCategories","chartKind","palette","selectedIds","selectedTimes"],["selection"]],
    "ChoraScatterPlot":[["x","y"],[],[]],
    "ChoraComparativeCategory":[["dimension","measure","series"],["selectedCategories"],["selection"]],
    "ChoraComparativeFormula":[["dimension","measure"],[],[]],
    "ChoraComparativePie":[["dimension","measure","series"],["selectedCategories"],["selection"]],
    "ChoraFeatureSelection":[["device","longitude","latitude","period","targetLongitude","targetLatitude","measure","boundaries","infoTitle","infoFields","infoTheme","infoMode","infoHover","replayTime"],["selectedPeriod","selectedDevice","selectedCategories","selectedTimes","mapKind","palette","background","effects","camera"],["geometry","selection","picked","activeId"]],
    "ChoraLegend":[["label","color"],[],[]],
    "ChoraStyleControl":[[],["deckState"],["chartKind","palette","mapKind","background","effects","camera"]],
    "ChoraInfoCard":[["device","infoTitle","infoFields","infoTheme"],["selectedDevice","selectedCategories"],[]],
    "ChoraPlayback":[["period"],[],["selection"]]};
  function generic(json){
    const raw=choraPlan(JSON.parse(json));
    if(raw.recipe||raw.version||!Array.isArray(raw.nodes)||!raw.nodes.length||!Array.isArray(raw.links))return;
    if(typeof raw.title!=='string'||!raw.title.trim()||raw.title.length>100||raw.locale!=null&&typeof raw.locale!=='string')return;
    const ids=new Map(),used=new Set();
    for(const n of raw.nodes){
      const name=n.component?.split(':')[1];
      if(!identifier(n.id)||ids.has(n.id)||!Object.hasOwn(graphCatalog,name)||n.component!=='chora:'+name)return;
      if(!Object.hasOwn(raw.datasets,n.dataset)||typeof n.dataset!=='string'||!Array.isArray(raw.datasets[n.dataset].rows))return;
      if(Object.keys(n).some(k=>!['component','id','dataset','config','layout','title'].includes(k)))return;
      if(n.title!=null&&typeof n.title!=='string')return;
      const [fields]=graphCatalog[name];
      if(!n.config||Object.entries(n.config).some(([k,v])=>!fields.includes(k)||!['string','number'].includes(typeof v)))return;
      ids.set(n.id,graphCatalog[name]);
    }
    for(const link of raw.links){
      if(Object.keys(link).length!==2||typeof link.from!=='string'||typeof link.to!=='string')return;
      const [a,out,...x]=link.from.split('.'),[b,input,...y]=link.to.split('.');
      if(a===b||x.length||y.length||used.has(link.to)||!ids.get(a)?.[2].includes(out)||!ids.get(b)?.[1].includes(input))return;
      used.add(link.to);
    }
    if(raw.layout&&(!['split','auto','grid','stack','fullscreen'].includes(raw.layout.type)||Object.keys(raw.layout).some(k=>!['type','columns'].includes(k))))return;
    for(const n of raw.nodes)if(n.layout&&Object.entries(n.layout).some(([k,v])=>
      ['x','y','w','h'].includes(k)?!Number.isInteger(v):k==='float'?!ids.has(v):k!=='side'||!['left','right'].includes(v)))return;
    const {title,locale,layout,nodes,links}=raw;
    return {version:'analysis-v1',title,locale,layout,nodes,links};
  }
  async function artifactReference() {}
