// Keep positions, data fields and property order intact. Only an embedded map
// declaration can refer to previous names of the generic widgets.
function mapNames(plan,version,next,convert){
  if(!plan||typeof plan!=='object'||Array.isArray(plan))return plan;
  const result={...plan};
  let changed=plan.version===version;
  if(changed)result.version=next;
  for(const key of ['nodes','controls','panels']){
    if(Array.isArray(plan[key]))result[key]=plan[key].map(item=>{
      if(typeof item?.component!=='string')return item;
      const component=convert(item.component);
      if(component===item.component)return item;
      changed=true;
      return {...item,component};
    });
  }
  return changed?result:plan;
}

// Skill archives only process map projections. The platform keeps its own
// adapter for other application types, which must never enter this bundle.
export const choraComponent=name=>name.replace(/^local-carto-lab:/,'chora:').replace(/^(chora:)?Carto(?=[A-Z])/,'$1Chora');
export const choraPlan=plan=>mapNames(plan,'carto-map-v1','chora-map-v1',choraComponent);
export function choraProjection(input){
  const componentId=choraComponent(input.componentId);
  if(componentId!=='chora:ChoraMap')return input;
  const config={...input.config};
  if(typeof config.definition==='string'){
    const plan=JSON.parse(config.definition);
    const result=choraPlan(plan);
    if(result!==plan)config.definition=JSON.stringify(result);
  }
  return {...input,componentId,config};
}
