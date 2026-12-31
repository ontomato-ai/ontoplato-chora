import {recipe,operations} from './definition.mjs';
import {thematic} from './symbols.mjs';
import {hierarchy,processGeometry,validated} from './geometry.mjs';
import {rasterResult} from './resources.mjs';
import {shape,feature} from '../multi/model.mjs';
import {calculate} from '../../geo-agent/spatial.mjs';
import {disks} from '../../geo-agent/geometry.mjs';
import area from '@turf/area';

function binding(loaded,id){
  const s=loaded.sources.find(a=>a.id===id);
  if(!s?.key||!Array.isArray(loaded.data[id]))throw Error('来源不可读或缺少主键，请重新绑定');
  const rows=loaded.data[id];
  const keys=new Set();
  for(const r of rows){
    const key=r[s.key];
    if(!(typeof key==='string'&&key.trim()||Number.isFinite(key))||keys.has(key))throw Error('主键重复或缺失，请核对来源');
    keys.add(key);
  }
  return {s,rows};
}
export const result=(rows,summary,extra={})=>({rows,summary,...extra});
function step(loaded,q,live){
  const {op,from,to}=q;
  if(op==='raster')return rasterResult(live.raster,q.band,live.position);
  if(op==='distance'){
    if(live.points?.length!==2)throw Error('请在地图上依次点选两个位置');
    const [a,b]=live.points;
    const {meters}=calculate(loaded,{op,a,b});
    return result([{id:'直线',meters,geometry:{type:'LineString',coordinates:[a,b]}}],'直线距离 '+meters.toFixed(2)+' 米');
  }
  if(op==='area'&&live.ring){
    const geometry=validated({type:'Polygon',coordinates:[live.ring]});
    const areaM2=area(feature(geometry));
    return result([{id:'圈选',areaM2,geometry}],'圈选面积 '+areaM2.toFixed(2)+' 平方米');
  }
  const {s,rows}=binding(loaded,from);
  const objects=rows.map(row=>({id:row[s.key],geometry:shape(row,s),row}));
  const items=objects.filter(i=>i.geometry);
  const byKey=new Map(items.map(i=>[i.id,i]));
  const calc=params=>calculate(loaded,{...q,includeGeometry:true,...params});
  const withGeometry=records=>records.map(r=>({...r,geometry:r.geometry??byKey.get(r.id)?.geometry}));
  const omitted=objects.length-items.length;
  if(op==='filter'||op==='boundary'){
    const field=op==='filter'?q.field:q.versionField;
    if(!field||q.equals===undefined||!rows.some(r=>Object.hasOwn(r,field)))throw Error('请选择有权限的字段和值');
    if(op==='boundary'&&q.boundaryId===undefined)throw Error('请选择区域编号，禁止使用名称猜测边界');
    const matches=objects.filter(d=>d.row[field]===q.equals&&(op!=='boundary'||d.row[q.field??s.key]===q.boundaryId));
    if(op==='boundary'&&(matches.length!==1||!matches[0].geometry?.type.endsWith('Polygon')))throw Error('对应主键和版本没有唯一的面边界');
    if(op==='boundary')validated(matches[0].geometry);
    return result(matches.map(d=>({id:d.id,value:d.row[field],geometry:d.geometry})),op==='boundary'?'区域 '+q.boundaryId+' · 版本 '+q.equals+' · 精确匹配':'符合筛选 '+matches.length+' 条',{next:matches.map(d=>d.row),source:s});
  }
  if(op==='style'){
    if(!q.scale)throw Error('请选择设色方式');
    const {legend,style}=thematic(rows,loaded.full?.[from]??rows,q);
    const symbol=({pin:'图钉',diamond:'菱形',circle:'圆形'})[q.icon]??'圆形';
    return result(items.map(d=>({id:d.id,geometry:d.geometry,...style(d.row),value:d.row[q.category||q.measure]})),
      symbol+(q.sized?' · 半径按 '+q.measure+' 的平方根缩放':' · 固定大小')+(omitted?' · '+omitted+' 条缺少几何':''),{legend,icon:q.icon});
  }
  if(op==='importMap'){
    const layer=live.map?.layers.find(l=>l.name===q.field);
    if(!layer?.convertible)throw Error('请导入地图并选择可转换的图层');
    const allowed=layer.geometry==='GeoJSON'?['Point','LineString','Polygon']:[layer.geometry==='Line'?'LineString':layer.geometry];
    if(!items.length||omitted||items.some(r=>!allowed.includes(r.geometry.type.replace(/^Multi/,''))))throw Error('重新绑定的来源几何类型不符或缺失');
    return result(items.map(d=>({id:d.id,geometry:d.geometry,color:layer.color,radius:layer.size})),layer.name+' · 已绑定 '+s.name);
  }
  if(['radius','nearest'].includes(op)){
    const center=byKey.get(q.centerId);
    if(center?.geometry.type!=='Point')throw Error('请点选或选择有坐标的中心对象');
    const target=op==='nearest'&&to?to:from;
    const b=binding(loaded,target);
    const points=b.rows.filter(r=>shape(r,b.s)?.type==='Point');
    if(b.rows.length&&!points.length)throw Error('目标来源没有可用点坐标，请核对绑定');
    const skipped=b.rows.length-points.length;
    const exclude=target===from&&(op==='nearest'||q.excludeCenter);
    const current=exclude?points.filter(r=>r[b.s.key]!==q.centerId):points;
    const found=calculate({sources:loaded.sources,data:{[target]:current}},
      {op:op==='radius'?'buffer':'nearest',center:center.geometry.coordinates,from:target,radius:q.radius});
    const index=new Map(current.map(r=>[r[b.s.key],r]));
    const list=found.map(r=>({...r,geometry:shape(index.get(r.id),b.s)}));
    const range=op==='radius'&&q.radius>0?disks([center],q.radius)[0].geometry:null;
    return result(list,(op==='radius'?'半径 '+q.radius+' 米，含边界，'+(exclude?'不含中心':'含中心'):'最近邻，保留并列')+' · '+list.length+' 个'+(skipped?' · 排除 '+skipped+' 个无坐标对象':''),
      {range,center:center.geometry.coordinates,source:b.s,next:found.map(r=>index.get(r.id))});
  }
  if(omitted)throw Error(omitted+' 条记录没有有效几何，请核对字段及范围');
  if(op==='regions'){
    const target=binding(loaded,to);
    const shapes=new Map(target.rows.map(row=>[row[target.s.key],validated(shape(row,target.s))]));
    const groups=calc({});
    const unique=new Set(groups.flatMap(r=>r.ids));
    return result(groups.map(r=>({...r,geometry:shapes.get(r.id)})),'各区合计 '+groups.reduce((n,r)=>n+r.count,0)+' · 跨区去重 '+unique.size+' · 含边界');
  }
  if(op==='coverage'||op==='blindSpots'){
    const target=binding(loaded,to);
    const mask=target.rows.map(r=>shape(r,target.s));
    const points=mask.length&&mask.every(g=>g?.type==='Point');
    if(points&&!q.radius)throw Error('点覆盖需要明确正半径（米）');
    if(!mask.length)throw Error('缺少覆盖数据，请核实来源');
    items.forEach(d=>validated(d.geometry));mask.forEach(validated);
    const v=calc({ids:q.boundaryId!==undefined?[q.boundaryId]:undefined,radius:points?q.radius:undefined});
    const {geometry,coverage,coveredM2,areaM2,blindM2}=v;
    return result([{id:operations[op],geometry,areaM2,coveredM2,blindM2,coverage}],
      op==='blindSpots'?(geometry?'盲区 '+blindM2.toFixed(2)+' 平方米':'完全覆盖，无盲区'):'覆盖率 '+(coverage*100).toFixed(2)+'% · 已合并重叠范围');
  }
  if(!items.length)return result([],'没有可用对象，请调整筛选');
  if(op==='hierarchy'){
    const cells=hierarchy(items,q);
    return result(cells,'格内计数合计 '+cells.reduce((n,c)=>n+c.count,0)+' · 全局去重 '+new Set(cells.flatMap(c=>c.ids)).size);
  }
  if(['simplify','concave','transform'].includes(op))return result(processGeometry(items,q),op==='transform'?'坐标输出 EPSG:3857（米），地图以 WGS84 显示':'WGS84 · '+operations[op]);
  if(op==='area'||op==='buffers'){
    items.forEach(i=>validated(i.geometry));
    const areas=calc({ids:q.boundaryId===undefined?undefined:[q.boundaryId]});
    return result(areas,'逐项面积合计 '+areas.reduce((n,r)=>n+r.areaM2,0).toFixed(2)+' 平方米，未合并重叠');
  }
  if(op==='nearestEach'){
    if(to&&!binding(loaded,to).rows.length)return result(items.map(i=>({id:i.id,ids:[],meters:null,geometry:i.geometry})),'目标源为空，无最近邻');
    return result(withGeometry(calc({})),'同源排除自身，保留全部并列主键');
  }
  if(op==='clusters'){
    const list=calc({});
    return result(list.map(r=>({...r,role:({noise:'噪声',core:'核心',border:'边界'})[r.role],color:r.cluster?categoryColor(r.cluster):'#8c98a0'})),
      '最少点数含自身 · '+new Set(list.filter(r=>r.cluster).map(r=>r.cluster)).size+' 个簇 · 噪声 '+list.filter(r=>!r.cluster).length+' 个');
  }
  if(op==='hotspots'){
    if(q.measure&&q.radius&&items.every(d=>d.geometry.type==='Point')&&items.every(d=>Number.isFinite(d.row[q.measure])&&d.row[q.measure]===items[0].row[q.measure])){
      return result(items.map(({id,geometry})=>({id,geometry,giStar:null,color:'#8895a2'})),'权重无方差，无可用分数。请更换度量字段');
    }
    return result(calc({}).map(r=>({...r,color:r.giStar==null?'#8895a2':r.giStar<0?'#2476b9':'#c24738'})),
    'Gi* 仅表示局部分数，不判定显著性。灰色为无可用分数');
  }
  if(op==='sites'){
    binding(loaded,to);
    const v=calc({});
    return result(v.selected,'贪心覆盖，不保证全局最优 · 未覆盖 '+v.uncovered.length+' 个');
  }
  if(op==='isochrone'){
    const v=calc({});
    return result(v.segments,'按实际字段耗时 · 可达节点 '+v.nodes.map(i=>i.id).join('、')+' · 仅展示路段');
  }
  if(op==='route'||op==='tour'){
    const v=calc({});
    // 最优路径可能先经过另一途经点，明细按实际路段的首次到达顺序展示。
    const visited=[q.start];
    for(const edge of v.edges){
      const row=byKey.get(edge).row;
      visited.push(row[q.startField]===visited.at(-1)?row[q.endField]:row[q.startField]);
    }
    const stops=op==='route'?visited:[...new Set(visited.filter(id=>v.stops.includes(id))),...q.returnToStart?[q.start]:[]];
    return result([{id:operations[op],...v,stops}],stops.join(' → ')+' · '+v.meters.toFixed(2)+' 米'+(v.seconds!=null?' · '+v.seconds+' 秒':''));
  }
  throw Error('此步骤需要使用对应的数据端入口');
}
const categoryColor=n=>['#00756d','#bd5637','#5356ba','#146caf','#a27414'][n%5];
export function executeAnalysis(loaded,config,live={}){
  const {steps}=recipe(config);
  let previous;
  const trace=[];
  for(const [i,q] of steps.entries()){
    try{
      let input=loaded;
      if([q.from,q.to].includes('@previous')){
        if(!previous)throw Error('缺少上一步结果');
        const source=previous.source??{key:'id',geometry:'geometry'};
        const rows=previous.next??previous.rows;
        input={...loaded,sources:[...loaded.sources,{...source,id:'@previous'}],data:{...loaded.data,'@previous':rows},
          full:{...loaded.full,'@previous':loaded.full?.[source.id]??rows}};
      }
      previous=step(input,q,i===steps.length-1?live:{});
      trace.push({op:q.op,count:previous.rows.length});
    }catch(e){throw Error('第 '+(i+1)+' 步 · '+operations[q.op]+' · '+e.message,{cause:e})}
  }
  return {...previous,trace};
}
