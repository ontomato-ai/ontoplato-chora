import {gridLevels} from './quadbin-grid.mjs';

// Use the same zoom buckets as the spatial effects view.
export function gridResolution(type,zoom){
 if(type==='Quadbin')return gridLevels.find(z=>z>=zoom+2)??gridLevels.at(-1);
 if(type==='H3')return Math.min(15,Math.max(0,Math.round(zoom*0.7)));
}
