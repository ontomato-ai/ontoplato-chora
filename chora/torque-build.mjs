import {fileURLToPath} from 'node:url';
// Torque's full UMD includes a legacy D3 build that reads this.document in ES modules.
// Only bundle the Animator and its two required utilities.
export const torqueAnimator={name:'torque-animator',setup(build){
  build.onResolve({filter:/^\.\/$/},args=>{
    if(args.importer.endsWith('/torque.js/lib/torque/animator.js'))return {path:'clock',namespace:'torque-clock'};
  });
  build.onLoad({filter:/.*/,namespace:'torque-clock'},()=>({
    contents:"module.exports={...require('torque.js/lib/torque/core.js'),math:require('torque.js/lib/torque/math.js')};",
    resolveDir:fileURLToPath(new URL('.',import.meta.url)),loader:'js'
  }));
}};
