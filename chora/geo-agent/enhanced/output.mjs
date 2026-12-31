import {randomUUID} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import {gzipSync} from 'node:zlib';
import {compute,sourcesFor} from './compute.mjs';
import {readSubject} from './read.mjs';
import {menu,mountedProfile,selectView,targetsProfile,wantsEnhanced} from './profile.mjs';
import {preferences} from './parameters.mjs';
import {previewCard} from '../../portable/preview-card.mjs';

export function htmlFor(assets,title,model){
 const script=[assets.engine,assets[model.entry],assets.run].join('\n');
 if(!script||/<\/script/i.test(script)||/[<>&"']/u.test(title))throw Error('交互模板无效。');
 const data=gzipSync(JSON.stringify(model)).toString('base64');
 return assets.frame.replaceAll('__TITLE__',()=>title).replace('__DATA__',()=>data).replace('__ENGINE__',()=>script);
}
function keyResults(m){
 if(m.cover?.length)return {bands:m.cover.map(({radius,points,overlap,orders,people,coverage})=>({radius,points,overlap,orders,people,areaRatio:coverage})),orders:m.totals.orders};
 if(m.routes)return {period:['早高峰','平峰','晚高峰','夜间'][m.settings.period],seconds:m.routes[m.settings.period].best.seconds,shortSeconds:m.routes[m.settings.period].short.seconds};
 if(m.bins)return {cells:m.bins.length,points:m.d.length};
 if(m.fleet)return {vehicles:m.fleet.length,positions:m.track.length};
 if(m.sites)return {stations:m.sites.length,hours:m.values.length/m.sites.length};
 return {};
}
export async function deliverView(api,profile,question,n,assets){
 const settings=preferences(profile,n,question);
 const roles=sourcesFor(n),started=Date.now();
 const rows=await readSubject(api,profile,roles);
 const model=compute(n,rows,profile,settings);
 const title=profile.label+' · '+profile.views[n-1].title;
 const html=htmlFor(assets,title,model);
 const path='outputs/interactive-'+randomUUID()+'.html';
 await mkdir('outputs',{recursive:true});
 await writeFile(path,html,{flag:'wx',mode:0o600});
 const counts=Object.fromEntries(roles.map(k=>[profile.sources[k].type,rows[k].length]));
 const card=previewCard(title,path);
 return {title,path,previewOnly:true,simulated:true,enhanced:n,counts,ms:Date.now()-started,
  verified:keyResults(model),preview:{mode:'link',card},delivery:card,
  next:'增强版已完成。唯一原生会话 HTML 附件，原样输出 delivery，可附一句操作提示。无需普通地图、present 或执行其他命令。标明模拟数据、只读预览。'};
}
export async function enhanced({api,root,question,command,input,assets}){
 const explicit=command==='enhanced';
 if(!explicit&&!(command==='discover'&&wantsEnhanced(question)))return null;
 if(!question||!wantsEnhanced(question)){
  if(explicit)throw Error('增强版仅响应用户的只读交互专题需求。保存发布请使用原生地图流程。');
  return null;
 }
 const config=await mountedProfile(root,api);
 if(!config){
  if(explicit)throw Error('当前业务域尚未配置增强专题，请使用标准空间分析。');
  return null;
 }
 if(!targetsProfile(config,question)){
  if(explicit)throw Error('请指明模拟数据集名称或要求增强版。');
  return null;
 }
 const n=selectView(config,question);
 if(!n)return {previewOnly:true,options:menu(config),next:'请用户明确增强版主题或编号。不要猜测，不创建其他地图。'};
 if(!explicit)return {enhanced:n,title:config.views[n-1].title,next:'用户要增强交互，配置匹配。请直接执行一次 geo enhanced（无任何参数），原样返回其 delivery，不改用 create / solve。'};
 if(input!==undefined)throw Error('geo enhanced 从本轮需求读取参数，请勿附加参数。');
 return deliverView(api,config,question,n,assets);
}
