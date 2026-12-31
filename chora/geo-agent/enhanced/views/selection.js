const extent=()=>D.nodes||D.power||D.outline.coordinates[0]
function selectionTools(poly=false){
 const type=poly?'poly':'rect'
 if(bucket.first===undefined){bucket.first=1;mode=type}
 add('tools','button',mode?'拖动圈选中':poly?'手绘圈选':'矩形圈选',()=>{mode=mode?'':type;render()},mode?'on':'')
 add('tools','button','清除选区',()=>{shape=[];draft=[];focus=null;render()})
}
function scene(){
 if(n===42)return editPower()
 if(!D.nodes)return commercial()
 if(n===28)return hotspot()
 const {assets}=D
 const all=D.nodes,kind=['全部'+assets.group,...unique(all.map(d=>d.building))],states=['全部状态',...assets.states]
 const cat=tabs('cat',states,n===41?states.indexOf(assets.attention):0),block=select('block',kind),poly=n===45
 if(is(4,45,53))selectionTools(poly)
 const f=all.filter(v=>(!cat||states[cat]===v.status)&&(!block||kind[block]===v.building)),nodes=shape.length?f.filter(d=>inside(d,shape)):f
 const keys=new Set(nodes.map(d=>d.id))
 const cc=Object.fromEntries(assets.states.map((s,i)=>[s,s===assets.attention?pal[3]:[pal[0],pal[2],pal[1],'#838bad'][i]]))
 for(const [id,rows] of group(all,v=>v.building)){
  const q=[sum(rows,d=>d.longitude)/rows.length,sum(rows,d=>d.latitude)/rows.length]
  const box=[[-.0038,-.003],[-.0038,.003],[.0038,.003],[.0038,-.003]].map(u=>[q[0]+u[0],q[1]+u[1]])
  const path=trace(box,undefined,true);fill(path,C.land);stroke(path,C.road,1.2)
  for(let j=-2;j<=2;j++)line([[q[0]-.0038,q[1]+.001*j],[q[0]+.0038,q[1]+.001*j]],C.street)
  label(q,id,C.muted,-.0028*zoom*scale,10)
 }
 for(const d of all){const ok=keys.has(d.id);dot(d,ok?cc[d.status]:C.road,ok?Math.min(5,1.8*Math.sqrt(zoom)):1.4,null,0,ok?d:null,d.id+' · '+d.kind+'<br>'+d.status+' / 负载 '+d.load_pct+'%',ok?.89:.24)}
 const alerts=nodes.filter(v=>v.status===assets.attention),avg=nodes.length?fmt(sum(nodes,v=>v.load_pct)/nodes.length)+'%':'—'
 stats(n===53?'选中占当前筛选':(shape.length?'选区':'当前')+assets.label+' · 台',n===53?(f.length?pct(nodes.length/f.length):'—'):fmt(nodes.length),[[n===53?'选中台数':assets.attention+assets.label,n===53?nodes.length:alerts.length],['筛选前总量',fmt(all.length)],['平均负载',avg],['当前范围',fmt(f.length)]],is(4,45,53)?'拖动地图画出'+(poly?'自由轮廓':'矩形选区')+'，统计、排行与明细随选区更新。再次点圈选可重画。':n===40?'点击'+assets.label+'查看对应'+assets.history+'记录。按编号关联，时间为北京时间。':'切换上方状态，查看各'+assets.group+'与不同类型的分布。')
 const catRows=group(nodes,d=>d.kind).map(([k,a])=>[k,a.length,C.acc])
 if(n===53)bars('圈选前后 · 台',group(f,d=>d.kind).map(([k,a])=>[k,a.filter(d=>keys.has(d.id)).length,C.acc,a.filter(d=>keys.has(d.id)).length+' / '+a.length]),null)
 else bars(assets.label+'构成 · 台',sort(catRows,a=>a[1]),null)
 const d=keys.has(focus?.id)?focus:alerts[0]||nodes[0]
 if(d){
 target(d);const logs=(D.log||[]).filter(v=>v.asset_id===d.id)
 details(d.id+' · '+d.kind,[['位置',d.building],['状态',d.status],['负载',d.load_pct+'%'],...logs.map(v=>[new Date(Date.parse(v.observed_at)+28800000).toISOString().slice(5,16).replace('T',' '),v.result+' · '+v.minutes+' 分钟'])])
 if(!logs.length)for(const v of sort(nodes,v=>v.load_pct).slice(0,4))add('detail','button',v.id+'　'+v.kind+'　'+v.load_pct+'%',()=>{focus=v;render()},'pick')
 }else details('当前选区没有'+assets.label,[])
 legend(Object.entries(cc).map(([k,c])=>[k,c,()=>{bucket.cat=states.indexOf(k);focus=null}]))
 note((kind.length-1)+' 个'+assets.group+' · 模拟'+assets.label+'布局','来源　'+assets.label+(n===40?'、'+assets.history+'记录 · 共 '+fmt(D.log.length)+' 条':'')+'<br>框线表示分组位置。负载及状态为模拟值，空选区不计算均值。')
}
const deviceIndex=new Map((D.nodes||[]).map(d=>[d.id,d]))
function hotspot(){
 const view=tabs('method',['局部得分',D.assets.label+'负载'])
 const categories=['全部'+D.assets.label,'偏高','偏低'],k=select('high',categories)
 const list=D.hot.filter(d=>!k||(k===1?d.giStar>0:d.giStar<0))
 const a=sort(list,d=>Math.abs(d.giStar)),max=Math.max(...D.hot.map(d=>Math.abs(d.giStar)))
 const scores=['#2854ad','#477eb8','#8cc5d3','#b7bfc5','#f8c281','#f48c5e','#dd4658']
 const q=a.includes(focus)?focus:a[0]
 for(const d of list){
 const v=deviceIndex.get(d.id)
 dot(v,view?ramp(v.load_pct,100):ramp(d.giStar+max,2*max,scores),lim(2.4*zoom,2.4,6),null,0,d,d.id+' · Gi* '+d.giStar.toFixed(2)+'<br>邻域 '+d.count+' 台 / 负载 '+v.load_pct+'%')}
 target(q.geometry.coordinates);label(q.geometry.coordinates,q.id)
 stats('局部 Gi* 得分',q.giStar.toFixed(2),[['邻域'+D.assets.label,q.count],['负载和',q.sum],['邻域均值',fmt(q.sum/q.count)+'%'],['当前样本',fmt(list.length)]],'切换到原始负载，核实高值是否集中。点击点位或排行看邻域统计。')
 bars('绝对值最高的'+D.assets.label,a.slice(0,7).map(d=>[d.id,Math.abs(d.giStar),d.giStar>0?pal[3]:pal[2],d.giStar.toFixed(2)]),i=>focus=a[i])
 details('统计参数',[['邻域半径','165 米'],['指标','负载百分比'],['全体'+D.assets.label,fmt(D.hot.length)]])
 legend([['低 → 高','linear-gradient(90deg,'+(view?seq:scores).join(',')+')',null]])
 note('Chora · Gi*','结果包含自身。只比较模拟样本的局部集中程度，未做显著性检验。')
}
function commercial(){
 if(D.d)return distributions()
 const source=n===48?D.store.filter(d=>d.status==='候选'):D.store
 const categories=['全部业态',...unique(source.map(v=>v.category))],status=['全部状态',...unique(source.map(v=>v.status))]
 const k=select('cat',categories),t=select('status',status)
 let cap=50000,term=bucket.search||''
 if(n===12||n===48){
 add('bar','small','月租上限');const el=add('bar','input','');el.type='range';el.setAttribute('aria-label','租金上限');el.min=13000;el.max=50000;el.step=500;cap=el.value=bucket.cap??(n===48?50000:40000)
 el.onchange=()=>{bucket.cap=+el.value;focus=null;render()};add('bar','span',fmt(cap)+' 元')
 }
 if(n===13){
 const el=add('bar','input','');el.placeholder='输入店名或编号';el.value=term
 const act=()=>{bucket.search=el.value.trim();focus=null;centerView();render()}
 el.onkeydown=e=>{if(e.key==='Enter')act()};add('bar','button','定位',act,'on')
 }
 const a=source.filter(d=>(!k||d.category===categories[k])&&(!t||d.status===status[t])&&d.rent<=cap&&(d.name.includes(term)||d.id.includes(term)))
 const q=a.includes(focus)?focus:n===39&&a.includes(D.store[55])?D.store[55]:n===13&&!term&&a.includes(D.store[59])?D.store[59]:a[0]
 if(is(39,13)&&q&&bucket.center!==q.id){bucket.center=q.id;zoomTo(q,3)}
 base()
 if(n===48)for(const v of D.centers)dot(v,C.acc,3,C.paper,.8)
 if(n===8){
 const m=new Map(),radius=36
 for(const d of a){const [x,y]=p(d);if(x<-25||y<-25||x>w+25||y>h+25)continue
 const id=Math.floor(x/radius)+'-'+Math.floor(y/radius)
 if(!m.has(id))m.set(id,[]);m.get(id).push(d)}
 for(const b of m.values()){
 if(b.length===1){const d=b[0];dot(d,pal[0],4,C.paper,1,d,d.name);continue}
 const q=[sum(b,d=>d.longitude)/b.length,sum(b,d=>d.latitude)/b.length]
 dot(q,ramp(b.length,25),Math.min(19,7+Math.sqrt(b.length)*1.6),'#fff',1.6,{cluster:q},b.length+' 家 · 点击展开')
 label(q,b.length,b.length>13?'white':C.text,0,10,false)}
 }else{
 const color=n===48?pal[1]:null
 for(const d of a)dot(d,color||pal[categories.indexOf(d.category)-1],n===48?5:2.8,C.paper,.7,d,d.name+' · '+d.status+'<br>'+fmt(d.rent)+' 元/月')
 }
 if(q){target(q);label(q,q.name)}
 stats('当前门店',fmt(a.length),[['月租均值',a.length?fmt(sum(a,d=>d.rent)/a.length):'—'],['日到访',fmt(sum(a,d=>d.visits))],['营业中',a.filter(v=>v.status==='营业').length],['候选点',a.filter(v=>v.status==='候选').length]],({8:'缩放地图观察聚合点拆分。点击数字可快速放大，单点可查看租金与状态。',12:'拖动月租上限，松手后联动图中网点、均值及分布。',13:'输入门店名称或编号，按回车定位。清空关键词可恢复。',39:'当前聚焦备选门店。点击附近门店核对营业状态与模拟到访。',42:'对比改色前后预览。真实对话改图和确认回执请看站内会话。',48:'切换业态与租金，查看备选店。仅为预览，未保存草稿。'})[n])
 bars('业态构成 · 家',categories.slice(1).map((s,i)=>[s,a.filter(d=>d.category===s).length,pal[i]]),i=>{bucket.cat=k===i+1?0:i+1;focus=null})
 if(q)details(q.name,[['编号',q.id],['状态',q.status],['月租',fmt(q.rent)+' 元'],['日到访',fmt(q.visits)+' 人次'],['所属社区',zoneName(q.zone_id)]])
 else details('没有匹配的门店',[['可选操作','调整筛选或点复位']])
 legend(n===8?[['聚合数量 · 少 → 多','linear-gradient(90deg,'+seq.join(',')+')',null]]:n===48?[['营业门店',C.acc,null],['候选门店',pal[1],null]]:categories.slice(1).map((v,i)=>[v,pal[i],()=>{bucket.cat=k===i+1?0:i+1}]))
 note('商业网点 · '+fmt(source.length)+' 家','按模拟门店位置与业态统计。到访为模拟值，非营业门店的零值不代表经营表现。')
}
function clicked(o){if(o?.cluster){zoomTo(o.cluster,lim(zoom*2,1,30));focus=null}}
function distributions(){
 const index=tabs('band',['全部','0–19','20–39','40–59','60–79','80+']),bin=d=>Math.min(4,Math.floor(d[2]/20))
 const a=D.d.filter(v=>!index||bin(v)===index-1)
 base()
 for(const d of a)dot(d,pal[bin(d)],1.3,null,0,d,fmt(d[5])+' m · '+d[2]+' 单',.53)
 const q=Array.isArray(focus)&&a.includes(focus)?focus:a[0]
 if(q)target(q)
 stats('选中需求点',fmt(a.length),[['需求量 / 日',fmt(sum(a,d=>d[2]))],['最近店均距',a.length?fmt(sum(a,d=>d[5])/a.length)+' m':'—']],n===44?'横轴为最近门店距离，纵轴为日需求单量。点图中的散点查看地图位置。':'按单量分段，选择任一分组，地图只显示对应需求点。')
 if(n===43)bars('日需求分布 · 点',['0–19','20–39','40–59','60–79','80+'].map((k,i)=>[k,D.d.filter(d=>bin(d)===i).length,pal[i]]),i=>{bucket.band=index===i+1?0:i+1;focus=null})
 else{
 const xs=Math.max(...D.d.map(v=>v[5])),ys=Math.max(...D.d.map(v=>v[2]))
 $('plot').innerHTML='<h2>距离 / 日需求</h2><svg width="100%" viewBox="0 0 270 180">'+a.map((v,i)=>'<circle data-id="'+i+'" cx="'+(6+v[5]/xs*255)+'" cy="'+(165-v[2]/ys*160)+'" r="1.6" fill="'+pal[bin(v)]+'" opacity=".53"/>').join('')+'</svg><div class="row"><small>0 m</small><small>'+fmt(xs)+' m</small></div>'
 $('plot').querySelector('svg').onclick=e=>{const i=e.target.getAttribute('data-id');if(i!==null){focus=a[+i];zoomTo(focus,2.5);render()}}
 }
 if(q)details('选中点',[['社区',D.zones[q[4]].name],['日需求',q[2]+' 单'],['模拟人数',q[3]],['最近店距离',fmt(q[5])+' m']])
 legend(['0–19','20–39','40–59','60–79','80+'].map((s,i)=>[s,pal[i],()=>{bucket.band=i+1;focus=null}]))
 note('日需求 · 单/日','样本为模拟需求点。距离按球面量算，不作因果解释。')
}
function editPower(){
 const k=tabs('color',['初始蓝色','建议橙色'])
 const c=k?'#e57a21':'#286fab'
 if(!hidden.has('设施连接'))for(const e of D.line)line(e.geometry.coordinates,C.road,.8,.67)
 for(const v of D.power)dot(v,c,v.kind==='汇集站'?5:2.7,C.paper,.55,v,v.id+' · '+v.kind)
 const a=focus||D.power[0];target(a,c);label(a,a.id)
 stats('能源设施 · 处',fmt(D.power.length),[['当前颜色',c],['连接条数',fmt(D.line.length)]],'点击上方按钮对比改色建议前后。本页只展示配色变化。')
 bars('设施类型',group(D.power,v=>v.kind).map(([kind,a])=>[kind,a.length,c]),null)
 details(a.id,[['类型',a.kind],['状态',a.status],['功率',a.load_kw+' kW']])
 legend([['设施颜色',c,null],['设施连接',C.road]])
 note('改图前后对比','这里只对比两种颜色，不修改已保存的内容。')
}
