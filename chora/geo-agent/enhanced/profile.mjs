import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {z} from 'zod';

const safeText=z.string().min(1).max(80).regex(/^[\p{L}\p{N} *()._·:\-]+$/u);
const ident=z.string().regex(/^[a-zA-Z][a-zA-Z0-9_]{0,79}$/);
const source=z.strictObject({type:ident,rows:z.number().int().positive().max(400000),
 fields:z.record(ident,z.enum(['varchar','int','double','text']))});
const network=z.strictObject({start:ident,end:ident,stops:z.array(ident).min(1).max(15),origin:ident});
const assets=z.strictObject({
 label:safeText,history:safeText,group:safeText,states:z.array(safeText).length(4),attention:safeText
}).refine(v=>new Set(v.states).size===v.states.length&&v.states.includes(v.attention));
const schema=z.strictObject({version:z.literal(1),domainId:ident.or(z.string().regex(/^\d+$/)),label:safeText,
 sources:z.record(ident,source),network,brand:safeText,assets,
 views:z.array(z.strictObject({title:safeText,scene:safeText,terms:z.array(safeText).nonempty()})).length(60)});
export function templateProfile(value){
 const result=schema.safeParse(value);
 if(!result.success)throw Error('交互专题配置格式不正确，请核对 '+result.error.issues[0].path.join('.'));
 const config=result.data,items=Object.values(config.sources);
 if(new Set(items.map(s=>s.type)).size!==items.length||items.some(s=>s.fields.id!=='varchar'||
   Object.keys(s.fields).some(f=>Object.hasOwn(Object.prototype,f))))throw Error('交互专题来源或主键不唯一');
 return config;
}
const normalize=s=>s.normalize('NFKC').toLowerCase().replace(/\s+/gu,'');
const literal=/(?:增强版|增强型|增强交互|交互增强|增强地图|离线版|专题演示|增强演示|增强效果|增强专题|增强图册|交互图册)/u;
const mixed=/(?:服务圈|半径|缓冲区|服务覆盖|服务范围|盲区).*(?:叠加|调节|可调|切换|多档|多级|重叠|热力|联动)|(?:可调|切换|多档|多级|热力|重叠).*(?:服务圈|服务半径|服务范围|盲区|覆盖)|(?:三维|立体|3d).*(?:柱|六边形)|(?:最短|最快).*(?:最短|最快|切换时段|早晚高峰|切换早晚)|(?:车队|轨迹|多车).*(?:异常停留|尾迹|停留点)/u;
export function wantsEnhanced(question){
 const q=normalize(question);
 return (literal.test(q)||mixed.test(q))&&!/(不要|不需要|不用|关闭|取消|不使用)(?:生成|做|使用)?(?:增强|离线)|(?:只|仅)(?:用|要|使用)?(?:原生|普通|标准)/u.test(q)
  &&!/(?:更新到|保存|发布|存为应用|写入数据库|新建草稿)/u.test(q.replace(/(?:不|不要|无需|不用)(?:要|再)?(?:保存|发布|写入)(?:[、和或]?(?:保存|发布))?(?:应用|草稿|到平台)?/gu,''));
}
export function targetsProfile(profile,question){
 const q=normalize(question);
 return literal.test(q)||q.includes(normalize(profile.label));
}
export async function mountedProfile(folder,api){
 const path=join(folder,'..','chora-profile','showcase.json');
 let raw;
 try{raw=await readFile(path,'utf8')}catch(e){if(e.code==='ENOENT')return null;throw Error('读取专题配置失败')}
 let value;
 try{value=JSON.parse(raw)}catch{throw Error('专题配置 JSON 无效')}
 const config=templateProfile(value);
 const user=await api('/api/data-query/user/getCur');
 if(String(user.data?.domainId)!==config.domainId)throw Error('交互专题配置与当前域不一致，已停止读取');
 return config;
}
const code=n=>String(n).padStart(2,'0');
export function selectView(profile,question){
 const text=normalize(question);
 const direct=text.match(/(?:第|演示|专题|增强版|增强图册|案例|编号|地理|demo|#)0?([1-9]\d?)(?![a-z0-9一二三四五六七八九十.万千百米天辆家个条公里%分钟秒小时级档])/u);
 if(direct){
  if(!profile.views[+direct[1]-1])throw Error('无此专题编号，请选择 01 到 60。');
  return +direct[1];
 }
 const hits=profile.views.map(({terms,title},i)=>({n:i+1,words:[...new Set([title,...terms].map(normalize))].filter(w=>text.includes(w))})).filter(r=>r.words.length);
 const has=n=>hits.some(h=>h.n===n);
 if(has(9))return 9;
 if(has(58))return 58;
 if(has(52))return 52;
 if(has(33)||has(34))return has(33)?33:34;
 if(has(20)&&/(重叠|半径|多档|切换|服务圈)/.test(text)&&!has(16)&&!has(30))return 20;
 if(has(37))return 37;
 const weight=h=>Math.max(...h.words.map(w=>w.length))+h.words.length;
 const ranked=hits.sort((a,b)=>weight(b)-weight(a));
 if(!ranked.length||ranked[1]&&weight(ranked[0])===weight(ranked[1]))return null;
 return ranked[0].n;
}
export function menu(profile){
 return profile.views.map((v,i)=>code(i+1)+' '+v.title).join('、');
}
