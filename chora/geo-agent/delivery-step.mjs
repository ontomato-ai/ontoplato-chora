import {dispatch,intent,updateMeters} from '../portable/intent.mjs';
import {validVersion} from './request-coverage.mjs';

// A proposal never authorizes a write. The editor rechecks the active run,
// original instruction, page version and bindings before touching resources.
export function deliveryStep(question,env,page){
 if(intent(question,true)==='native')return {fresh:true};
 const update=updateMeters(question);
 if(!validVersion(page?.version))throw Error('请先打开本次地图并保持页面打开，缺少可核对的编辑版本。');
 const proposal=dispatch(question,env,page.version,!!update,true);
 if(!update&&intent(question)!=='native')return {proposal};
 const profile=page.coverage;
 if(!Number.isSafeInteger(profile?.meters)||profile.meters<=0)throw Error('请确认当前地图包含可核对的覆盖范围。');
 if(update&&!page.linked)throw Error('请先核对同一地图的正式版本和关联仪表盘。');
 return {proposal,profile,meters:update??profile.meters};
}

export function verifyProfile(expected,actual){
 if(!['source','key','distance','demand'].every(k=>typeof expected[k]==='string'&&expected[k]&&expected[k]===actual[k]))
   throw Error('地图与统计来源不同，请核对原地图。');
}
