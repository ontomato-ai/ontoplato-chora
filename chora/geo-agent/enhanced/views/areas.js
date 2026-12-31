const extent=()=>D.outline.coordinates[0]
const byDemand=new Map((D.d||[]).map(d=>[d[7],d]))
function grid(){
 const pitch=n===9,fillOnly=n===58
 const cells=fillOnly?D.fill:D.bins
 const byCount=fillOnly||tabs('color',['日需求','点数量'])===1
 const threshold=fillOnly?0:[0,.25,.5,.75][select('high',['全部强度','峰值 25% 以上','峰值 50% 以上','峰值 75% 以上'])]
 const key=v=>byCount?v.count:v.orders,peak=Math.max(...cells.map(key)),kept=cells.filter(v=>key(v)>=threshold*peak)
 const top=sort(kept,key),q=kept.includes(focus)?focus:top[0]
 const center=v=>{const a=v.geometry.coordinates[0].slice(0,-1);return [sum(a,d=>d[0])/a.length,sum(a,d=>d[1])/a.length]}
 if(pitch){scale*=.80;dy+=h*.09}
 base(false)
 if(pitch){const slope=[.82,.63,1][tabs('angle',['斜视','低角度','俯视'])];const l=zoom
  g.save();g.translate(0,h*.55);g.scale(1,slope);g.translate(0,-h*.55)
  for(const v of sort(kept,d=>center(d)[1])){
   const path=trace(v.geometry.coordinates[0],undefined,true),height=(slope===1?0:Math.min(150,.27*h)*key(v)/peak*zoom),color=ramp(key(v),peak)
   if(height){
    const pts=v.geometry.coordinates[0].map(p)
    for(let i=1;i<pts.length;i++){
     const [x,y]=pts[i-1],[u,w]=pts[i],face=new Path2D();face.moveTo(x,y);face.lineTo(u,w);face.lineTo(u,w-height);face.lineTo(x,y-height);face.closePath()
     fill(face,color,.83);fill(face,'#152852',.13*(i%3))
    }
   }
   const cap=new Path2D();cap.addPath(path,new DOMMatrix().translate(0,-height));fill(cap,color,.93);stroke(cap,v===q?pal[1]:C.paper,v===q?2:.45)
   const hit=new Path2D();hit.addPath(cap,new DOMMatrix([1,0,0,slope,0,h*.55*(1-slope)]))
   objects.push({path:hit,data:v,tip:'需求 '+fmt(v.orders)+' 单/日<br>'+v.count+' 个点'})
  }g.restore()
 }else for(const v of kept)polygon(v.geometry,fillOnly?pal[2]:ramp(key(v),peak),C.paper,fillOnly?.38:.84,.6,v,fillOnly?v.id:'日需求 '+fmt(v.orders)+' 单<br>'+v.count+' 个点')
 if(!pitch){polygon(q.geometry,null,pal[1],1,2.5);if(fillOnly)polygon(D.outline,null,C.text,1,1.6)}
 if(!fillOnly&&!pitch){
  for(const id of q.ids){const a=byDemand.get(id);dot(a,pal[1],lim(zoom*1.1,1.1,4),C.paper,.4)}
  if(!hidden.has('营业店'))for(const s of D.centers)dot(s,C.text,2.4,C.paper,.9)
 }
 const unit=byCount?'点':'单'
 stats(fillOnly?'填充格数':'可见网格',fmt(kept.length),fillOnly?[['分辨率','H3 · '+D.settings.resolution],['原始边界','1 个']]:[['需求点',fmt(sum(kept,d=>d.count))],['单量 / 日',fmt(sum(kept,d=>d.orders))],['单格峰值',fmt(peak)+unit],['选中格',fmt(key(q))+unit]],fillOnly?'格心落在边界内即纳入。挑一个边缘网格，查看跨界情况。':'切换着色口径，选择强度门槛。点任意格查看其成员，点击排行放大。')
 bars(fillOnly?'选择网格':'高值网格 · '+unit,top.slice(0,5).map((v,i)=>[v.id,fillOnly?i+1:key(v),v===q?pal[1]:C.acc,fillOnly?'定位':undefined,v===q]),i=>{focus=top[i];zoomTo(center(focus),2.2)},'',C.acc,!fillOnly)
 details('当前网格',[['编号',q.id],['中心附近',center(q).map(v=>v.toFixed(4)).join(', ')],...fillOnly?[]:[['需求点',q.count],['日需求',fmt(q.orders)],...q.ids.slice(0,6).map(id=>[id,byDemand.get(id)[2]+' 单'])]])
 legend(fillOnly?[['填充',pal[2],null],['实际轮廓',C.text,null]]:[['低 → 高','linear-gradient(90deg,'+seq.join(',')+')',null],['当前格',pal[1],null],...pitch?[]:[['营业店',C.text]]])
 if(pitch)dy-=h*.09
 note(n===7?'Quadbin · '+D.settings.resolution+' 级':'H3 · 分辨率 '+D.settings.resolution,fillOnly?'Chora hierarchy · fill。边界格包含部分区外面积，不能直接作为精确面积。':'按索引聚合 '+fmt(D.d.length)+' 个需求点。'+(pitch?'柱高与色阶同步，切换俯视可核对格心。':'点格后以橙色显示该格需求位置。'))
}
function boundary(){
 const simple=n===57,k=tabs('edge',simple?D.simple.map(q=>q.tolerance+' 米'):D.hull.map(q=>km(q.maxEdge)))
 const q=simple?D.simple[k]:D.hull[k]
 base(false)
 if(!hidden.has('结果轮廓'))polygon(q.geometry,pal[0],pal[0],.16,2.3)
 if(simple&&!hidden.has('原始顶点'))for(const a of D.outline.coordinates[0])dot(a,C.muted,1.7)
 if(!simple)for(const d of D.centers)dot(d,pal[1],4,C.paper,1,d,d.name)
 const ring=q.geometry.coordinates[0];for(const v of ring.slice(0,-1))dot(v,C.acc,3,C.paper,.8)
 const outside=simple?[]:D.centers.filter(v=>!inside(v,ring)&&!ring.some(p=>p[0]===v.longitude&&p[1]===v.latitude))
 stats(simple?'简化后顶点 · 含闭合点':'凹包顶点 · 不计闭合点',simple?q.after:ring.length-1,simple?[['原始顶点',q.before],['减少比例',pct(1-q.after/q.before)]]:[['营业网点',D.centers.length],['包外点',outside.length]],simple?'改变投影容差，比较折点删减及边缘偏移。':'调整三角网最大边长，比较外缘凹陷和孤立网点。')
 const all=simple?D.simple:D.hull;bars('参数对比 · 顶点数',all.map((d,i)=>[(simple?d.tolerance:d.maxEdge)+' m',simple?d.after:d.geometry.coordinates[0].length-1,i===k?pal[1]:C.acc]),i=>bucket.edge=i)
 details('顶点抽查',ring.slice(0,6).map((d,i)=>['顶点 '+(i+1),d.map(v=>v.toFixed(5)).join(' / ')]))
 legend([[simple?'原始顶点':'营业网点',simple?C.muted:pal[1],simple?undefined:null],['结果轮廓',C.acc]])
 note('WGS84 · 模拟轮廓',simple?'以 EPSG:3857 坐标米为容差简化，再转回经纬度。边界仅作几何对照。':'使用 Chora concave 对营业网点构面，未纳入的点另计。凹包不等于服务范围。')
}
function scene(){
 if(is(6,7,9,58))return grid()
 if(is(56,57))return boundary()
 const A=D.areas,lookup=Object.fromEntries(A.map(d=>[d.id,d.areaM2]))
 if(n===51)return publicBoard()
 const metric=tabs('metric',['设施数量','模拟人数','日需求','面积'],n===23?3:0)
 const val=d=>[d.services,d.people,d.orders,lookup[d.id]/1e6][metric],unit=['个','人','单','km²'][metric]
 const all=sort(D.zones,val),max=val(all[0])
 const joined=n===25&&tabs('join',['原分区','合并面'],1)===1
 const q=find(D.zones,bucket.zone)||find(D.zones,D.focus)
 const regions=n===25?D.zones.filter(v=>D.join.includes(v.id)):[q]
 const fac=(D.facility||[]).filter(v=>regions.some(z=>z.id===v.zone_id))
 const highlight=is(26,27)||is(10,38,49,51,1)
 base(false)
 for(const z of D.zones){
 const emph=regions.includes(z),c=ramp(val(z),max)
 polygon(z.geometry,c,C.paper,is(23,25,27)&&!emph?.19:.77,.9,z,z.name+'<br>'+fmt(val(z))+' '+unit)
 }
 if(n===25&&joined)polygon(D.joined.geometry,pal[1],pal[1],.82,2.2)
 else for(const z of regions)polygon(z.geometry,null,pal[1],1,2.3)
 if(is(1,10,38,49,51)){const shown=[];for(const z of all){const [x,y]=p(z);if(x>40&&x<w-40&&y>30&&y<h-47&&!shown.some(([a,b])=>Math.abs(a-x)<80&&Math.abs(b-y)<36)){shown.push([x,y]);label(z,z.name,C.text,0,10)}}}
 if(n===29)return density()
 if(highlight&&!hidden.has('区内设施'))for(const d of fac)dot(d,pal[1],3.8,C.paper,1,d,d.id+' · '+d.category+'<br>'+d.status+' · 容量 '+d.capacity+' 人')
 if(n===1&&tabs('monitor',['按区查看','监测站'])===1)for(const d of D.monitor)dot(d,pal[3],2,C.paper,.5,d,d.id+' · '+d.kind)
 if(!is(10,38,49,51,1))label(q,q.name,C.text,-14)
 const area=n===25?D.joined.areaM2:lookup[q.id]
 stats(n===25?'四区合计面积':n===23?'当前社区面积':n===27||n===26?'区内设施数':'全域 · '+['设施合计','模拟人数','日需求','研究面积'][metric],is(23,25)?sq(area):is(26,27)?fac.length:fmt(sum(all,val))+' '+unit,[['当前区域',n===25?'四个相邻社区':q.name],['设施数量',sum(regions,v=>v.services)],['人口',fmt(sum(regions,v=>v.people))],['日需求',fmt(sum(regions,v=>v.orders))]],n===25?'切换原分区和合并面，检查内部的公共边界。':'点击分区或排行，核对区域指标和对应位置。')
 const top=n===25?regions:all.slice(0,7)
 bars(n===25?'组成社区':'分区排行 · '+unit,top.map(v=>[v.name,val(v),q===v?pal[1]:C.acc,null,q===v]),i=>{if(n===25)bucket.join=0;bucket.zone=top[i].id;focus=null})
 details((n===25?'四区合并':q.name)+' · 明细',[['面积',sq(area)],['口径',n===25?'合并去重':'WGS84 球面'],...fac.slice(0,5).map(v=>[v.id,v.category+' · '+v.status])])
 if(focus?.category){target(focus);details(focus.id+' · '+focus.category,[['状态',focus.status],['容量',focus.capacity+' 人'],['社区',q.name]])}
 legend([['低 → 高','linear-gradient(90deg,'+seq.join(',')+')',null],['选择区域',pal[1],null],...highlight?[['区内设施',pal[1]]]:[]])
 note('100 个模拟社区 · 分区查询',is(49,51)?'这里为离线联动演示。平台应用与仪表盘状态以会话内发布回执为准。':'社区边界由模拟种子点生成。设施用点面归属统计，并与社区外键核对。')
}
function clicked(q){if(q?.id?.startsWith('Z')&&n!==25)bucket.zone=q.id}
function density(){
 const clusters=group(D.db,d=>d.cluster).filter(([k])=>k!=='null').sort((a,b)=>b[1].length-a[1].length)
 const role=tabs('role',['全部点','核心点','边界点','噪声点'])
 const filtered=D.db.filter(d=>!role||d.role===['','core','border','noise'][role])
 for(const d of filtered){const isOn=!bucket.c||bucket.c===d.cluster
 dot(d.geometry.coordinates,d.cluster?pal[d.cluster%pal.length]:C.muted,d.role==='core'?5:d.role==='border'?3.8:1.8,C.paper,.65,d,d.id+' · '+({core:'核心',border:'边界',noise:'噪声'})[d.role],isOn?1:.12)}
 stats('识别点簇',clusters.length,[['核心点',D.db.filter(d=>d.role==='core').length],['边界点',D.db.filter(d=>d.role==='border').length],['噪声',D.db.filter(d=>!d.cluster).length],['当前显示',filtered.length]],'切换角色，选择一个点簇突出其成员。再次点选恢复。')
 bars('点簇排行',clusters.slice(0,7).map(([k,a])=>['簇 '+k,a.length,pal[k%pal.length]]),i=>{const k=+clusters[i][0];bucket.c=bucket.c===k?null:k})
 details('DBSCAN 参数',[['搜索半径','380 米'],['最小点数','7 · 包括自身'],['样本数',D.db.length]])
 legend([['核心 / 边界 · 按簇着色',pal[0],null],['噪声',C.muted,null]])
 note('设施密度 · 共 '+D.db.length+' 点','灰点未归入高密度簇，不代表数据错误。底色由当前社区指标决定。')
}
function publicBoard(){
 const groups=group(D.facility,v=>v.category),names=groups.map(a=>a[0]),mode=tabs('by',['设施数量','模拟容量'])
 const k=select('cat',['全部类别',...names]),current=k?groups[k-1][1]:D.facility
 const cap=a=>sum(a,v=>v.capacity)
 base(false)
 for(const v of current)dot(v,pal[names.indexOf(v.category)],3.1,C.paper,.5,v,v.id+' · '+v.category+'<br>'+v.capacity+' 人')
 const q=current.includes(focus)?focus:current[0];target(q);label(q,q.id)
 stats(mode?'容量合计 · 人':'设施数量 · 个',fmt(mode?cap(current):current.length),[['开放设施',current.filter(v=>v.status==='开放').length],['维护设施',current.filter(v=>v.status==='维护').length],['当前容量',fmt(cap(current))],['覆盖社区',unique(current.map(v=>v.zone_id)).length]],'点类别查看对应设施，选择全部类别恢复。统计包含处于维护状态的设施。')
 bars(mode?'分类容量 · 人':'分类数量 · 个',groups.map(([cat,a],i)=>[cat,mode?cap(a):a.length,pal[i],undefined,k===i+1]),i=>bucket.cat=k===i+1?0:i+1)
 details(q.id,[['类别',q.category],['容量',q.capacity+' 人'],['所属社区',zoneName(q.zone_id)],['状态',q.status]])
 legend(names.map((v,i)=>[v,pal[i],()=>{bucket.cat=k===i+1?0:i+1}]))
 note('1,000 个公共设施 · 五个类别','模拟点位与平台正式统计使用同一批 设施数据。容量为登记容量，不代表实际可用人数。')
}
