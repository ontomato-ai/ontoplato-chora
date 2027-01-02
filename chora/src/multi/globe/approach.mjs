// Four adjacent XYZ images cover the destination even on tile seams.
// ImageSource starts loading on add, while the camera is still showing the globe.
export function destinationTiles([lon,lat],level=9){
  const side=2**level;
  if(!Number.isFinite(lon)||!Number.isFinite(lat)||Math.abs(lat)>85.05112878)return [];
  const x=Math.round((lon+180)/360*side);
  const y=Math.round((1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)/2*side);
  const corner=(i,j)=>[i/side*360-180,Math.atan(Math.sinh(Math.PI*(1-2*j/side)))*180/Math.PI];
  const tiles=[];
  for(const row of [y-1,y]){
    if(row<0||row>=side)continue;
    for(const col of [x-1,x]){
      const i=((col%side)+side)%side;
      tiles.push({id:'chora-destination-'+level+'-'+i+'-'+row,path:level+'/'+row+'/'+i,
        coordinates:[corner(i,row),corner(i+1,row),corner(i+1,row+1),corner(i,row+1)]});
    }
  }
  return tiles;
}

export function destination(map,url,before,paint,level=9){
  const active=new Set();
  function update(position){
    const tiles=position?destinationTiles(position,level):[];
    for(const id of active){
      if(tiles.some(t=>t.id===id))continue;
      if(map.getLayer(id))map.removeLayer(id);
      if(map.getSource(id))map.removeSource(id);
      active.delete(id);
    }
    for(const {id,path,coordinates} of tiles){
      if(active.has(id))continue;
      map.addSource(id,{type:'image',url:url+path,coordinates});
      const start=level===9?8.5:11.6;
      const opacity=['interpolate',['linear'],['zoom'],start,0,start+0.75,1];
      map.addLayer({id,type:'raster',source:id,minzoom:start,paint:{...paint,'raster-opacity':opacity}},before);
      active.add(id);
    }
  }
  return {update,ready:()=>active.size>0&&[...active].every(id=>map.isSourceLoaded(id))};
}
