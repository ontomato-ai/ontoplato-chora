const extent=()=>n===47?D.energy:D.outline.coordinates[0]
function ring(s,r,c,alpha=.12,edge=true){
 const [x,y]=p(s),path=new Path2D();path.arc(x,y,r*scale*zoom/111195,0,Math.PI*2);fill(path,c,alpha);if(edge)stroke(path,c,1.05,.8)
}
function stores(a,color,mark=false){
 for(const d of a){dot(d,color,mark?5.8:4.1,'#fff',1.3,d,d.name+' · '+d.status+'<br>月租 '+fmt(d.rent)+' 元');if(mark&&(zoom>1.7||a.length<=5))label(d,d.id,color)}
}
function compareScene(){
 const plans=D.plans,limit=n===16?[40000,50000,60000,80000][tabs('budget',['4 万','5 万','6 万','8 万'],2)]:Infinity
 const valid=plans.filter(d=>d.rent<=limit),choices=[{keys:[],ids:[],rent:0,gain:0},...valid.slice(0,9)]
 const opts=choices.map((a,i)=>i?a.keys.join(' + '):'当前营业点'),dual=is(15,52)
 function choose(k,initial,label){if((bucket[k]??0)>=choices.length)bucket[k]=0;if(bucket[k]===undefined)bucket[k]=Math.min(initial,choices.length-1);return choices[select(k,opts.map(v=>label+v),label)]}
 const first=choose('l',dual?0:1,dual?'左 · ':'方案 · '),second=dual?choose('r',1,'右 · '):null
 if(dual)divider=w/2
 if(n===52){if(bucket.start===undefined){mode='rect';bucket.start=1}add('tools','button',mode?'框选中':'框选',()=>{mode=mode?'':'rect';render()},mode?'on':'');add('tools','button','清空两侧',()=>{delete bucket.area0;delete bucket.area1;shape=[];render()})}
 const results=[]
 for(const [i,a] of (dual?[first,second]:[first]).entries()){
  g.save();let offset=dx,sc=scale
  if(dual){g.beginPath();g.rect(i*w/2,0,w/2,h);g.clip();dx+=(i-.5)*w/2;scale*=.51}
  base(false)
  if(!hidden.has('现状范围'))polygon(D.cover[1].geometry,pal[0],pal[0],.18,.6)
  const b=new Set(a.ids),unmet=[],gained=[]
  D.d.forEach((d,j)=>{if(d[5]<=800)return;const yes=b.has(d[7])
   const key=yes?'新增覆盖':'尚未覆盖'
   if(!hidden.has(key))dot(d,yes?pal[2]:pal[1],yes?1.7:.85,null,0,null,null,yes?.9:.38)
   ;(yes?gained:unmet).push(d)})
  const picked=D.options.filter(d=>a.keys.includes(d.id))
  picked.forEach(d=>ring(d,800,pal[2]));stores(D.centers,C.acc);stores(picked,pal[2],true)
  const area=bucket['area'+i]
  if(area)drawShape(area)
  if(drag?.side===i&&draft.length)drawShape(draft)
  const u=area?unmet.filter(d=>inside(d,area)):unmet
  results.push({unmet:sum(u,d=>d[2]),count:u.length,added:a.gain})
  g.restore();dx=offset;scale=sc
 }
 if(dual){shape=[];g.fillStyle=C.road;g.fillRect(w/2,0,1,h);results.forEach((v,i)=>{g.fillStyle=C.text;g.font='bold 12px system-ui';g.textAlign='center';g.fillText((i?'右':'左')+' · 未覆盖 '+fmt(v.unmet)+' 单/日',w*(i?.75:.25),89)})}
 const u=results[0]
 stats(dual?'左侧未覆盖 · 单/日':'新增覆盖 · 单/日',fmt(dual?u.unmet:u.added),dual?[['右侧未覆盖',fmt(results[1].unmet)],['左减右',fmt(u.unmet-results[1].unmet)],['左侧未覆盖点',fmt(u.count)],['右侧未覆盖点',fmt(results[1].count)]]:[['每月租金',fmt(first.rent)],['新增网点',first.keys.length],['剩余需求',fmt(u.unmet)],['需求覆盖率',pct(1-u.unmet/D.totals.orders)]],dual?(n===52?'分别在左右图内拖出矩形。各自统计选中范围内的未覆盖需求。':'切换左右方案，比较同一批需求点。两图同步缩放。'):'按月租预算过滤，在单店与双店组合中比较新增订单。')
 bars('可选组合 · 新增单量',choices.slice(1,7).map((d,i)=>[d.keys.map(k=>k.slice(-2)).join(' + '),d.gain,pal[2],fmt(d.gain),d===(dual?second:first)]),i=>{bucket[dual?'r':'l']=i+1})
 details('测算条件',[['半径','800 米'],['基础营业店',D.centers.length],['备选点',D.options.length],['参与比较',valid.length+' 组']])
 legend([['现状范围',pal[0]],['新增覆盖',pal[2]],['尚未覆盖',pal[1]]]);note('候选标注显示门店编号','按每个需求点的球面距离计算。组合新增量扣除现状覆盖与重复覆盖。框选结果仅覆盖所选范围。')
}
function nearestScene(){
 const opts=n===47?D.energy.filter(v=>v.kind==='汇集站'):D.options
 const k=select('q',opts.map(d=>d.name||d.id),'选择起点'),s=opts[k]
 let list
 if(n===47){
 const distance=(a,b)=>{const r=Math.PI/180,x=xy(a),y=xy(b);return 12742017.6*Math.asin(Math.sqrt(Math.sin((y[1]-x[1])*r/2)**2+Math.cos(x[1]*r)*Math.cos(y[1]*r)*Math.sin((y[0]-x[0])*r/2)**2))}
 list=D.energy.filter(v=>v.kind!=='汇集站').map(d=>({a:s,b:d,m:distance(s,d)})).sort((a,b)=>a.m-b.m).slice(0,7)
 if(bucket.centered!==k||bucket.end!==bucket.rank){
  if(bucket.centered!==k)bucket.rank=0
  const best=list[bucket.rank||0]
  zoomTo([(s.longitude+best.b.longitude)/2,(s.latitude+best.b.latitude)/2],lim(.35*Math.min(w,h)*111195/(scale*best.m),3,440))
  bucket.centered=k;bucket.end=bucket.rank
 }
 const shortlist=new Set(list.map(d=>d.b.id))
 for(const e of D.line)if(shortlist.has(e.dest)||e.origin===s.id||shortlist.has(e.origin))line(e.geometry.coordinates,C.road,1.2,.58)
 for(const v of D.energy)dot(v,C.road,3.7)
 }else{
 base();list=D.nearest.map((v,i)=>({a:D.options[i],b:find(D.centers,v.ids[0]),m:v.meters}))
 stores(D.centers,pal[0]);stores(D.options,pal[1])
 }
 if(n===17){if(bucket.b===undefined)bucket.b=22;const j=select('b',D.centers.map(d=>d.name),'终点');const a=xy(s),b=xy(D.centers[j]),r=Math.PI/180
 list=[{a:s,b:D.centers[j],m:12742017.6*Math.asin(Math.sqrt(Math.sin((a[1]-b[1])*r/2)**2+Math.cos(a[1]*r)*Math.cos(b[1]*r)*Math.sin((a[0]-b[0])*r/2)**2))}]}
 const current=n===18?list[k]:list[n===47?(bucket.rank||0):0]
 for(const d of list){if(d!==current)line([d.a,d.b],C.muted,1,.7,[3,3])}
 const {a,b,m}=current
 line([a,b],pal[3],3);target(a,pal[1]);target(b,pal[0]);label(a,a.name||a.id,C.text,-20);label(b,b.name||b.id,C.text,20)
 label([(a.longitude+b.longitude)/2,(a.latitude+b.latitude)/2],fmt(m)+' m',pal[3],0,12)
 const sorted=sort(list,d=>-d.m)
 stats(n===17?'球面距离':'当前连线 · 米',fmt(m)+(n===17?' m':''),[['起点',a.id],['终点',b.id]],n===17?'切换起点或终点重新测距。':'点击距离排行切换重点连线。虚线为其余关联。')
 bars(n===18?'逐店最近距离':'距离 · 米',sorted.slice(0,9).map(d=>[n===18?d.a.id:d.b.id,d.m,d===current?pal[3]:pal[0]]),i=>{bucket[n===18?'q':'rank']=list.indexOf(sorted[i])})
 details('端点信息',[[a.id,xy(a).join(' / ')],[b.id,xy(b).join(' / ')]])
 legend([['起点',pal[1],null],['终点',pal[0],null],['连线',pal[3],null]])
 note('WGS84 · 球面测距','按球面最短距离计算，不反映实际行驶距离。'+(n===47?'从汇集站查找最近的非汇集站设施。':''))
}
function scene(){
 if(is(15,16,52))return compareScene()
 if(is(17,18,47))return nearestScene()
 if(n===30)return greedy()
 const q=tabs('r',D.settings.radii.map(v=>fmt(v)+' 米'),D.settings.selected),z=D.cover[q],radius=z.radius,c=z.coverage
 if(n===19)return radiusQuery(radius)
 const zone=bucket.zone?find(D.zones,bucket.zone):null
 const idx=zone?D.zones.indexOf(zone):-1
 const rows=idx<0?D.d:D.d.filter(v=>v[4]===idx),inside=rows.filter(v=>v[5]<=radius),gap=rows.filter(v=>v[5]>radius),over=inside.filter(v=>v[6]<=radius)
 const orders=a=>sum(a,v=>v[2]),people=a=>sum(a,v=>v[3])
 const covered=orders(inside),total=orders(rows),blind=total-covered,high=gap.filter(v=>v[2]>=75)
 if(n===11&&bucket.ring){for(const d of rows){if((d[5]<=radius?1:2)===bucket.ring)dot(d,bucket.ring===1?pal[0]:pal[1],1.3,null,0,null,null,.54)}}
 const regions=D.zones.map(v=>({...v,open:0,covered:0}))
 for(const d of D.d)regions[d[4]][d[5]>radius?'open':'covered']+=d[2]
 const selected=n===54?tabs('stage',['① 需求','② 过滤','③ 归区'],2):2
 const bg=is(2,5,20)||n===54&&selected===0
 const split=is(59,60,11,54,2)&&selected===2
 const emphasis=n===24?D.join:zone?[zone.id]:[]
 const Z=n===24?D.cut[q]:null
 const viewAll=n===2&&tabs('shop',[D.label+'品牌','全部业态'])===1
 const toggle=is(3,22)?tabs('gap',['全部盲点','高需求']):0
 base(false)
 const peak=Math.max(...regions.map(v=>v.open))
 for(const v of regions){const fillBy=n===60?v.open/v.orders:v.open/peak
  polygon(v.geometry,split?ramp(fillBy,1):null,C.road,split?.7:.3,.7,v,v.name+'<br>未覆盖 '+fmt(v.open)+' 单/日 · '+pct(v.open/v.orders))}
 if(bg&&!hidden.has('需求热力'))heat(rows,d=>d[2])
 if(!hidden.has('盲区')&&is(21,22,24))polygon(z.uncovered,pal[1],pal[1],.14,1)
 if(!hidden.has('服务范围')&&selected>0&&!split){
  if(n===20){for(const d of z.disks)polygon(d.geometry,pal[0],pal[0],.21,1.1)}
  else polygon(z.geometry,pal[0],pal[0],bg?.08:.22,1.1)
 }
 if(is(3,22,54)&&selected>0&&!hidden.has('未覆盖点')){
  for(const d of toggle?high:gap)dot(d,d[2]>=75?pal[3]:pal[1],d[2]>=75?2.2:1.1,null,0,null,null,.58)}
 if(is(5,20,21,11)&&!hidden.has('高需求盲点'))for(const d of high)dot(d,pal[3],1.9,'white',.6,d,'未覆盖 · '+d[2]+' 单/日<br>最近门店 '+fmt(d[5])+' 米')
 if(n===20&&!hidden.has('重叠区点'))for(const d of over)dot(d,pal[2],1.2)
 if(n===24){
  if(hidden.has('盲区'))polygon(D.cover[q].uncovered,null,pal[1],.07,.4)
  polygon(D.cut[q].geometry,pal[3],pal[3],.48,1.5)
 }
 for(const v of regions.filter(v=>emphasis.includes(v.id)))polygon(v.geometry,null,C.text,1,2)
 if(n===2&&viewAll){for(const v of D.store)dot(v,pal[['便利店','生鲜市集','餐饮','咖啡','商超'].indexOf(v.category)],2.3,'white',.45,v,v.name+' · '+v.status+'<br>到访 '+fmt(v.visits)+' 人次/日')}
 else if(!hidden.has('营业门店')&&selected>0){stores(D.centers,C.acc);if(n===2)stores(D.options,pal[1],true)}
 if(zone)label(zone,zone.name,C.text,-16)
 const ratio=covered/total,area=is(21,22,24)
 const metric=n===21?pct(c):n===22?sq(z.blindM2):n===24?sq(Z.areaM2):n===3?fmt(toggle?high.length:gap.length):n===2?fmt(viewAll?D.store.length:D.centers.length+D.options.length):n===54?fmt(selected===0?rows.length:gap.length):n===20?fmt(over.length):pct(ratio)
 const heading=({2:'当前网点 · 家',3:'未覆盖需求点',20:'多店重叠覆盖 · 点',21:'全域面积覆盖率',22:'全域剩余盲区',24:'相交区域 · 盲区',54:'本步骤需求点'})[n]||'日需求覆盖率'
 stats(heading,metric,area?[...(n===24? [['四区总面积',sq(D.joinArea)],['服务交集',sq(D.joinArea-Z.areaM2)],['四区内盲区',sq(Z.areaM2)],['全域覆盖率',pct(c)]]:[['全域面积',sq(z.areaM2)],['覆盖面积',sq(z.coveredM2)],['盲区面积',sq(z.blindM2)],['未覆盖单量',fmt(D.totals.orders-z.orders)]])]:[['未覆盖单/日',fmt(blind)],n===20?['已覆盖单/日',fmt(covered)]:['覆盖人数',fmt(people(inside))],['高需求盲点',fmt(high.length)],['订单覆盖率',pct(ratio)]],n===24?'黑线为四个社区，橙色为全域盲区，红色是两者相交的部分。':n===20?'切换半径观察服务圈交叠。蓝点至少被两家营业门店覆盖，订单只计一次。':'切换半径，再点社区查看服务缺口。点同一区域可恢复全域。')
 if(n===11){
 const a=ratio*360
 $('plot').innerHTML='<h2>需求结构 · 单/日</h2><div class="flex" style="gap:14px"><div style="padding:16px;border-radius:50%;background:conic-gradient('+pal[0]+' '+a+'deg,'+pal[1]+' 0)"><div style="background:var(--paper);border-radius:50%;width:56px;height:56px;display:grid;place-items:center">'+pct(ratio)+'</div></div><div>已覆盖　'+fmt(covered)+'<br>有缺口　'+fmt(blind)+'</div></div>'
  const donut=$('plot').querySelector('.flex>div')
  donut.style.cursor='pointer'
  donut.onclick=e=>{const box=donut.getBoundingClientRect(),angle=(Math.atan2(e.clientY-box.top-box.height/2,e.clientX-box.left-box.width/2)*180/Math.PI+450)%360
   const choice=angle<=a?1:2;bucket.ring=bucket.ring===choice?0:choice;render()}
  add('plot','button',bucket.ring?'恢复全部需求':'查看未覆盖点',()=>{bucket.ring=bucket.ring?0:2;render()})
 }else{
 const rank=sort(regions,d=>n===60?d.open/d.orders:d.open).slice(0,6)
 bars(n===60?'需求缺口占比':'未覆盖需求 · 单/日',rank.map(v=>[v.name,n===60?v.open/v.orders:v.open,pal[1],n===60?pct(v.open/v.orders):fmt(v.open),zone?.id===v.id]),i=>{bucket.zone=bucket.zone===rank[i].id?'':rank[i].id;focus=null})
 if(is(59,60))$('plot').querySelectorAll('.bar').forEach((el,i)=>{el.firstChild.style.width=pct(rank[i].open/rank[i].orders);el.style.background=pal[0]})
 }
 if(focus?.brand){target(focus);label(focus,focus.name);details(focus.name,[['业态',focus.category],['状态',focus.status],['月租',fmt(focus.rent)+' 元'],['日到访',fmt(focus.visits)+' 人次']])}
 else details(zone?.name||'全域 · 需求口径',[['需求点',fmt(rows.length)],['已覆盖点',fmt(inside.length)],['重复覆盖点',fmt(over.length)],['日需求',fmt(total)+' 单'],['未覆盖人数',fmt(people(gap))+' 人']])
 if(n===3)sort(gap,d=>d[2]).slice(0,5).forEach(v=>add('detail','button',D.zones[v[4]].name+'　'+v[2]+' 单　'+fmt(v[5])+' m',()=>{zoomTo(v,4);focus=v;render()},'pick'))
 if(Array.isArray(focus))target(focus)
 const lg=[['营业门店',C.acc]]
 if(!split&&selected)lg.push(['服务范围',pal[0]])
 if(bg)lg.push(['需求热力','linear-gradient(90deg,#3abfbd,#ffc54b,#d13349)'])
 if(is(3,22,54))lg.push(['未覆盖点',pal[1]])
 if(is(5,20,21,11))lg.push(['高需求盲点',pal[3]])
 if(is(21,22,24))lg.push(['盲区',pal[1]])
 if(n===20)lg.push(['重叠区点',pal[2]])
 if(n===24)lg.push(['交集',pal[3],null])
 if(split)lg.push(['缺口低 → 高','linear-gradient(90deg,#9fddcf,#384f87)',null])
 if(n===2&&viewAll){lg.length=0;['便利店','生鲜市集','餐饮','咖啡','商超'].forEach((v,i)=>lg.push([v,pal[i],null]))}else if(n===2)lg.push(['候选',pal[1],null])
 legend(lg)
 note(D.label+' · '+D.centers.length+' 家营业店　/　'+fmt(D.d.length)+' 个需求点','模拟设置　点到最近营业店的球面距离不超过所选半径即覆盖。高需求示例取 ≥75 单/日。按点汇总订单与人数，面积为合并缓冲面与研究区的交集。')
}
function clicked(o){if(o?.id&&D.zones?.some(v=>v.id===o.id))bucket.zone=bucket.zone===o.id?'':o.id}
function greedy(){
 const count=1+tabs('count',['第 1 轮','第 2 轮','第 3 轮','第 4 轮','第 5 轮'],2),steps=D.greedy.slice(0,count)
 base();heat(D.d,d=>d[2]);stores(D.options,C.muted)
 steps.forEach(({id},i)=>{const s=find(D.options,id);ring(s,1000,pal[0]);target(s);label(s,(i+1)+' · '+id)})
 const gain=sum(steps,d=>d.gain)
 stats('累计覆盖 · 单/日',fmt(gain),[['已选点位',count],['本轮增量',fmt(steps.at(-1).gain)],['覆盖需求',pct(gain/D.totals.orders)],['未覆盖',fmt(D.totals.orders-gain)]],'切换轮次，查看本轮新增的独立需求。每轮按尚未覆盖的单量选点。')
 bars('各轮新增单量',D.greedy.map((d,i)=>[d.id,d.gain,i<count?pal[0]:C.road]),i=>bucket.count=i)
 details('选择顺序',steps.map((d,i)=>['第 '+(i+1)+' 轮',find(D.options,d.id).name]))
 legend([['入选',pal[1],null],['备选',C.muted,null]]);note('1,000 米 · 按订单加权','Chora sites，从零开始，在 14 个候选点中逐次取未覆盖日单量最大的点。未考虑租金和现有门店，贪心不保证最优。')
}
function radiusQuery(radius){
 const k=select('store',D.centers.map(d=>d.name),'营业门店'),s=D.centers[k]
 if(bucket.prev!==k){zoomTo(s,3.8);bucket.prev=k}
 const r=Math.PI/180,dist=d=>12742017.6*Math.asin(Math.sqrt(Math.sin((s.latitude-d[1])*r/2)**2+Math.cos(s.latitude*r)*Math.cos(d[1]*r)*Math.sin((s.longitude-d[0])*r/2)**2))
 base();ring(s,radius,pal[0]);const matched=D.d.filter(v=>dist(v)<=radius)
 for(const v of D.d){if(dist(v)>radius)dot(v,C.road,1.1);else dot(v,pal[1],2+v[2]/55,'white',.5,v,fmt(dist(v))+' 米 · '+v[2]+' 单/日')}
 target(s,pal[0]);label(s,s.name)
 if(Array.isArray(focus))target(focus)
 stats('范围内需求点',fmt(matched.length),[['模拟人口',fmt(sum(matched,v=>v[3]))],['日需求',fmt(sum(matched,v=>v[2]))]],'切换门店及服务半径，查看范围内的需求点与距离。')
 const top=sort(matched,v=>v[2]).slice(0,7)
 bars('高需求点 · 单/日',top.map(d=>[D.zones[d[4]].name+' · '+fmt(dist(d))+' m',d[2]]),i=>focus=top[i])
 details('中心门店',[['编号',s.id],['业态',s.category],['日到访',s.visits]])
 legend([['门店',pal[0],null],['范围内',pal[1],null],['范围外',C.road,null]])
 note('球面距离 · '+radius+' 米','仅以当前一家门店为中心，边界计入查询。')
}
