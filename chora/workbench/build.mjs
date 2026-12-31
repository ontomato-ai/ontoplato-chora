import {mkdir} from 'node:fs/promises';
import {readFile,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const root=fileURLToPath(new URL('../',import.meta.url)),here=path.join(root,'workbench');
const skill=path.resolve(root,'../dist/catalog');
await mkdir(skill,{recursive:true});
// Catalogue grouping is installation metadata, outside the renderer contract.
const items=JSON.parse(await readFile(path.join(root,'package/components.json'),'utf8'))
  .map(({group,...definition})=>definition);
import {layoutContract} from './src/composition-layout.mjs';
const discovery=items.map((item,index)=>({...item,
  category:'general',
  ...index===0?{compositionLayout:layoutContract}:{},
  choraMapV1:describeMember(item.exportName,kinds,widgetKinds)}));
if(discovery.some(c=>c.componentId!=='chora:'+c.exportName||c.choraMapV1.section==='legacy'||canonical(c.exportName)!==c.exportName)
    ||new Set(discovery.map(c=>c.exportName)).size!==discovery.length)throw Error('非正式或重复组件进入新建目录');
const retired=JSON.parse(await readFile(path.join(here,'compatibility.json'),'utf8'));
await writeFile(path.join(skill,'compatibility.json'),JSON.stringify(retired,null,2)+'\n');
await writeFile(path.join(skill,'catalog.json'),JSON.stringify(discovery,null,2)+'\n');
// The panel authoring catalogue lists each official visualization once.
const widgetCatalogue=items.filter(c=>!['ChoraPlayback','ChoraInfoCard'].includes(c.exportName)&&['chora/official','chora/map-widgets'].includes(c.module));
const catalogueText=JSON.stringify(widgetCatalogue,null,2)+'\n';
await writeFile(path.join(root,'package/dist/chora-widgets.json'),catalogueText);
await writeFile(path.join(skill,'chora-widgets.json'),catalogueText);


import {kinds,widgetKinds} from '../src/multi/model.mjs';
import {describeMember,controls,tools,canonical} from '../src/multi/contract.mjs';
import {emptyPlan,checkPlan} from '../src/multi/model.mjs';
function example(dashboard=false){
  const p=emptyPlan('空间分析');
  p.sources=[{id:'items',kind:'snapshot',key:'id',x:'x',y:'y'}];
  p.layers=[{id:'points',source:'items',type:'Point',map:'map',name:'位置',category:'category'}];
  p.nodes=[{id:'list',source:'items',name:'记录',component:'ChoraTable',config:{
    targetLayer:'points',displayColumns:JSON.stringify(['id','category',{field:'timestamp',type:'datetime',timeZone:'Asia/Shanghai'}])}}];
  if(dashboard){
    p.panels=[{id:'charts',component:'ChoraWidgetPanel',side:'right'}];
    p.nodes.push({id:'groups',component:'ChoraCategory',source:'items',panel:'charts',name:'分类',config:{dimension:'category'}},
      {id:'dates',component:'ChoraDateRangeControl',source:'items',name:'日期',config:{dimension:'timestamp'}});
    p.filterBindings=[{from:'groups',scope:'global'},{from:'dates',scope:'global'}];
  }
  return checkPlan(p);
}
await writeFile(path.join(skill,'multi-map.json'),JSON.stringify({
  version:'chora-map-v1',types:kinds,example:example(),dashboard:example(true),
  controls:{types:controls,tools,usage:'Optional controls[] replaces built-ins. Omit for default controls, [] for none. Bind map, optional layer for editors, legend or manager. owners limits filter chips/reset.'},
  panels:'Optional panels[]: id, component, side top/left/right/bottom, columns 1..4. ChoraFloatingPanel needs map + corner top-left/top-right/bottom-left/bottom-right. Use panel ID on any node or control. Ordering follows array order.',
  inputs:'ChoraTextControl (placeholder), ChoraCategoryControl (multiple), ChoraDateControl, ChoraDateRangeControl and ChoraNumericControl bind config.dimension. Beijing civil dates. State is transient.',
  table:items.find(c=>c.exportName==='ChoraTable').config.find(k=>k.name==='displayColumns').description,
  interactions:'ChoraTable config.targetLayer and optional rowKey: highlight on hover and locate on click via relations. ChoraInfoCard: device, infoTitle, infoTheme and infoFields JSON string. Use filterBindings to link the layer to a card. Aggregates COUNT/SUM/AVG/MIN/MAX/DISTINCT use operation, measure. Time stepSize minute/hour/day/week/month.',
  edit:'python3 render.py --edit previous-plan.json changes.json updated-plan.json output.html. changes is a list of {op:add|update|remove,section:maps|layers|nodes|controls|panels|filterBindings|links,id,value}. Match filterBindings by from, links by to. Update merges config. IDs and source data are preserved. Validate before rendering. For defaults add explicit controls to replace the implicit set.',
  sources:'Replace all sample identifiers with actual query fields. Each snapshot source id references retrieved datasets[id]. Use ontology and the authorized type with key/x/y for live maps. Do not invent object types or rows.',
  layers:'Ordered bottom to top. Any number of instances. Each needs id, map, source, type, name. Use visible, color, palette, opacity, size, measure, category, label, where/equals, infoTitle, infoFields (JSON string), infoMode popup/panel, infoHover on/off.',
  thematic:{
    Choropleth:'Bind geometry to Polygon or MultiPolygon, measure to a numeric property and palette to Sunset.',
    Column:'Bind x/y or Point geometry and a nonnegative measure. Use autoScale:true for viewport sizing, pitch on the map and a pitch control.',
    VectorTile:'Use a tile source with an authorized service ID in type. MVT, no dataset or record joins.',
    RasterTile:'Use a tile source with an authorized service ID in type. PNG, location only, no record joins.'
  },
  nodes:'Use component exportName, source, name, config. For categories and hourly series, omit measure to count source rows.',
  relations:'key with left and right or intersects, direction forward/both. filterBindings scope global/self/source/targets/highlight/view.'
},null,2));
