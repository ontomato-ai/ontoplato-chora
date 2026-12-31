const extent=()=>D.outline.coordinates[0]
const mean=a=>a.length?sum(a,d=>d)/a.length:0
function scene(){
 const k=tabs('kind',['全部站点','工业','居住','路侧','公园'])
 const list=D.sites.map((v,i)=>({...v,i})).filter(d=>!k||d.kind===['','工业','居住','路侧','公园'][k])
 const dayText=i=>new Date(D.start+28800000+86400000*i).toISOString().slice(5,10)
 const val=(h,i)=>D.values[h*D.sites.length+i],ev=(h,i)=>D.events[h*D.sites.length+i]
 const hourly=n===46,hours=hourly?24:30
 if(hourly&&bucket.date===undefined)bucket.date=21
 const day=hourly?select('date',Array.from({length:30},(_,i)=>dayText(i)),'观测日期'):0
 const t=transport(hours-1,hourly?10:21,v=>hourly?num(v)+':00':dayText(v))
 const i=hourly?24*day+t:t*24,step=hourly?1:24
 const measures=(v,a)=>step===1?val(a,v.i):sum(Array.from({length:24},(_,j)=>j),j=>val(a+j,v.i))/24
 const rows=list.map(v=>({...v,pm:measures(v,i),event:Array.from({length:step},(_,j)=>ev(i+j,v.i)).some(Boolean)}))
 if(bucket.site&&!find(rows,bucket.site))delete bucket.site
 const q=find(rows,bucket.site)||sort(rows,d=>d.pm)[0]
 base()
 const colors=['#25afaa','#9bb85b','#ffc14f','#f4834e','#e95672']
 for(const d of rows){const c=ramp(d.pm,120,colors);if(d.event)dot(d,pal[3],8,null,0,null,null,.34);dot(d,c,lim(1.9+d.pm*.036,2,7),C.paper,.65,d,d.id+' · '+d.kind+'<br>'+fmt(d.pm)+' µg/m³'+(d.event?' · 模拟扬尘':''))}
 target(q,pal[3]);label(q,q.id+' · '+fmt(q.pm),C.text,-18)
 const y=Array.from({length:hours},(_,j)=>mean((bucket.site?[q]:list).map(v=>measures(v,hourly?day*24+j:j*24))))
 const ymax=Math.max(...y)*1.12
 const period=hourly?dayText(day)+' '+num(t)+':00':dayText(t)
 stats(period+' · 站点平均',fmt(mean(rows.map(v=>v.pm)))+' µg/m³',[['站点总数',rows.length],['含事件站',rows.filter(v=>v.event).length],['当期记录',fmt(rows.length*step)],['单站最高值',fmt(Math.max(...rows.map(v=>v.pm)))]],'切换类别或拖动时间轴，查看浓度梯度与事件站。点选站点后查看该站趋势。')
 $('plot').innerHTML='<h2>'+(bucket.site?q.id:'当前类别')+' · '+(hourly?'小时':'每日')+'均值</h2><svg viewBox="0 0 280 125" width="100%" style="margin:8px 0"><path d="M4 107 H276" stroke="'+C.line+'"/>'+y.map((v,j)=>'<rect x="'+(4+j*272/hours)+'" y="'+(107-v/ymax*103)+'" width="'+(272/hours-1.6)+'" height="'+v/ymax*103+'" fill="'+(j===t?pal[1]:C.acc)+'" rx="1.8" data-id="'+j+'"><title>'+fmt(v)+' µg/m³</title></rect>').join('')+'</svg><div class="row"><small>'+(hourly?'00:00':dayText(0))+'</small><small>'+(hourly?'23:00':dayText(29))+'</small></div>'
 $('plot').querySelectorAll('rect').forEach((el,j)=>el.onclick=()=>{bucket.time=j;render()})
 if(bucket.site)add('plot','button','恢复站群趋势',()=>{delete bucket.site;render()})
 details(q.id+' · '+q.kind,[['PM2.5',fmt(q.pm)+' µg/m³'],['该时段含事件',q.event?'模拟扬尘':'否'],['全期记录','720 小时']])
 legend([['浓度低 → 高','linear-gradient(90deg,'+colors.join(',')+')',null],['事件光圈',pal[3],null]])
 note('北京时间 · '+dayText(0)+' 至 '+dayText(29)+'','完整模拟观测 '+D.sites.length+' 站 × 30 天 × 24 小时，按选中时段的 PM2.5 算术平均展示。色带按模拟数值分档，不代表空气质量等级。')
}
function clicked(o){if(o?.id)bucket.site=bucket.site===o.id?null:o.id}
