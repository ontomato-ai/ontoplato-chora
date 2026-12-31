import {h} from 'vue';
import areas from './explore-areas.json' with {type:'json'};
import inside from '@turf/boolean-point-in-polygon';
import circle from '@turf/circle';
import {coverage,series,centers} from '../../geo-agent/explore.mjs';
import {dot,line,xy,blue,cyan,orange,gray,violet} from './explore-map.mjs';

const num=n=>Number(n.toFixed(2)).toLocaleString('zh-CN');
const title=t=>h('h3',t);
const note=t=>h('small',t);
const btn=(text,action,on=false,detail)=>h('button',{type:'button',class:{on},onClick:action},[text,detail&&note(detail)]);
const list=(label,items,value,on)=>h('label',[label,h('select',{value,onChange:e=>on(e.target.value)},items.map(item=>{
 const [key,name]=Array.isArray(item)?item:[item,item];return h('option',{value:key},name);
}))]);
const range=(label,value,max,on,min=0,step=1)=>h('label',[label,h('input',{type:'range',min,max,step,value,'aria-label':label,onInput:e=>on(+e.target.value)})]);
const search=s=>h('input',{type:'search',value:s.q,placeholder:'搜索名称或编号','aria-label':'搜索名称或编号',onInput:e=>{s.q=e.target.value;s.page=0}});
const matches=(s,...values)=>values.join(' ').toLowerCase().includes(s.q.trim().toLowerCase());
const ring=(r,m,color)=>({geometry:circle(xy(r),m,{units:'meters'}).geometry,properties:{color}});
const active=(s,id)=>{s.id=id;s.locate++};
function paged(s,rows,draw){
 if(!rows.length)return [note('没有符合条件的记录，请调整筛选。')];
 const size=20,end=Math.ceil(rows.length/size)-1,i=Math.min(end,s.page);
 return [...rows.slice(i*size,(i+1)*size).map(draw),end>0&&h('div',[
   i>0&&btn('上一页',()=>s.page=i-1),note((i+1)+' / '+(end+1)),i<end&&btn('下一页',()=>s.page=i+1)])];
}
const stormTime=r=>r.time.slice(0,16);
function scatter(rows,color,pick){
 const a=rows.filter(r=>r.wind_kt!=null);
 if(!a.length)return note('无有效风速');
 const scale=k=>{
   const v=a.map(r=>r[k]),lo=Math.min(...v),hi=Math.max(...v);
   return r=>hi===lo?0.5:(r[k]-lo)/(hi-lo);
 };
 const x=scale('hpa'),y=scale('wind_kt');
 return h('svg',{viewBox:'0 0 300 120'},[
   h('path',{d:'M12 6V106H294',fill:'none',stroke:gray}),
   ...a.map(r=>h('circle',{cx:21+260*x(r),cy:97-84*y(r),r:5,fill:color(r),opacity:0.76,onClick:()=>pick(r.id)},[
     h('title',r.name+' '+stormTime(r)+' · '+r.hpa+' hPa / '+r.wind_kt+' 节')]))]);
}
function timeline(rows,current,pick){
 const width=288/Math.max(1,rows.length-1);
 const points=rows.map((r,i)=>({r,x:6+i*width,y:95-(r.wind_kt??0)*0.76}));
 const valid=points.filter(p=>p.r.wind_kt!=null);
 return h('svg',{viewBox:'0 0 300 103'},[
   h('path',{d:'M0 19H300',stroke:orange,'stroke-dasharray':'3 3'}),
   ...points.slice(1).map(({x,y,r},i)=>r.wind_kt!=null&&points[i].r.wind_kt!=null&&h('line',{x1:points[i].x,y1:points[i].y,x2:x,y2:y,stroke:cyan,'stroke-width':2})),
   ...valid.map(({x,y,r})=>h('circle',{cx:x,cy:y,r:r===current?5:3,fill:r.wind_kt>=100?orange:cyan,onClick:()=>pick(r.id)},[h('title',stormTime(r)+' · '+r.wind_kt+' 节')])),
   ...points.filter(({r})=>r===current).map(({x})=>h('path',{d:'M'+x+' 0V103',stroke:blue,'stroke-width':2,'pointer-events':'none'}))
 ]);
}
function storm({rows,plan},s,play){
 const single=plan.mode==='journey',names=[...new Set(rows.map(r=>r.name))],peak=Math.max(...rows.map(r=>r.wind_kt??0));
 const filtered=rows.filter(r=>(!s.name||s.name===r.name)&&(!s.grade||s.grade===r.grade)&&(!s.wind||r.wind_kt>=s.wind));
 const shown=single?filtered.slice(0,s.frame+1):filtered;
 const cur=single?shown.at(-1):shown.find(r=>r.id===s.id);
 const pick=id=>{s.running=false;s.frame=filtered.findIndex(r=>r.id===id);active(s,id)};
 const reset=(k,v)=>{s[k]=v;s.running=false;s.frame=rows.length-1;s.id='';s.locate=0;s.page=0};
 const color=r=>single?(r.wind_kt===peak?orange:r.wind_kt>=100?violet:cyan):names.indexOf(r.name)?orange:blue;
 const shapes=[];
 for(const name of names){
   const track=rows.filter(r=>r.name===name&&(!single||cur&&r.time<=cur.time));
   for(let i=1;i<track.length;i++)if(shown.includes(track[i])&&shown.includes(track[i-1]))shapes.push(line([track[i-1],track[i]],color(track[i]),3));
 }
 for(const r of shown)shapes.push(dot(r,color(r),r===cur?10:single&&r.wind_kt>=100?7:5,r===cur?r.name+(r.wind_kt==null?' · 缺测':' '+r.wind_kt+' 节'):''));
 const tools=[single?btn(s.running?'暂停':'播放',()=>play(filtered.length),s.running):list('台风',[['','全部'],...names],s.name,v=>reset('name',v)),
   single&&filtered.length&&range('观测时刻',Math.min(s.frame,filtered.length-1),filtered.length-1,v=>{s.running=false;s.frame=v;s.locate=0}),
   list('等级',[['','全部'],...new Set(rows.map(r=>r.grade))],s.grade,v=>reset('grade',v)),
   range('风速 ≥ '+s.wind+' 节',s.wind,peak,v=>reset('wind',v)),btn('≥ 100 节',()=>reset('wind',100),s.wind===100),
   btn('重置',()=>{reset('grade','');reset('name','');reset('wind',0)})];
 const side=[title(cur?cur.name+' · '+stormTime(cur):'选择观测点'),cur&&h('p',(cur.wind_kt==null?'风速缺测':cur.wind_kt+' 节')+'　'+cur.hpa+' hPa　等级 '+cur.grade+' · '+cur.longitude+'°E / '+cur.latitude+'°N')];
 if(single)side.push(title('风速变化 · 按观测顺序'),timeline(rows,cur,id=>{reset('grade','');reset('wind',0);s.frame=rows.findIndex(r=>r.id===id)}),note('虚线 100 节 · 蓝线指示当前帧 · 空白为缺测'));
 for(const t of series(shown)){
   const rr=shown.filter(x=>x.name===t.name);
   side.push(title(t.name+' · '+t.count+' 次观测'),note('风速峰值 '+(t.peak??'缺测')+' 节 · 最低 / 平均气压 '+t.low+' / '+t.mean+' hPa'),
     h('p','风速有效 '+t.valid+' 次，达到 100 节 '+t.strong+' 次'),
     ...[...new Set(rr.map(r=>r.grade))].sort().map(k=>{
       const n=rr.filter(r=>r.grade===k).length;
       return btn('等级 '+k,()=>reset('grade',k),s.grade===k,n+' 次 · '+num(100*n/t.count)+'%');
     }));
 }
 side.push(title('横轴 气压 hPa · 纵轴 风速 节'),scatter(shown,color,pick),title('观测明细 · 北京时间'),
   ...paged(s,filtered,r=>btn(stormTime(r),()=>pick(r.id),cur===r,r.name+' · '+(r.wind_kt==null?'缺测':r.wind_kt+' 节'))));
 return {shapes,tools,side,pick,all:rows,focus:s.locate&&cur&&!s.running?[cur]:rows,fit:s.locate,
  stats:[['当前观测',shown.length+' / '+rows.length],['风速 ≥ 100 节',shown.filter(r=>r.wind_kt>=100).length],['当前时刻',cur?stormTime(cur):'按点查看']],
  foot:'JMA 最佳路径 · 北京时间 · 缺测不计入风速统计 · '+(single?'青 普通或缺测 / 紫 ≥100 节 / 橙 峰值':'蓝 '+names[0]+' / 橙 '+names[1])+' · 仅连接连续观测点'};
}
function transfer({rows,targets,context},s){
 const count=(r,m)=>r.near.filter(x=>x.m<=m).length;
 const label=r=>(r.name||'出入口')+' '+(r.ref||'')+' · '+r.id.split('/').at(-1);
 const boundaries=context.filter(t=>t.geometry.type.endsWith('Polygon'));
 const data=rows.map(r=>({...r,n:count(r,s.radius),drop:count(r,500)-count(r,300)}));
 const view=data.filter(r=>(!s.inside||boundaries.some(b=>inside(xy(r),b.geometry)))&&matches(s,label(r))&&r.n<=s.max)
   .sort((a,b)=>s.sort==='减少最多'?b.drop-a.drop:s.sort==='最近距离远'?b.near[0].m-a.near[0].m:a.n-b.n);
 const cur=view.find(r=>r.id===s.id)??view[0],byId=new Map(targets.map(t=>[t.id,t]));
 const shapes=context.map(t=>({geometry:t.geometry,properties:{color:gray,width:2}}));
 const pick=id=>{if(view.some(r=>r.id===id))active(s,id)};
 const side=[title('接驳明细')];
 if(cur){
   const nearby=cur.near.filter(t=>t.m<=s.radius);
   shapes.push(ring(cur,s.radius,blue),line([cur,byId.get(cur.near[0].id)],orange,3));
   for(const t of new Set([cur.near[0],...nearby]))shapes.push(dot(byId.get(t.id),cyan,5,byId.get(t.id).name));
   side.push(title(label(cur)),note('最近 '+byId.get(cur.near[0].id).name+' · '+num(cur.near[0].m)+' 米'),
     h('details',[h('summary','周边 '+nearby.length+' 个站台 · 查看距离'),...nearby.map(t=>h('div',{class:'xp-station'},[byId.get(t.id).name||t.id,note(num(t.m)+' 米')]))]));
 }
 for(const r of view)shapes.push(dot(r,r===cur?orange:blue,r===cur?10:5,r===cur?r.ref:''));
 const max=Math.max(...data.map(r=>r.n));
 return {shapes,pick,all:rows,focus:s.locate&&cur?[cur,...cur.near.filter((t,i)=>!i||t.m<=s.radius).map(t=>byId.get(t.id))]:rows,fit:s.locate+'-'+s.radius+'-'+cur?.id,
   tools:[search(s),btn('街道内',()=>{s.inside=!s.inside;s.id='';s.locate=0},s.inside),... [300,500].map(m=>btn(m+' 米',()=>s.radius=m,s.radius===m)),range('站台 ≤ '+Math.min(s.max,max),Math.min(s.max,max),max,n=>s.max=n),
     list('排序',['减少最多','最近距离远','站台最少'],s.sort,v=>s.sort=v)],
   side:[...side,title('出入口 · 500 → 300 米变化'),...paged(s,view,r=>btn(label(r),()=>pick(r.id),cur===r,r.n+' 站 · 减少 '+r.drop))],
   stats:[['出入口',view.length],['半径内关联对数',view.reduce((n,r)=>n+r.n,0)],['当前半径',s.radius+' 米']],
   foot:'© OpenStreetMap 贡献者 · 蓝 地铁出口 / 绿 公交站台 / 橙 最近直线连接 · 按独立站台统计，非步行里程'};
}
function sites({rows,targets},s){
 const pairs=rows.flatMap((r,i)=>rows.slice(i+1).map(t=>({a:r,b:t,...coverage([r,t],targets,s.radius)})));
 pairs.sort((a,b)=>b[s.goal]-a[s.goal]||b.total-a.total);
 const plan=pairs.find(p=>p.a.id===s.a&&p.b.id===s.b)??pairs[0];
 const pick=id=>{
  const r=rows.find(r=>r.id===id);
  if(!r){s.id=id;return}
  const alt=r===plan.a?plan.b:plan.a;
  const target=pairs.find(p=>[p.a,p.b].includes(r)&&[p.a,p.b].includes(alt));
  s.a=target.a.id;s.b=target.b.id;
 };
 const shapes=[plan.a,plan.b].map(r=>ring(r,s.radius,blue));
 for(const r of targets)shapes.push(dot(r,plan.union.has(r.id)?cyan:r.meters>1000?orange:gray,s.id===r.id?10:5,s.id===r.id?r.name:''));
 for(const r of rows)shapes.push(dot(r,[plan.a,plan.b].includes(r)?blue:violet,10,r.name));
 const choose=p=>{s.a=p.a.id;s.b=p.b.id};
 return {shapes,pick,focus:targets,fit:0,tools:[range('半径 '+s.radius+' 米',s.radius,1500,m=>s.radius=m,100,50),
   ...[500,800,1000].map(m=>btn(m+' 米',()=>s.radius=m,s.radius===m)),
   ...[['total','覆盖最多'],['help','优先补缺']].map(([k,v])=>btn(v,()=>{s.a='';s.b='';s.goal=k},s.goal===k))],
   stats:[['双站方案',plan.a.name+' + '+plan.b.name],['去重覆盖',plan.total+' / '+targets.length],['重复覆盖',plan.overlap],['补缺',plan.help+' / '+plan.gaps]],
   side:[title('全部候选组合 · 覆盖 / 补缺'),...pairs.map(p=>btn(p.a.name+' + '+p.b.name,()=>choose(p),plan===p,p.total+' / '+p.help)),
     title('原距离超过 1 公里的小区'),...targets.filter(r=>r.meters>1000).map(r=>btn(r.name,()=>pick(r.id),r.id===s.id,(plan.union.has(r.id)?'已补足':'待补足')+' · '+r.meters+'m'))],
   foot:'© OpenStreetMap 贡献者 · 圆形为直线服务范围 · 蓝 入选 / 紫 备选 / 绿 覆盖 / 橙 仍未覆盖的远距小区 / 灰 其他小区'};
}
function outlineBounds(){
 const bounds=[Infinity,Infinity,-Infinity,-Infinity];
 for(const [,g] of areas){
   const points=g.coordinates.flat(g.type==='MultiPolygon'?2:1);
   for(const [x,y] of points){
     bounds[0]=Math.min(bounds[0],x);bounds[1]=Math.min(bounds[1],y);
     bounds[2]=Math.max(bounds[2],x);bounds[3]=Math.max(bounds[3],y);
   }
 }
 return [{longitude:bounds[0],latitude:bounds[1]},{longitude:bounds[2],latitude:bounds[3]}];
}
const extent=outlineBounds();
function regions({rows},s){
 const total=items=>items.reduce((n,r)=>n+r.pop,0);
 const all=rows.filter(r=>r.region!=='未分区'&&r.pop>=s.min*10000),groups=centers.map(([name,longitude,latitude])=>{
   const members=all.filter(r=>r.region===name);
   return {id:name,name,longitude,latitude,pop:total(members),count:members.length};
 }).sort((a,b)=>b.pop-a.pop);
 const selected=[s.a,s.b].filter(Boolean);
 const shown=all.filter(r=>(!selected.length||selected.includes(r.region))&&matches(s,r.name,r.english,r.region))
   .sort((a,b)=>b[s.metric]-a[s.metric]);
 const detail=s.zoom>=5||s.q||selected.length||s.detail;
 const pick=id=>{
   if(groups.some(g=>g.id===id)){s.a=id;s.b='';s.page=0;s.id=''}
   else active(s,id);
 };
 const cur=shown.find(r=>r.id===s.id);
 const colors=r=>selected.length===2?(r.region===s.a?blue:orange):cyan;
 const opts=[['','全部'],...groups.map(g=>g.name)];
 const change=(k,v)=>{s[k]=v;s.id='';s.page=0};
 const tools=[search(s),...['a','b'].map((k,i)=>list(i?'对比':'分区',opts,s[k],v=>change(k,v))),
   list('排名',[['pop','人口'],['area','面积'],['density','密度']],s.metric,v=>change('metric',v)),
   range('≥ '+s.min+' 万人',s.min,3000,n=>change('min',n),0,10),
   btn('全国',()=>Object.assign(s,{a:'',b:'',id:'',q:'',min:0,page:0,detail:false,locate:s.locate+1}))];
 const sizes=groups[0].pop||1;
 const shapes=detail?shown.map(r=>dot(r,cur===r?orange:colors(r),cur===r?10:3+Math.sqrt(r.pop/rows[0].pop)*11,r===cur||r.pop>5000000?r.name:'')):
   groups.filter(g=>g.count).map(g=>dot(g,'hsl('+(204-34*g.pop/sizes)+',70%,'+(68-38*g.pop/sizes)+'%)',4+6*Math.sqrt(g.pop/sizes),g.name));
 if(!detail){
   for(const [name,geometry] of areas){
     const g=groups.find(x=>x.name===name);
     const ratio=Math.sqrt((g?.pop??0)/sizes);
     const color=g?.count?'hsl('+(202-32*ratio)+',75%,'+(90-62*ratio)+'%)':gray;
     shapes.unshift({geometry,properties:{color,alpha:g?0.68:0.23,id:name}});
   }
 }
 const focus=cur?[cur]:(selected.length||s.q)&&shown.length?shown:extent;
 const detailRow=r=>r.name+' · '+num(r.pop/10000)+' 万人';
 const side=[title(detail?'聚居区排名':'各区人口合计 · 点击下钻'),cur&&h('p',detailRow(cur)+' · '+cur.english+' · '+cur.region+' · '+cur.area+' km² · '+num(cur.density)+' 人/km² · 数据可信度 '+cur.quality),
   ...(detail?paged(s,shown,r=>btn(detailRow(r),()=>pick(r.id),cur===r,r.area+' km² · '+num(r.density)+' 人/km²')):
     groups.filter(g=>g.count).map(g=>btn(g.name,()=>pick(g.id),false,g.count+' 个 · '+num(g.pop/10000)+' 万人')))];
 const stats=[['聚居区',shown.length],['人口合计',num(total(shown)/10000)+' 万人'],...[...new Set(selected)].map(k=>[k,num(total(shown.filter(r=>r.region===k))/10000)+' 万人'])];
 return {shapes,all:extent,focus,fit:[s.a,s.b,s.q,s.id,s.locate].join('|'),pick,tools,stats,side,
   foot:'UN DESA · WUP 2025 / 2026 年中预测 · 按聚居区人口中心分组，非行政区常住人口。原始 2084 条中 1 条未分区，已排除。放大查看城市，名称参照 TMC，边界来自 DataV。'};
}
function network({rows},s){
 const by=new Map(rows.map(r=>[r.id,r]));
 const opts=[['','全部'],...rows.map(r=>[r.id,r.city+' · '+r.id])];
 const change=(k,v)=>{s[k]=v;s.id='';s.page=0};
 const selected=[...new Set([s.a,s.b].filter(Boolean))].map(id=>by.get(id));
 const orig=selected.length?selected:rows;
 const routes=orig.flatMap(a=>a.routes.filter(([,km])=>km>=s.km).map(([id,km])=>({a,b:by.get(id),km}))).sort((a,b)=>b.km-a.km);
 const links=orig.map(p=>new Set(routes.filter(t=>t.a===p).map(t=>t.b.city)));
 const common=selected.length===2?[...links[0]].filter(v=>links[1].has(v)):[];
 const shown=routes.filter(t=>matches(s,t.b.id,t.b.name,t.b.city,t.b.english)&&
   (selected.length!==2||!s.filter||(s.filter==='共同'?common.includes(t.b.city):!common.includes(t.b.city))));
 const highlight=shown.find(t=>t.a.id+t.b.id===s.id);
 const ports=new Set(shown.flatMap(t=>[t.a,t.b]));
 const pick=id=>{if(by.has(id))change('a',id)};
 const shapes=shown.map(t=>{
   if(!selected.length)return line([t.a,t.b],'#5d99bf',0.25);
   const dx=t.b.longitude-t.a.longitude,dy=t.b.latitude-t.a.latitude;
   const curve=Array.from({length:21},(_,i)=>{
     const k=i/20,bend=0.47*k*(1-k);
     return {longitude:t.a.longitude+dx*k-dy*bend,latitude:t.a.latitude+dy*k+dx*bend};
   });
   return line(curve,t===highlight?violet:t.a===orig[0]?blue:orange,t===highlight?5:1.6);
 });
 if(highlight&&!selected.length)shapes.push(line([highlight.a,highlight.b],violet,5));
 for(const p of ports)shapes.push(dot(p,selected.includes(p)?orange:common.includes(p.city)?violet:cyan,selected.includes(p)?9:4,selected.includes(p)||p===highlight?.b?p.city+' '+p.id:''));
 const tools=[list('出发机场',opts,s.a,v=>change('a',v)),list('对比机场',opts,s.b,v=>change('b',v)),
   range('≥ '+s.km+' 公里',s.km,Math.ceil(routesMax(rows)/100)*100,n=>change('km',n),0,100),
   selected.length===2&&list('目的城市',[['','全部'],'共同','独有'],s.filter,v=>change('filter',v)),search(s)];
 const side=[title('航程分布 · 当前有向连接'),...[0,1000,2000,3000,4000].map(min=>{
   const n=shown.filter(r=>r.km>=min&&r.km<min+1000).length;
   return h('div',{class:'xp-bar'},[note(min+'–'+(min+999)),h('span',{style:{width:(100*n/Math.max(1,shown.length))+'%'}}),note(n)]);
 }),title('按航程由远到近'),highlight&&h('p',highlight.a.name+' → '+highlight.b.name),
   ...paged(s,shown,t=>btn(t.a.id+' → '+t.b.city+' '+t.b.id,()=>active(s,t.a.id+t.b.id),highlight===t,t.km+' km'))];
 const stats=[['有向连接',shown.length],['最远',shown.length?shown[0].km+' km':'—'],...selected.map((p,i)=>[p.id+' 目的城市',links[i].size]),...(selected.length===2?[['共同',common.length]]:[])];
 return {shapes,tools,pick,stats,side,all:rows,focus:highlight?[highlight.a,highlight.b]:rows,fit:s.id,
   foot:'Jonty airline-route-data · 2026-09-25 公开快照 · 连线示意，非实时航班 · 蓝 / 橙 区分始发机场，紫色点为共同目的城市。城市数按距离统计。'};
}
function routesMax(rows){return Math.max(...rows.flatMap(t=>t.routes.map(r=>r[1])))}
export const scenes={journey:storm,contrast:storm,coverage:sites,transfer,regions,network};
