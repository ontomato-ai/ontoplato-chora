import {z} from 'zod';
import {remoteOps} from './definition.mjs';

export const sourceId=z.string().regex(/^[a-z][a-z0-9-]{0,63}$/).refine(v=>!['sample','source'].includes(v)&&!Object.hasOwn(Object.prototype,v));
const position=z.tuple([z.number().min(-180).max(180),z.number().min(-90).max(90)]);
export const sourceInfo=z.strictObject({id:z.union([sourceId,z.literal('sample')]),groups:z.array(z.string().min(1)),
  bounds:z.tuple([position,position]).nullable()});
export const tileOps=remoteOps.slice(2);
export const extent=z.tuple([z.number().min(-180),z.number().min(-90),z.number().max(180),z.number().max(90)])
  .refine(([w,s,e,n])=>w<e&&s<n);
export const tileCoord=z.tuple([z.int().min(0).max(18),z.int().nonnegative(),z.int().nonnegative()])
  .refine(([z,x,y])=>x<2**z&&y<2**z);
export function address([lon,lat],z){
  const n=2**z,clip=v=>Math.max(0,Math.min(n-1,Math.floor(n*v)));
  return [clip((lon+180)/360),clip((1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)/2)];
}
export function visibleTiles(bounds,zoom){
  const [w,s,e,n]=extent.parse(bounds),z=Math.min(18,Math.max(0,Math.floor(zoom)));
  const [a,b]=address([w,n],z),[c,d]=address([e,s],z);
  if((c-a+1)*(d-b+1)>64)throw Error('视野过大，请缩小窗口后重试');
  const list=[];
  for(let x=a;x<=c;x++)for(let y=b;y<=d;y++)list.push([z,x,y]);
  return list;
}
const reply=z.object({total:z.int().nonnegative(),rows:z.array(z.object({id:z.union([z.string(),z.number()])}).passthrough()),
  count:z.int().nonnegative(),weight:z.number().nullable(),resolution:z.int().min(0).max(22).optional(),elapsed:z.number().nonnegative().optional()});
export async function queryView({op,group,from},bounds,zoom,signal,request=fetch){
  if(from!=='sample'||!remoteOps.includes(op))throw Error('请绑定当前服务已开放的来源');
  return readView({op,group,from},bounds,zoom,signal,request);
}
export async function queryBoundView(step,source,bounds,zoom,signal,request=fetch){
  if(!sourceId.safeParse(source).success||step.from!==source||!remoteOps.includes(step.op))throw Error('来源已变化，请核对绑定后重新选择操作');
  return readView(step,bounds,zoom,signal,request);
}
async function readView({op,group,from},bounds,zoom,signal,request){
  const tiled=tileOps.includes(op),url='/chora-analysis/'+from+'/'+op;
  let revision;
  const params=new URLSearchParams();
  if(group)params.set('group',group);
  async function get(part){
    const r=await request(url+part+'?'+params,{signal:AbortSignal.any([signal,AbortSignal.timeout(10000)]),credentials:'same-origin',redirect:'error'});
    if(r.status===400)throw Error('查询参数无效（400），请核对范围、分类、权重及空值后重试');
    if(!r.ok)throw Error(r.status===403?'没有读取权限，请重新核对来源':'查询失败（'+r.status+'），请检查服务后重试');
    if(from!=='sample'){
      const next=r.headers.get('X-Chora-Revision');
      if(!next||revision&&revision!==next)throw Error('来源修订已变化，已丢弃本次结果，请重新查询');
      revision=next;
    }
    const value=reply.safeParse(await r.json());
    if(!value.success)throw Error('来源返回的数据格式无效');
    if(op==='aggregate'&&value.data.elapsed===undefined)throw Error('缺少服务端统计耗时');
    if(tiled&&value.data.rows.some(r=>!Number.isSafeInteger(r.count)||r.count<1||!Number.isFinite(r.weight)||!r.geometry))throw Error('瓦片缺少统计值或几何');
    return value.data;
  }
  let pages=[];
  if(tiled){
    const tiles=visibleTiles(bounds,zoom);
    for(let i=0;i<tiles.length;i+=6){
      const chunk=await Promise.all(tiles.slice(i,i+6).map(t=>get('/'+t.join('/'))));
      pages.push(...chunk);
    }
  }else{
    params.set('bbox',extent.parse(bounds).join(','));
    let offset=0;
    do{
      params.set('offset',String(offset));const page=await get('');
      if(page.total>10000)throw Error('视野内明细超过 10000 条，请放大地图或改用服务端聚合');
      if(pages.length&&pages[0].total!==page.total||!page.rows.length&&offset<page.total)throw Error('分页不完整，请重新查询');
      pages.push(page);offset+=page.rows.length;
      if(offset>=page.total)break;
    }while(pages.length<20);
  }
  const rows=pages.flatMap(p=>p.rows);
  if((tiled?pages.some(p=>p.total!==p.rows.length):rows.length!==pages[0].total)||new Set(rows.map(r=>r.id)).size!==rows.length)throw Error('分页或瓦片不完整，存在重复或遗漏');
  if(tiled&&pages.some(p=>p.resolution==null||p.resolution!==pages[0].resolution||p.weight==null||p.count!==p.rows.reduce((n,r)=>n+r.count,0)||p.weight!==p.rows.reduce((n,r)=>n+r.weight,0)))throw Error('瓦片层级或统计不一致，请重试');
  const count=tiled?pages.reduce((n,p)=>n+p.count,0):pages[0].count;
  const weight=tiled?pages.reduce((n,p)=>n+p.weight,0):pages[0].weight;
  if(!tiled){
    if(pages.some(p=>p.count!==count||p.weight!==weight))throw Error('分页统计不一致，请重新查询');
    if(op==='query'&&(rows.length!==count||rows.some(r=>r.geometry?.type!=='Point'||!position.safeParse(r.geometry.coordinates).success||typeof r.group!=='string'||r.weight!==null&&!Number.isFinite(r.weight))))throw Error('明细数量或坐标无效');
    if(op==='aggregate'&&(rows.some(r=>![r.count,r.distinct,r.missing].every(Number.isSafeInteger)||r.count<1||r.distinct<1||r.distinct>r.count||r.missing<0||r.missing>r.count||
      (r.missing===r.count?r.weight!==null:!Number.isFinite(r.weight)))||rows.reduce((n,r)=>n+r.count,0)!==count))throw Error('分组或去重统计无效');
  }
  const resolution=pages[0].resolution;
  const summary=(tiled?'已加载 '+pages.length+' 张瓦片':'视野内')+' · '+count+' 条 · 权重和 '+(weight??'无数据')+
    (resolution!=null?' · 分辨率 '+resolution:'')+(op==='heatTile'?' · 热度按非负权重和计算':'')+
    (op==='aggregate'?' · 服务耗时 '+pages[0].elapsed.toFixed(2)+' 毫秒':'');
  return {rows,summary,count,weight,resolution};
}
