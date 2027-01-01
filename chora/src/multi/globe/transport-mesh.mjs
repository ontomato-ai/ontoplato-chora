// Original low-poly silhouettes. Local +X is forward. Dimensions are illustrative metres.
const white=[.9,.96,1],blue=[.04,.46,.85],glass=[.035,.13,.2],amber=[1,.49,.06],black=[.04,.05,.07];
const cache=new Map();
export function transportMesh(kind){
  if(cache.has(kind))return cache.get(kind);
  const position=[],normal=[],color=[],indices=[];
  function triangle(a,b,c,tint){
    const u=b.map((v,i)=>v-a[i]),v=c.map((v,i)=>v-a[i]);
    const n=u.map((_,i)=>u[(i+1)%3]*v[(i+2)%3]-u[(i+2)%3]*v[(i+1)%3]);
    const unit=n.map(x=>x/Math.hypot(...n));
    for(const p of [a,b,c]){
      indices.push(indices.length);
      position.push(...p);normal.push(...unit);color.push(...tint);
    }
  }
  function loft(sections,tint){
    for(let i=1;i<sections.length;i++){
      const a=sections[i-1],b=sections[i];
      for(let j=0;j<a.length;j++){
        const k=(j+1)%a.length;
        triangle(a[j],a[k],b[k],tint);
        triangle(a[j],b[k],b[j],tint);
      }
    }
    for(const face of [sections[0].slice().reverse(),sections.at(-1)])
      for(let i=2;i<face.length;i++)triangle(face[0],face[i-1],face[i],tint);
  }
  const box=(x,y,z,l,w,h,t,dx=0)=>loft([0,1].map(i=>[[-1,-1],[1,-1],[1,1],[-1,1]].map(([a,b])=>
    [x+a*l/2+i*dx,y+b*w/2,z+i*h])),t);
  const tube=(rings,y,z,t)=>loft(rings.map(([x,r])=>Array.from({length:16},(_,i)=>
    [x,y+r*Math.cos(i*Math.PI/8),z+r*Math.sin(i*Math.PI/8)])),t);
  if(kind==='aircraft'){
    tube([[-19,.28],[-12,1.6],[-8,1.95],[12,1.95],[16,1.55],[18,.85],[19,.16]],0,0,white);
    box(15,0,.9,2,2.65,.55,glass,-1);
    box(-14,0,1,6,.52,6.4,blue,-3);
    for(const sign of [-1,1]){
      const wing=(x,w,span,sweep,z,t)=>loft((sign===1?[0,.46]:[.46,0]).map(h=>
        [[x-w,1],[x,1],[x-sweep,span],[x-sweep-w*.24,span]].map(([a,b])=>[a,sign*b,z+h+b*.065])),t);
      wing(4,7,17,9,-1,white);
      wing(-12,4,6,4,1,blue);
      tube([[-2,1.1],[2,1.2],[3,1]],sign*6,-1.9,blue);
      tube([[3,.85],[3.1,.85]],sign*6,-1.9,black);
      box(-6,sign*16.7,.45,1.8,.24,1.6,amber,-.6);
      for(let i=-10;i<13;i++)box(i,sign*1.91,.14,.48,.11,.42,glass);
    }
  }else{
    const truck=kind==='truck',l=truck?9:4.6,w=truck?2.45:1.92;
    box(0,0,.33,l,w,.72,amber);
    box(truck?3:0,0,1,truck?2.5:2.9,w*.93,truck?1.5:.63,glass,-.15);
    box(truck?2.85:-.15,0,truck?2.5:1.63,truck?2.55:2.65,w*.95,.12,amber);
    if(truck)box(-1.4,0,1,6,w,2.55,white);
    for(const s of [-1,1]){
      for(const a of [-1,1])box(a*l*.32,s*w*.49,0,.76,.32,.77,black);
      box(l/2,s*w*.33,.66,.09,.48,.23,white);
      box(-l/2,s*w*.33,.56,.09,.43,.32,[1,.03,.04]);
    }
  }
  const vector=a=>({size:3,value:new Float32Array(a)});
  const mesh={indices:new Uint16Array(indices),attributes:{POSITION:vector(position),NORMAL:vector(normal),COLOR_0:vector(color)}};
  cache.set(kind,mesh);
  return mesh;
}
