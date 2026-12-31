// Render in screen space above Deck without changing feature selection or bounds.
export function attachTurns(map,layer){
 const host=map.getContainer(),doc=host.ownerDocument;
 function svg(tag,attrs){
   const el=doc.createElementNS('http://www.w3.org/2000/svg',tag);
   for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v);
   return el;
 }
 const root=svg('svg',{[layer.points?'data-recorded-overlay':'data-turn-overlay']:layer.id,'aria-hidden':'true',width:'100%',height:'100%'});
 root.style.cssText='position:absolute;inset:0;pointer-events:none;z-index:3;overflow:hidden';
 const rings=layer.rings.map((_,i)=>{
   const path=svg('polygon',{fill:'none',stroke:i?'#facc15':'#60a5fa','stroke-width':3,'stroke-dasharray':i?'none':'8 5'});
   root.append(path);
   return path;
 });
 const dots=[],lines=[];
 for(const [old,next] of layer.moved??[]){
   const line=svg('line',{stroke:'#a855f7','stroke-width':3,'data-move':old[0]});
   root.append(line);lines.push({line,old,next});
   for(const p of [old,next]){
     const dot=svg('circle',{r:5,stroke:'#7e22ce','stroke-width':2,fill:p===old?'white':'#a855f7'});
     root.append(dot);dots.push({dot,point:p.slice(1)});
   }
 }
 for(const [id,x,y] of layer.points??[]){
   const dot=svg('circle',{'data-recorded':id,'data-position':[x,y],r:layer.focus?8:5,
     stroke:layer.focus?'#fff':'#7c3aed','stroke-width':2.5,fill:layer.focus?'#f97316':'#ede9fe'});
   root.append(dot);dots.push({dot,point:[x,y]});
 }
 for(const kind of ['added','removed']){
   for(const [id,x,y] of layer[kind]){
     const dot=svg(kind==='added'?'circle':'rect',{'data-change':kind,'data-grid':id,
       fill:kind==='added'?'#008563':'#ce3056',stroke:'#fff','stroke-width':1.6,
       ...(kind==='added'?{r:6}:{x:-5,y:-5,width:10,height:10})});
     root.append(dot);dots.push({dot,point:[x,y]});
   }
 }
 function project(xy){
   const {x,y}=map.project(xy);
   return x+','+y;
 }
 function draw(){
   rings.forEach((el,i)=>el.setAttribute('points',layer.rings[i].map(project).join(' ')));
   for(const {line,old,next} of lines){
     const a=map.project(old.slice(1)),b=map.project(next.slice(1));
     for(const [k,v] of Object.entries({x1:a.x,y1:a.y,x2:b.x,y2:b.y}))line.setAttribute(k,v);
   }
   for(const {dot,point} of dots)dot.setAttribute('transform','translate('+project(point)+')');
 }
 if(layer.focus&&layer.points?.length){
   const padding=Math.min(48,host.clientWidth/4,host.clientHeight/4);
   const outside=layer.points.some(([,x,y])=>{
     const p=map.project([x,y]);
     return p.x<padding||p.y<padding||p.x>host.clientWidth-padding||p.y>host.clientHeight-padding;
   });
   if(outside){
     const xs=layer.points.map(p=>p[1]),ys=layer.points.map(p=>p[2]);
     const center=[xs[0],ys[0]];
     if(layer.points.length===1)map.jumpTo({center},{synchronized:true});
     else map.fitBounds([[Math.min(...xs),Math.min(...ys)],[Math.max(...xs),Math.max(...ys)]],
       {padding,maxZoom:map.getZoom(),duration:0},{synchronized:true});
   }
 }
 draw();host.append(root);
 map.on('move',draw);map.on('resize',draw);
 return ()=>{map.off('move',draw);map.off('resize',draw);root.remove()};
}
