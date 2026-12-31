import * as z from 'zod';

// 分析文件独立于地图声明。只允许字段绑定、对象主键和显式计算参数。
export const operations={
  radius:'半径查询',nearest:'最近邻',nearestEach:'逐点最近邻',buffers:'缓冲区',regions:'空间关联',
  coverage:'覆盖率',blindSpots:'盲区',distance:'测距',area:'测面',style:'标注与专题样式',
  clusters:'密度聚类',hotspots:'局部热点',route:'路径规划',tour:'多点路线',isochrone:'等时可达',sites:'候选选址',
  filter:'按字段筛选',boundary:'版本边界',hierarchy:'网格层级',simplify:'几何简化',transform:'坐标转换',concave:'凹包',
  raster:'数值栅格',importMap:'地图导入',query:'视野查询',aggregate:'服务端聚合',
  clusterTile:'动态聚合瓦片',heatTile:'动态热力瓦片',h3Tile:'H3 瓦片',quadTile:'Quadbin 瓦片'
};
export const remoteOps=['query','aggregate','clusterTile','heatTile','h3Tile','quadTile'];
const name=z.string().trim().min(1).max(160).refine(v=>!Object.hasOwn(Object.prototype,v)&&!/[<>\x00-\x1f]|javascript:|https?:|bearer\s|(?:token|password|api.?key)=/i.test(v));
const id=z.union([name,z.number().int()]);
const radius=z.number().min(0).max(20040000),positive=z.number().positive();
const step=z.strictObject({
  op:z.enum(Object.keys(operations)),from:name,to:name.optional(),centerId:id.optional(),excludeCenter:z.boolean().optional(),
  radius:radius.optional(),minPoints:z.int().positive().optional(),limit:z.int().positive().optional(),measure:name.optional(),
  startField:name.optional(),endField:name.optional(),secondsField:name.optional(),bothField:name.optional(),
  bidirectional:z.boolean().optional(),cost:z.enum(['seconds','meters']).optional(),start:id.optional(),end:id.optional(),
  stops:z.array(id).min(1).max(15).optional(),returnToStart:z.boolean().optional(),seconds:positive.optional(),
  field:name.optional(),equals:z.union([id,z.boolean(),z.number()]).optional(),versionField:name.optional(),boundaryId:id.optional(),
  grid:z.enum(['H3','Quadbin']).optional(),resolution:z.int().min(0).max(18).optional(),
  gridAction:z.enum(['parent','children','neighbors','fill']).optional(),tolerance:positive.optional(),maxEdge:positive.optional(),
  label:name.optional(),subtitle:name.optional(),category:name.optional(),scale:z.enum(['category','bands','linear']).optional(),
  cuts:z.array(z.number()).min(1).max(5).optional(),icon:z.enum(['pin','diamond','circle']).optional(),sized:z.boolean().optional(),
  band:name.optional(),group:name.optional()
});
export const recipeSchema=z.strictObject({version:z.literal('chora-analysis-v1'),steps:z.array(step).min(1).max(12)});
export function recipe(raw){
  const parsed=recipeSchema.safeParse(raw);
  if(!parsed.success){
    const {path}=parsed.error.issues[0];
    const at=path[0]==='steps'&&Number.isInteger(path[1])?'第 '+(path[1]+1)+' 步 ':'';
    throw Error(at+'配置无效，请检查版本、参数类型、范围和多余字段');
  }
  return parsed.data;
}
export function encodeSteps(steps){return recipe({version:'chora-analysis-v1',steps})}
export function readFileText(text){
  if(text.length>2_000_000)throw Error('文件超过 2 MB，请缩小范围');
  try{return JSON.parse(text)}catch(e){if(e instanceof SyntaxError)throw Error('文件不是有效 JSON');throw e}
}
// 在有明确空间意图时只建议操作及原句里有单位的数值，不选取业务表或推断路网。
const hints=[
  [/未覆盖|盲区|没有覆盖|覆盖不到|享受不到/,'blindSpots'],[/覆盖率|覆盖.*(面积|占|几成)|面积占/,'coverage'],
  [/热力|热度/,'heatTile'],[/聚合瓦片|合并计数|近处看单个/,'clusterTile'],[/填充|填满|下钻|相邻|邻居/,'hierarchy'],
  [/六边形|蜂窝|H3/i,'h3Tile'],[/方格|方形网格|Quadbin/i,'quadTile'],[/缓冲|往外扩|周围.*画/,'buffers'],
  [/等时|可达|多少时间内|能走到|可以走到|分钟能到/,'isochrone'],[/途经|返程|访问顺序|回起点/,'tour'],[/最快|最短路|逆行|单行道/,'route'],
  [/选址|增设|覆盖尽可能/,'sites'],[/每个.*最近|分别.*最近/,'nearestEach'],[/最近邻|最近的|离.*最近/,'nearest'],
  [/密度聚类|扎堆|落单|算一群/,'clusters'],[/热点|特别高或低|需求集中/,'hotspots'],[/半径|周围|附近|半公里/,'radius'],
  [/直线|测距|相隔/,'distance'],[/面积|平方米|多大/,'area'],[/边界.*版本|版本.*边界|编号.*版本|版本.*编号/,'boundary'],[/片区|各区|每个区域/,'regions'],
  [/颜色|色带|图例|符号|标注|挡住|密集|图标/,'style'],[/栅格|影像|温度图/,'raster'],[/转换坐标|坐标转换/,'transform'],
  [/简化/,'simplify'],[/凹包|外围轮廓/,'concave'],[/导入|搬进来/,'importMap'],[/数据端|服务端|去重数/,'aggregate'],[/视野|屏幕|拖动地图/,'query']
];
export function suggest(text){
  if(/(圈选|框选|框一片|空间选择).*(筛选|条件|日期)/.test(text))return {guide:'请关闭面板，在地图上框选范围，再叠加日期或分类。可逐条移除条件。'};
  if(/(分析流程|步骤|工作流).*(存|重算|重开)|保存.*(分析流程|工作流|步骤)/.test(text))return {guide:'选择第一步操作，计算后点击追加步骤。用导出分析配置单独保存，重开时选择导入分析配置。'};
  if(/[-−]\s*\d|负\s*\d/.test(text))throw Error('参数不能为负，请核对数值与单位');
  const op=hints.find(([re])=>re.test(text))?.[1];
  if(!op)throw Error('未识别出唯一可用的操作，请从清单中选择并确认参数');
  const params={op};
  const length=text.match(/(\d+(?:\.\d+)?)\s*(公里|千米|米)(?!²)/);
  if(['radius','buffers','clusters','hotspots','sites'].includes(op)){
    if(length)params.radius=Number(length[1])*(length[2]==='米'?1:1000);
    else if(/半公里/.test(text))params.radius=500;
  }
  const duration=text.match(/(\d+(?:\.\d+)?)\s*(分钟|秒)/);
  if(duration&&op==='isochrone')params.seconds=Number(duration[1])*(duration[2]==='分钟'?60:1);
  if(op==='route'&&text.includes('最快'))params.cost='seconds';
  if(op==='radius'&&/其他|别的|不含自身/.test(text))params.excludeCenter=true;
  const minimum=text.match(/至少\s*(\d+)/);if(op==='clusters'&&minimum)params.minPoints=Number(minimum[1]);
  return params;
}

// 使用来源身份与几何字段复核绑定。地图工作区与分析配置分别保存。
const identity=z.strictObject({id:name,kind:name,type:name.optional(),key:name,x:name.optional(),y:name.optional(),geometry:name.optional()});
function identities(loaded,steps){
  const ids=new Set(steps.flatMap(s=>remoteOps.includes(s.op)||s.op==='raster'?[]:[s.from,s.to]).filter(k=>k&&k!=='@previous'));
  return [...ids].map(id=>{
    const source=loaded.sources.find(s=>s.id===id);
    if(!source)throw Error('第 '+(steps.findIndex(s=>s.from===id||s.to===id)+1)+' 步 · 来源不可读，请核对权限');
    const {kind,type,key,x,y,geometry}=source;
    return identity.parse({id,kind,type,key,x,y,geometry});
  });
}
export function exportRecipe(loaded,steps){
  const config=encodeSteps(steps);
  if(steps.some(q=>q.op==='distance'))throw Error('临时测距点不保存，请重新点选');
  const file={...config,bindings:identities(loaded,config.steps)};
  importRecipe(loaded,file);
  return file;
}
export function importRecipe(loaded,raw){
  const {bindings,...config}=raw??{};
  const {steps}=recipe(config);
  const bound=z.array(identity).safeParse(bindings);
  if(!bound.success||JSON.stringify(bound.data)!==JSON.stringify(identities(loaded,steps)))throw Error('来源身份或字段已变化，请核对后重新绑定');
  if(steps.some(q=>[q.field,q.label,q.subtitle,q.measure,q.category].some(k=>k&&/password|cookie|token|credential|api.?key|authorization|secret/i.test(k))))throw Error('请移除敏感字段绑定');
  if(steps.some((q,i)=>q.op==='distance'||i<steps.length-1&&[...remoteOps,'raster','importMap'].includes(q.op)))throw Error('文件包含无法独立重放的步骤');
  return steps;
}
