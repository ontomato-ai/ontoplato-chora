import inside from '@turf/boolean-point-in-polygon';

// Split the segment at polygon boundaries. The interior of each resulting
// interval lies inside, outside, or on the boundary. Endpoints alone don't count.
function cutsFor(a,b,rings){
 const dx=b[0]-a[0],dy=b[1]-a[1];
 const cuts=new Set([0,1]);
 for(const ring of rings){
   for(let i=1;i<ring.length;i++){
     const c=ring[i-1],d=ring[i];
     const x=c[0]-a[0],y=c[1]-a[1],u=d[0]-c[0],v=d[1]-c[1];
     const det=dx*v-dy*u;
     if(det===0){
       if(x*dy!==y*dx)continue;
       for(const p of [c,d]){
         const t=dx?(p[0]-a[0])/dx:(p[1]-a[1])/dy;
         if(t>0&&t<1)cuts.add(t);
       }
       continue;
     }
     const t=(x*v-y*u)/det,s=(x*dy-y*dx)/det;
     if(t>0&&t<1&&s>=0&&s<=1)cuts.add(t);
   }
 }
 return [...cuts].sort((x,y)=>x-y);
}

export function crossesArea(line,area){
 if(!['LineString','MultiLineString'].includes(line.type)||!['Polygon','MultiPolygon'].includes(area.type))
   throw Error('请核对穿越关系，需要线和面各一个来源。');
 const rings=area.type==='Polygon'?area.coordinates:area.coordinates.flat();
 const paths=line.type==='LineString'?[line.coordinates]:line.coordinates;
 return paths.some(path=>{
   let interior=false,exterior=false;
   for(let i=1;i<path.length;i++){
     const a=path[i-1],b=path[i];
     if(a[0]===b[0]&&a[1]===b[1])continue;
     const cuts=cutsFor(a,b,rings);
     for(let k=1;k<cuts.length;k++){
       const t=(cuts[k]+cuts[k-1])/2;
       const point=[a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])];
       if(inside(point,area,{ignoreBoundary:true}))interior=true;
       else if(!inside(point,area))exterior=true;
       if(interior&&exterior)return true;
     }
   }
   return false;
 });
}
