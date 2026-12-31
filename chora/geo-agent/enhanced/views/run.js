function brushXY(pair){
 if(!divider)return un(pair)
 const {side}=drag
 const [x,y]=pair
 return [lon0+(x-(side+.5)*w/2-dx)/(scale*.51*zoom*ratio),lat0-(y-h*.48-dy)/(scale*.51*zoom)]
}
function render(keep=false){
 const old=keep?$('transport').firstElementChild?.nextSibling:null
 g.setTransform(dpr,0,0,dpr,0,0);g.clearRect(0,0,w,h);g.lineJoin='round';g.lineCap='round'
 objects=[];divider=0
 for(const id of ['bar','legend','plot','stats','note','detail','tip','tools','transport'])$(id).replaceChildren()
 fit(extent());scene()
 if(old&&$('transport').children[1])$('transport').children[1].replaceWith(old)
 if(!divider)drawShape(draft.length?draft:shape);cv.className=mode?'select':''
}
function resize(){w=cv.clientWidth;h=cv.clientHeight;dpr=Math.min(2,window.devicePixelRatio||1);cv.width=w*dpr;cv.height=h*dpr;render()}
function at(e){const b=cv.getBoundingClientRect();return [e.clientX-b.left,e.clientY-b.top]}
function hit([x,y]){
 let best=null,dmin=1e9,face=null
 for(let i=objects.length-1;i>=0;i--){const a=objects[i];if(a.path){if(!face&&(g.isPointInPath(a.path,x*dpr,y*dpr,'evenodd')||a.edge&&g.isPointInStroke(a.path,x*dpr,y*dpr)))face=a;continue}
 const dist=Math.hypot(x-a.x,y-a.y)
 if(dist<Math.max(7,a.r+2)&&dist<dmin){dmin=dist;best=a}
 }
 return best||face
}
function rescale(f,x=w/2,y=h*.48){const prev=zoom;zoom=lim(zoom*f,.72,n===47?480:32);dx=(dx-x+w/2)*zoom/prev+x-w/2;dy=(dy-y+h*.48)*zoom/prev+y-h*.48;render()}
function reset(){centerView();clearInterval(timer);timer=0;mode='';drag=null;shape=[];draft=[];active.clear();hidden.clear();for(const k of Object.keys(bucket))delete bucket[k];render()}
$('center').onclick=()=>{centerView();render()};$('plus').onclick=()=>rescale(1.5);$('minus').onclick=()=>rescale(1/1.5);$('reset').onclick=reset
cv.onwheel=e=>{e.preventDefault();rescale(e.deltaY<0?1.19:1/1.19,...at(e))}
cv.onpointerdown=e=>{cv.setPointerCapture(e.pointerId);const q=at(e);drag={q,dx,dy,side:divider&&q[0]>divider?1:0};if(mode)draft=[brushXY(q)];$('tip').textContent=''}
cv.onpointermove=e=>{
 const [x,y]=at(e)
 if(!drag){const a=hit([x,y]);$('tip').innerHTML=a?.tip||'';$('tip').style.left=lim(x+14,6,w-$('tip').offsetWidth-6)+'px';$('tip').style.top=lim(y+14,4,h-$('tip').offsetHeight-5)+'px';if(!mode)cv.style.cursor=a?'pointer':'grab';return}
 const [u,v]=drag.q
 if(mode==='rect'){const right=divider?(drag.side?Math.max(divider,x):Math.min(divider,x)):x;draft=[[u,v],[right,v],[right,y],[u,y]].map(brushXY)}
 else if(mode==='poly'){if(Math.hypot(...p(draft.at(-1)).map((a,i)=>a-[x,y][i]))>4)draft.push(un([x,y]))}
 else{dx=drag.dx+x-u;dy=drag.dy+y-v}
 render()
}
cv.onpointerup=e=>{if(!drag)return;const q=at(e),s=drag;drag=null
 if(mode&&draft.length>=3&&(mode==='poly'||Math.hypot(q[0]-s.q[0],q[1]-s.q[1])>3)){shape=draft;draft=[];focus=null;mode='';if(divider)bucket['area'+s.side]=shape}
 else if(Math.hypot(q[0]-s.q[0],q[1]-s.q[1])<4){const obj=hit(q);focus=obj?.data??null;if(obj&&typeof clicked==='function')clicked(focus,q);draft=[]}
 else draft=[]
 render()
}
cv.onpointercancel=()=>{drag=null;draft=[];render()};cv.onpointerleave=()=>{$('tip').textContent=''}
new ResizeObserver(resize).observe($('stage'));resize()
