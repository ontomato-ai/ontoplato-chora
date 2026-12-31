// deck.gl treats two accessor functions as equal. Declare the values captured by
// each callback, so changing appearance doesn't require replacing the data.
export function styleTriggers(l){
  const tint=[l.color,l.palette,l.category,l.highlight];
  switch(l.type){
    case 'Arc':return {getSourceColor:tint};
    case 'Line':return {getLineColor:tint};
    case 'Polygon':case 'Choropleth':case 'H3':case 'Quadbin':
      return {getFillColor:tint,getLineColor:[l.stroke,l.highlight],getElevation:[l.height]};
    case 'Column':return {getFillColor:tint};
    case 'Point':case 'Cluster':{
      const size=[l.size,l.sized,l.highlight];
      if(l.bearing)return {getIcon:[l.bearing],getAngle:[l.bearing],getColor:tint,getSize:[...size,l.bearing]};
      return l.icon?{getIcon:[l.icon],getColor:tint,getSize:size}:{getFillColor:tint,getRadius:size};
    }
    default:return {};
  }
}
