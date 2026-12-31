export function draftCamera(view){
 const {center,zoom,pitch,bearing}=view??{};
 if(!Array.isArray(center)||center.length!==2||!center.every(Number.isFinite)||
   Math.abs(center[0])>180||Math.abs(center[1])>90||
   ![zoom,pitch,bearing].every(Number.isFinite)||zoom<0||zoom>24||pitch<0||pitch>85||Math.abs(bearing)>180)return;
 return {center:[...center],zoom,pitch,bearing};
}
export function captureCameras(maps,runtime){
 for(const map of maps){
   if(map.keepCamera)continue;
   const view=draftCamera(runtime.get(map.id)?.camera?.());
   if(view)Object.assign(map,view);
 }
}
