const $=id=>document.getElementById(id),n=D.n,is=(...a)=>a.includes(n),cv=$('map'),g=cv.getContext('2d'),root=document.body
const dark=is(14,31,32,33,34,37,50,55,28,36),left=is(1,6,7,9,10,12,14,15,23,25,26,27,29,34,38,41,45,49,51,53,57,58)
root.className=[dark?'night':D.scene==='公共服务'?'civic':D.scene==='园区运维'||is(56,57,58)?'lab':'',left?'left':''].join(' ')
const css=k=>getComputedStyle(root).getPropertyValue('--'+k),C=Object.fromEntries(['acc','paper','line','muted','text','soft','base','street','road','land','orange','bg','aura'].map(k=>[k,css(k)]))
const pal=dark?['#4dd7c5','#ffb466','#78beff','#f87b83','#c49dfa','#b7da6f']:['#08796c','#de652d','#3869bf','#d44963','#8655b6','#83974b']
const seq=dark?['#224263','#21678b','#098790','#2bbda3','#7edfb7','#f6d572','#ff8a5c']:['#d5efec','#9fddcf','#71c1bc','#3f9eab','#3275a2','#384f87','#452e68']
const xy=d=>Array.isArray(d)?d:[d.longitude,d.latitude],fmt=v=>Number(v).toLocaleString('zh-CN',{maximumFractionDigits:1}),pct=x=>(100*x).toFixed(1)+'%',sum=(a,f)=>a.reduce((s,x,i)=>s+f(x,i),0),unique=a=>Array.from(new Set(a)),num=x=>String(x).padStart(2,'0'),km=x=>(x/1000).toFixed(2)+' km',sq=x=>(x/1e6).toFixed(2)+' km²',group=(arr,key)=>Object.entries(Object.groupBy(arr,key)),sort=(a,f)=>[...a].sort((x,y)=>f(y)-f(x)),lim=(x,l=0,h=1)=>Math.max(l,Math.min(h,x)),ramp=(v,hi,a=seq)=>a[lim(Math.floor(v*a.length/(hi||1)),0,a.length-1)]
const find=(a,id)=>a.find(d=>d.id===id),layer=(a,fn)=>a.forEach(fn),zoneName=id=>find(D.zones,id)?.name||id
const clean=s=>String(s).replace(/[&<>"']/g,v=>'&#'+v.charCodeAt(0)+';')
const N=num(n),bucket={},active=new Set(),defaults={},colors={}
let w,h,dpr,scale,zoom=1,dx=0,dy=0,lat0,lon0,ratio=1,objects=[],hidden=new Set(),focus=null,mode='',drag=null,draft=[],shape=[],timer,frame=0,rect,divider=0,view=0
$('crumb').innerHTML='<b>'+D.label+' · '+D.scene+'</b>　/　地理 '+N
function fit(pts){
 const a=pts.map(xy),xs=a.map(p=>p[0]),ys=a.map(p=>p[1])
 const x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys)
 lon0=(x0+x1)/2;lat0=(y0+y1)/2;ratio=Math.cos(lat0*Math.PI/180);scale=Math.min(.89*w/Math.max(.001,(x1-x0)*ratio),.83*h/Math.max(.001,y1-y0))
}
function p(d){const [x,y]=xy(d);return [w/2+dx+(x-lon0)*ratio*scale*zoom,h*.48+dy-(y-lat0)*scale*zoom]}
function un([x,y]){return [lon0+(x-w/2-dx)/(scale*zoom*ratio),lat0-(y-h*.48-dy)/(scale*zoom)]}
function stroke(path,color,width=1,alpha=1,dash=[]){
 g.save();g.strokeStyle=color;g.lineWidth=width;g.globalAlpha=alpha;g.setLineDash(dash);g.stroke(path);g.restore()
}
function fill(path,color,alpha=1){g.save();g.globalAlpha=alpha;g.fillStyle=color;g.fill(path,'evenodd');g.restore()}
function trace(coords,path=new Path2D(),close=false){coords.forEach((q,i)=>path[i?'lineTo':'moveTo'](...p(q)));if(close)path.closePath();return path}
function polygon(geom,color,border=C.paper,alpha=1,width=1,data,tip){
 if(!geom)return
 const path=new Path2D()
 for(const ring of geom.type==='Polygon'?geom.coordinates:geom.coordinates.flat())trace(ring,path,true)
 if(color)fill(path,color,alpha);if(border)stroke(path,border,width)
 if(data)objects.push({path,data,tip})
 return path
}
function line(coords,color,width=1,alpha=1,dash=[]){const path=trace(coords);stroke(path,color,width,alpha,dash);return path}
function dot(q,color,r=3,edge=null,width=1,data,tip,alpha=1){
 const [x,y]=p(q);if(x<-20||x>w+20||y<0||y>h+20)return
 g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.globalAlpha=alpha;g.fillStyle=color;g.fill()
 if(edge){g.lineWidth=width;g.strokeStyle=edge;g.stroke()}
 g.globalAlpha=1;if(data)objects.push({x,y,r,data,tip})
}
function target(d,color=pal[1]){if(!d)return;dot(d,color,14,null,0,null,null,.24);dot(d,color,7,'white',2)}
function label(d,name,color=C.text,oy=-14,size=11,box=true){
 let [x,y]=p(d);if(x<-40||x>w+40||y<-35||y>h+35)return;g.save();g.font='600 '+size+'px system-ui';g.textAlign='center';g.textBaseline='middle'
 const l=g.measureText(name).width+10;x=lim(x,l/2+3,w-l/2-3);y=lim(y,13-oy,h-13-oy)
 if(box){g.fillStyle=C.aura;g.beginPath();g.roundRect(x-l/2,y+oy-size/2-4,l,size+9,5);g.fill()}
 else{g.lineWidth=2.3;g.strokeStyle=C.land;g.strokeText(name,x,y+oy)}
 g.fillStyle=color;g.fillText(name,x,y+oy);g.restore()
}
function roads(){
 if(!D.roads||hidden.has('路网'))return
 const fast=new Path2D(),minor=new Path2D()
 for(const [a,b,m] of D.roads)trace([a,b],m?fast:minor)
 stroke(minor,C.street,.8,.83);stroke(fast,C.road,2.5,.8);stroke(fast,C.land,1,.8)
}
function base(areas=true){
 if(!D.outline)return
 polygon(D.outline,C.land,C.road,1,1.3)
 if(areas&&D.zones&&!hidden.has('社区'))for(const z of D.zones)polygon(z.geometry,null,C.road,1,.55)
 roads()
 if(areas&&D.zones&&!hidden.has('社区')){const used=[];for(const z of sort(D.zones,v=>v.orders)){
 const [x,y]=p(z);if(x<32||x>w-35||y<40||y>h-65||used.some(q=>Math.abs(q[0]-x)<104&&Math.abs(q[1]-y)<61))continue
 used.push([x,y]);label(z,z.name,C.muted,0,10,false)}}
}
function heat(rows,measure){
 const off=document.createElement('canvas');off.width=Math.ceil(w/3);off.height=Math.ceil(h/3)
 const c=off.getContext('2d'),r=lim(12*zoom,9,32),kernel=document.createElement('canvas');kernel.width=kernel.height=2*r
 const k=kernel.getContext('2d'),v=k.createRadialGradient(r,r,0,r,r,r);v.addColorStop(0,'black');v.addColorStop(1,'#0000');k.fillStyle=v;k.fillRect(0,0,2*r,2*r)
 const max=Math.max(...rows.map(measure))
 for(const d of rows){const [x,y]=p(d);if(x<-90||x>w+90||y<-90||y>h+90)continue;c.globalAlpha=lim(measure(d)/(max||1)*.07*zoom,.006,.35);c.drawImage(kernel,x/3-r,y/3-r)}
 const img=c.getImageData(0,0,off.width,off.height),pixels=img.data
 const stops=[[40,145,194],[59,184,170],[151,203,115],[255,215,86],[249,132,47],[206,48,66]]
 for(let i=3;i<pixels.length;i+=4){const a=pixels[i]/255,t=a*4.998,b=Math.floor(t);for(let j=0;j<3;j++)pixels[i-3+j]=stops[b][j]*(1-t+b)+stops[b+1][j]*(t-b);pixels[i]=Math.min(224,Math.sqrt(a)*234)}
 c.putImageData(img,0,0);g.save();if(D.outline)g.clip(trace(D.outline.coordinates[0],undefined,true));g.drawImage(off,0,0,w,h);g.restore()
}
function stats(title,value,cells,guide){
 $('stats').innerHTML='<small>'+title+'</small><div class="hero">'+value+'</div><div class="kpis">'+cells.map(([k,v])=>'<div><small>'+k+'</small><b>'+v+'</b></div>').join('')+'</div><p id="guide">'+guide+'</p>'
}
function details(title,cells,extra=''){$('detail').innerHTML='<h2>'+title+'</h2>'+cells.map(([k,v])=>'<div class="row"><span>'+k+'</span><b>'+v+'</b></div>').join('')+extra}
function bars(title,rows,handler,unit='',color=C.acc,show=true){
 const max=Math.max(1,...rows.map(d=>d[1]))
 $('plot').innerHTML='<h2>'+title+'</h2>'+rows.map(([k,v,c,tail,on],i)=>'<button class="pick '+(on?'on':'')+'" data-k="'+i+'"><span class="row"><span>'+k+'</span><b>'+(tail??fmt(v)+unit)+'</b></span>'+(show?'<span class="bar"><div style="width:'+v/max*100+'%;background:'+(c||color)+'"></div></span>':'')+'</button>').join('')
 $('plot').querySelectorAll('button').forEach((b,i)=>{if(handler)b.onclick=()=>{handler(i);render()};else{b.disabled=true;b.style.cursor='default'}})
}
function add(parent,tag,content,fn,cls=''){const el=document.createElement(tag);el.innerHTML=content;el.className=cls;if(fn)el.onclick=fn;$(parent).append(el);return el}
function tabs(id,a,initial=0,parent='bar',fn){
 if(!(id in bucket))bucket[id]=initial
 a.forEach((s,i)=>add(parent,'button',s,()=>{bucket[id]=i;focus=null;fn?.(i);render()},bucket[id]===i?'on':''))
 return bucket[id]
}
function select(id,a,title=''){
 if(!(id in bucket))bucket[id]=0
 const el=add('bar','select',a.map((v,i)=>'<option value="'+i+'">'+v+'</option>').join(''));el.setAttribute('aria-label',title||a[0]);el.value=bucket[id];el.onchange=()=>{bucket[id]=+el.value;focus=null;render()};return bucket[id]
}
function legend(list){
 $('legend').innerHTML=''
 for(const [key,c,fn] of list)add('legend',fn||fn===undefined?'button':'span','<i style="background:'+c+'"></i> '+key,fn===null?null:()=>{if(fn)fn();else if(hidden.has(key))hidden.delete(key);else hidden.add(key);render()},hidden.has(key)?'off':'')
}
function note(caption,text){$('caption').textContent=caption;$('note').innerHTML=text;$('label').textContent='N ↑　'+(zoom>1?'× '+zoom.toFixed(1):'')}
function pickInfo(row,title,detailsList){if(!row)return;details(title,detailsList);target(row)}
function zoomTo(q,level=3){zoom=level;dx=dy=0;const [x,y]=p(q);dx=w/2-x;dy=h*.48-y}
function inside(q,ring){const [x,y]=xy(q);let ok=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){const a=ring[i],b=ring[j];if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])ok=!ok}return ok}
function drawShape(ring){if(ring.length<2)return;const path=trace(ring,undefined,true);fill(path,pal[2],.1);stroke(path,C.acc,1.7,1,[6,3])}
function centerView(){zoom=1;dx=dy=0;focus=null}
function transport(max,initial,format,step=1){
 if(bucket.time===undefined)bucket.time=initial
 const t=bucket.time
 function tick(){bucket.time=t>=max?0:Math.min(max,t+step);render()}
 add('transport','button',timer?'暂停':'▷ 播放',()=>{if(timer){clearInterval(timer);timer=0}else{timer=setInterval(()=>{bucket.time=bucket.time>=max?0:Math.min(max,bucket.time+step);render()},150)}render()})
 const el=add('transport','input','');el.type='range';el.min=0;el.max=max;el.value=t;el.setAttribute('aria-label','时间轴')
 el.oninput=()=>{bucket.time=+el.value;render(true)}
 add('transport','b',format(t));add('transport','button','下一帧',tick)
 return t
}
