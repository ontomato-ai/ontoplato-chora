import {describe} from '../src/multi/features.mjs';

// Return a bounded summary of occupied cells with the same grouping as the preview.
export function gridCounts(plan,rows){
 const stats=[];
 for(const layer of plan.layers){
   if(!['H3','Quadbin'].includes(layer.type))continue;
   const view={rows:rows[layer.source]};
   const {data,source,warning}=describe(plan,layer,{[layer.id]:view},{});
   if(!data.length)continue;
   const peak=data.reduce((n,c)=>Math.max(n,c.row.count),0);
   const leaders=data.filter(c=>c.row.count===peak);
   const first=leaders[0];
   stats.push({source:source.name,grid:layer.type,occupied:data.length,points:data.reduce((n,c)=>n+c.row.count,0),
     peakCount:peak,tied:leaders.length,exampleCell:first.row.group,exampleBoundary:first.geometry.coordinates[0],warning});
 }
 return stats;
}
