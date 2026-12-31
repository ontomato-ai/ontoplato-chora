import {joint} from '../m17/joint.mjs';
import {main} from '../m15/install.mjs';
import {context,probe} from './releases.mjs';
import {operate} from './transition.mjs';
const [action,side,...args]=process.argv.slice(2);
if(action==='install'&&!args.length)await main(side);
else if(action==='probe'&&!args.length)await probe(await context(side));
else if(action==='joint'&&args.length===1)await joint(await context(side),args[0]);
else await operate(await context(side),action,args);
