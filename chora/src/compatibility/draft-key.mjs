// The old workspace key hashes the original JSON, including property order.
// This copy is only for matching a previous key and its exact panel contents.
export function legacyDraft(plan){
  if(plan.version==='analysis-v1'&&plan.map)return {...plan,map:legacyDraft(plan.map)};
  const old={...plan};
  if(old.version==='chora-map-v1')old.version='carto-map-v1';
  for(const key of ['nodes','controls','panels']){
    if(Array.isArray(plan[key]))old[key]=plan[key].map(item=>{
      if(typeof item.component!=='string')return item;
      const component=item.component.replace(/^(chora:)?Chora(?=[A-Z])/,'$1Carto').replace(/^chora:/,'local-carto-lab:');
      return {...item,component};
    });
  }
  return old;
}
