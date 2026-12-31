// Neutral silhouette for unclassified ships. All dimensions are illustrative.
export function hull(){
  const position=[],normal=[],color=[],indices=[];
  function face(a,b,c,rgb){
    const u=b.map((x,i)=>x-a[i]),v=c.map((x,i)=>x-a[i]);
    const n=u.map((_,i)=>u[(i+1)%3]*v[(i+2)%3]-u[(i+2)%3]*v[(i+1)%3]);
    const unit=n.map(x=>x/Math.hypot(...n));
    for(const p of [a,b,c]){
      indices.push(indices.length);
      position.push(...p);normal.push(...unit);color.push(...rgb);
    }
  }
  function deck(front,back,width,z,height,side,top,tip=0){
    const rim=[[front,-width],[front+tip,0],[front,width],[back,width],[back,-width]];
    const low=rim.map(p=>[...p,z]),high=rim.map(p=>[...p,z+height]);
    for(let i=0;i<rim.length;i++){
      const j=(i+1)%rim.length;
      face(low[i],low[j],high[j],side);
      face(low[i],high[j],high[i],side);
      face([(front+back)/2,0,z+height],high[i],high[j],top);
    }
  }
  const white=[0.94,0.96,1],steel=[0.32,0.45,0.52],glass=[0.05,0.21,0.28];
  deck(21,-33,8,0,4,[0.8,0.21,0.08],steel,13);
  deck(21,-33,8,4,5,glass,steel,13);
  deck(14,-7,6,9,6,white,white);
  deck(11,-3,7,15,4,glass,white);
  deck(12,-4,7.5,19,1,white,white);
  deck(-14,-20,3,9,8,[0.97,0.45,0.08],glass);
  const vector=a=>({size:3,value:new Float32Array(a)});
  return {indices:new Uint16Array(indices),attributes:{POSITION:vector(position),NORMAL:vector(normal),COLOR_0:vector(color)}};
}
