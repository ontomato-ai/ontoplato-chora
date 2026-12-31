function extent(){
 if(D.track)return D.roads.flatMap(([a,b])=>[a,b]).concat(D.fleet)
 return D.hub||D.power||D.links.flatMap(v=>v.geometry.coordinates)
}
function scene(){
 if(n===14)return cargo()
 if(n===55)return projection()
 base(false)
 if(n===37)return fleet()
 const fields=['morning_s','day_s','evening_s','night_s'],k=n===34?0:tabs('period',['早高峰','平峰','晚高峰','夜间'],D.settings.period),field=fields[k]
 const kinds=['全路网','快速路','主干路','支路'],kind=n===31?select('kind',kinds):0
 const roads=D.links.filter(d=>!kind||d.kind===kinds[kind])
 const speed=d=>3.6*d.meters/d[field]
 const nodes={},bins=[0,0,0,0],cc=['#fc827a','#f9ba76','#62ccb7','#6aaeee']
 for(const d of roads){
 const [a,b]=d.geometry.coordinates;nodes[d.start_node]=a;nodes[d.end_node]=b
 const i=[15,25,40,Infinity].findIndex(v=>speed(d)<v);bins[i]++
 const path=line([a,b],n===31?cc[i]:C.road,d.kind==='快速路'?2.3:1.2,n===31?.84:.75)
 if(n===31)objects.push({path,edge:true,data:d,tip:d.id+' · '+d.kind+'<br>'+d[field]+' 秒 / '+fmt(speed(d))+' km/h'})
 }
 if(n===31){
 const chosen=focus?.meters?focus:sort(roads,d=>d[field])[0]
 line(chosen.geometry.coordinates,C.paper,5);target(chosen.geometry.coordinates[0])
 stats('所选路段',fmt(roads.length),[['全长',km(sum(roads,d=>d.meters))],['综合速度',fmt(3.6*sum(roads,d=>d.meters)/sum(roads,d=>d[field]))+' km/h'],['节点数',fmt(Object.keys(nodes).length)],['低于 15 km/h',bins[0]]],'切换时段与道路等级，比较同一路段的模拟行驶速度。')
 const labels=['<15','15 – 25','25 – 40','≥ 40'];bars('速度分布 · km/h',bins.map((v,j)=>[labels[j],v,cc[j]]),null)
 details(chosen.id+' · '+chosen.kind,[['端点',chosen.start_node+' → '+chosen.end_node],['路段长度',fmt(chosen.meters)+' m'],...fields.map((s,i)=>[['早高峰','平峰','晚高峰','夜间'][i],chosen[s]+' 秒'])])
 legend(labels.map((l,i)=>[l,cc[i],null]));note('双向模拟路段 · 速度分级','综合速度为所选路段总里程除以总耗时。区间下界计入，上界不计。')
 return
 }
 if(n===34){
 const j=tabs('mins',['5 分钟','10 分钟','15 分钟'],D.settings.minuteIndex)
 const q=D.iso[j]
 for(let i=j;i>=0;i--)for(const e of D.iso[i].segments)line(e.geometry.coordinates,[pal[0],pal[2],pal[4]][i],3.4,.95)
 for(const v of q.nodes)dot(nodes[v.id],C.paper,2,null,0,v,v.id+' · '+fmt(v.seconds)+' 秒')
 const start=q.nodes[0];target(nodes[start.id]);label(nodes[start.id],'起点 '+start.id)
 if(focus)target(nodes[focus.id],pal[3])
 const edges=unique(q.segments.map(s=>s.id))
 stats('可达节点 · 含起点',q.nodes.length,[['可达路段编号',edges.length],['时间阈值',q.seconds+' 秒'],['方向段数',q.segments.length],['部分可达段',q.segments.filter(e=>e.fraction<1).length]],'切换时间阈值，颜色由内向外表示 5、10、15 分钟的可达范围。')
 bars('到达节点数',D.iso.map((d,i)=>[d.seconds/60+' 分钟',d.nodes.length,[pal[0],pal[2],pal[4]][i]]),i=>{bucket.mins=i;focus=null})
 details('边缘节点 · 最短到达时间',sort(q.nodes,d=>d.seconds).slice(0,6).map(v=>[v.id,fmt(v.seconds)+' 秒']))
 legend(D.iso.slice(0,j+1).map((d,i)=>[d.seconds/60+' 分钟',[pal[0],pal[2],pal[4]][i],null]))
 note('早高峰 · 等时路网','Chora isochrone 在剩余时间内插值，部分可达的有向路段也会显示。')
 return
 }
 const {best,short,tour}=D.routes[k],withTour=n===33||n===50&&tabs('route',['两线比较','巡回任务'])===1
 const chosen=withTour?tour:bucket.short?short:best
 const show=(route,color,i)=>{
 const coords=route.geometry.coordinates;line(coords,C.base,7);line(coords,color,3.7,1,i?[6,4]:[])
 }
 if(withTour)show(tour,pal[1])
 else if(bucket.short){show(best,pal[0]);show(short,pal[1],1)}else{show(short,pal[1],1);show(best,pal[0])}
 chosen.stops.slice(0,withTour?-1:undefined).forEach((key,i)=>{const v=nodes[key];target(v,i?pal[2]:pal[1]);label(v,(i===0?'起点':withTour?'第 '+i+' 站':'终点')+' · '+key,C.text,-18)})
 const selected=chosen.edges.includes(bucket.road)?find(D.links,bucket.road):null
 if(selected)line(selected.geometry.coordinates,pal[3],7)
 stats(withTour?'巡回总耗时':bucket.short?'最短距离方案':'时间最短方案',fmt(chosen.seconds/60)+' 分钟',[['里程',km(chosen.meters)],['用时',fmt(chosen.seconds)+' 秒'],['途经路段',chosen.edges.length],withTour?['停靠点',tour.stops.length-2]:['节省时间',fmt((short.seconds-best.seconds)/60)+' 分钟']],withTour?'沿站点序号查看最短耗时访问顺序。下方按通行耗时列出慢路段。':'点击方案切换主线，观察较短里程和较少耗时的差异。')
 if(withTour)bars('各时段巡回 · 分钟',D.routes.map((d,i)=>[['早高峰','平峰','晚高峰','夜间'][i],d.tour.seconds/60,i===k?pal[1]:pal[0]]),i=>{bucket.period=i;bucket.road=null})
 else bars('方案耗时 · 分钟',[['用时最短',best.seconds/60,pal[0]],['距离最短',short.seconds/60,pal[1]]],i=>{bucket.short=i;bucket.road=null})
 details('慢路段 · 点选定位',withTour?[['顺序',tour.stops.join(' → ')]]:[])
 for(const d of sort(chosen.edges.map(id=>find(D.links,id)),d=>d[field]).slice(0,6))add('detail','button',d.id+'　'+d.kind+'　'+d[field]+' 秒',()=>{bucket.road=d.id;render()},'pick')
 legend(withTour?[['巡回线',pal[1],null],['途经点',pal[2],null]]:[['用时最短',pal[0],null],['距离最短',pal[1],null],['选中路段',pal[3],null]])
 note(fmt(D.links.length)+' 段模拟路网 · 不用于导航',withTour?'Chora tour · 计算站点间的最短耗时，再以 Held-Karp 求解访问顺序并返回起点。':'Chora route · Dijkstra 分别按模拟秒数与长度求解。时间节省相对距离最短路线计算。')
}
function fleet(){
 const k=tabs('scope',['全部车队','异常车辆','冷链配送'])
 const time=transport(D.step-1,Math.min(162,D.step-1),t=>new Date(D.start+28800000+t*10000).toISOString().slice(11,19))
 const cc=[pal[0],pal[1],pal[3]],states=['行驶','卸货','异常停留']
 const list=D.fleet.map((v,i)=>({...v,now:D.track[i*D.step+time],offset:i*D.step})).filter(v=>!k||(k===1?v.delay_s>0:v.kind==='冷链'))
 const sel=find(list,bucket.car)||list.find(d=>d.delay_s)||list[0]
 for(const v of list){
 const state=v.now[2],color=cc[state]
 const trail=D.track.slice(v.offset+Math.max(time-22,0),v.offset+time+1)
 if(!hidden.has('尾迹'))line(trail,color,v.id===sel.id?3:1.35,.76)
 dot(v.now,color,state===2?4.5:3,C.paper,.55,v,v.id+' · '+v.kind+'<br>'+states[state])}
 line(D.track.slice(sel.offset,sel.offset+time+1),C.paper,1.8,.87)
 target(sel.now,cc[sel.now[2]]);label(sel.now,sel.id+' · '+states[sel.now[2]])
 const counts=states.map((_,i)=>list.filter(d=>d.now[2]===i).length)
 stats('当前显示 · 辆',list.length,[['行驶',counts[0]],['卸货',counts[1]],['异常停留',counts[2]],['采样间隔','10 秒']],'拖动时间轴或播放。07:24 前后可观察模拟异常停留，点击车辆查看已行驶轨迹。')
 bars('当前车队构成',states.map((s,i)=>[s,counts[i],cc[i]]),null)
 details(sel.id+' · '+sel.hub,[['车型',sel.kind],['此刻状态',states[sel.now[2]]],['全程异常停留',sel.delay_s+' 秒'],['全程卸货',sel.unload_s+' 秒']])
 legend([...states.map((s,i)=>[s,cc[i],null]),['尾迹',C.paper]])
 note(new Date(D.start+28800000).toISOString().slice(0,10)+' · 北京时间','完整模拟采样 '+D.fleet.length+' 辆 × '+D.step+' 帧，按编号分轨，白线是选中车辆的历史轨迹。预设事件与实时运营无关。')
}
function clicked(o){if(n===37)bucket.car=o?.id;if(n===14&&o)bucket.hub=o.id}
function flowMotion(paths){
 $('motion')?.remove()
 if(!paths.length)return
 const svg=document.createElementNS(document.querySelector('header svg').namespaceURI,'svg')
 svg.id='motion'
 svg.setAttribute('aria-hidden','true')
 svg.style.cssText='position:absolute;inset:0;width:100%;height:100%;pointer-events:none'
 for(const [i,path] of paths.entries()){
  const dot=document.createElementNS(svg.namespaceURI,'circle')
  const move=document.createElementNS(svg.namespaceURI,'animateMotion')
  dot.setAttribute('r','2.2');dot.setAttribute('fill','#ecfffa')
  move.setAttribute('path',path);move.setAttribute('dur','3.6s')
  move.setAttribute('begin',(-3.6*((i*17)%paths.length)/paths.length)+'s')
  move.setAttribute('repeatCount','indefinite');dot.append(move);svg.append(dot)
 }
 cv.after(svg)
}
function cargo(){
 if(bucket.amount===undefined)bucket.amount=1
 const kind=['全部方式','公路','铁路','多式联运'],k=tabs('kind',kind),limit=[80,240,D.flow.length][select('amount',['前 80 条','前 240 条','全部关系'])]
 const J=Object.fromEntries(D.hub.map(h=>[h.id,h]))
 const a=sort(D.flow.filter(v=>!k||v.mode===kind[k]),v=>v.tons).slice(0,limit)
 const b=bucket.hub?a.filter(v=>v.origin===bucket.hub||v.dest===bucket.hub):a
 if(bucket.hub)add('bar','button','清除节点',()=>{delete bucket.hub;render()})
 const paths=[]
 add('bar','button',bucket.playing?'暂停流向':'播放流向',()=>{bucket.playing=!bucket.playing;render()},bucket.playing?'on':'')
 for(const v of b){
 const [x,y]=p(J[v.origin]),[u,z]=p(J[v.dest]),path=new Path2D()
 const cx=(x+u)/2-(z-y)*.14,cy=(y+z)/2+(u-x)*.14
 path.moveTo(x,y);path.quadraticCurveTo(cx,cy,u,z)
 if(bucket.playing&&paths.length<80)paths.push(['M',x,y,'Q',cx,cy,u,z].join(' '))
 stroke(path,pal[kind.indexOf(v.mode)-1],.55+v.tons/290,b.length>500?.08:.58)}
 flowMotion(paths)
 const paired=new Set(b.flatMap(v=>[v.origin,v.dest]))
 for(const v of D.hub)dot(v,paired.has(v.id)?pal[2]:C.road,paired.has(v.id)?2.5+v.throughput/55000:1.7,C.paper,.5,v,v.name+'<br>全量到发 '+fmt(v.throughput)+' 吨')
 const rank=sort(D.hub.filter(v=>paired.has(v.id)),v=>v.throughput).slice(0,7)
 if(bucket.hub){const h=J[bucket.hub];target(h);label(h,h.name)}
 else for(const h of rank.slice(0,4))label(h,h.name)
 stats('可见货量 · 吨',fmt(sum(b,d=>d.tons)),[['运输关系',fmt(b.length)],['关联节点',paired.size],['全部节点',D.hub.length],['全量关系',fmt(D.flow.length)]],'选中一个节点查看相关运输。切换货量排名范围，观察关系密度变化。')
 bars('可见节点全量到发 · 吨',rank.map(v=>[v.name,v.throughput,pal[2]]),i=>bucket.hub=rank[i].id)
 const split=kind.slice(1).map(s=>[s,fmt(sum(b.filter(v=>v.mode===s),v=>v.tons))+' 吨'])
 details('所选范围 · 按运输方式汇总',split,'<h2>运输明细 · 吨</h2>'+b.slice(0,6).map(v=>'<div class="row"><span>'+v.origin+' → '+v.dest+'</span><b>'+v.mode+' '+fmt(v.tons)+'</b></div>').join(''))
 legend(kind.slice(1).map((s,i)=>[s,pal[i],null]));note('模拟供应网 · 高货量优先','先选运输方式，再按吨数排名。流向动画演示可见货量前 80 条，速度不代表实际时长。节点到发量含全部关系，所选范围货量按关系计算一次。')
}
function projection(){
 const id=focus?.id||D.power[0].id,s=find(D.power,id),v=find(D.project,id)
 for(const link of D.line){const on=link.origin===id||link.dest===id;line(link.geometry.coordinates,on?pal[1]:C.road,on?1.9:.6,on?.97:.65)}
 for(const a of D.power)dot(a,a.kind==='汇集站'?pal[1]:pal[0],a.kind==='汇集站'?5:2,null,0,a,a.id+' · '+a.kind)
 target(s);label(s,id)
 stats('坐标转换 · 个',fmt(D.project.length),[['来源','WGS84'],['输出','EPSG:3857']],'点选能源设施，对照经纬度和投影米制坐标。导出包含完整转换对照表。')
 details(id+' · '+s.kind,[['经度',s.longitude],['纬度',s.latitude],['X / m',v.coordinates[0].toFixed(2)],['Y / m',v.coordinates[1].toFixed(2)]])
 const J=Object.fromEntries(D.power.map(p=>[p.id,p]))
 add('plot','button','导出转换表 CSV',()=>{const csv=['id,longitude,latitude,x_3857,y_3857',...D.project.map(d=>[d.id,...xy(J[d.id]),...d.coordinates].join(','))].join('\n');const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));a.download='atlas-projection.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)})
 legend([['设施',pal[0],null],['汇集站及选中连接',pal[1],null]])
 note('2,000 处设施 · 3,000 条连接','Chora transform。地图仍以地理坐标定位，导出值为投影坐标，不能直接当作实地距离。')
}
