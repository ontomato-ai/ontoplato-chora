import {mountOfficial} from '../package/dist/chora-react.mjs';

// Reuse a React root across map updates, and release it with its host page.
export function embeddedWidget(host,type){
  host.dataset.choraWidget=type;
  const root=mountOfficial(host,type);
  addEventListener('pagehide',()=>root.unmount(),{once:true});
  return options=>root.render(options);
}
export function categoryProps(groups,selected,onSelect){
  const data=groups.map(g=>({name:g.key,value:g.count}));
  return {data,labels:Object.fromEntries(groups.map(g=>[g.key,g.label])),maxItems:Math.max(1,groups.length),animation:false,
    selectedCategories:selected==null?[]:[selected],onSelectedCategoriesChange:keys=>onSelect(keys.find(k=>k!==selected)??null)};
}
export function localInstant(key){
  // Application keys are Beijing calendar days, hours, or minutes.
  if(/(?:Z|[+-]\d\d:\d\d)$/i.test(key))return Date.parse(key);
  const local=key.replace(' ','T');
  return Date.parse((local.length===10?local+'T00:00':local.length===13?local+':00':local)+'+08:00');
}
export function timeProps(points,onWindow,stepSize){
  const data=points.map(([key,value])=>({name:localInstant(key),value}));
  return {data,height:'180px',animation:false,stepSize,showControls:false,
    onTimelineUpdate:i=>{if(points[i])onWindow(points[i][0],points[i][0])},
    onTimeWindowUpdate:dates=>{
      if(dates.length!==2)return;
      const matches=points.filter((_,i)=>data[i].name>=+dates[0]&&data[i].name<=+dates[1]);
      if(matches.length)onWindow(matches[0][0],matches.at(-1)[0]);
    }};
}
