import {sword} from './sword-replay.mjs';
// Import example. Coordinates describe illustrative camera framing only.
const fields=[['id','事件编号'],['title','事件标题'],['lon','示意镜头经度','double'],['lat','示意镜头纬度','double'],['detail','报道说明','text'],['source','来源'],['url','出处链接'],['whenlabel','报道时间 UTC+8'],['atsec','演示秒','int'],['camera','镜头参数'],['illustrations','模拟标绘','text'],['stats','统计口径','text'],['freeze','冻结演示秒','int'],['duration','时长秒','int']];
const rows=sword.cues.map(({at,time,view,stats,...cue},i)=>({...cue,id:'ev'+i,lon:view[0],lat:view[1],atsec:at,whenlabel:time,
 camera:JSON.stringify(view.slice(2)),stats:JSON.stringify(stats??[]),illustrations:JSON.stringify(i===0?sword.groups:[]),freeze:sword.freeze,duration:sword.duration}));
export default {fields,rows,name:'public_exercise_events_24b',label:'联合利剑2024B 历史演习公开事件',desc:'联合利剑2024B 历史演习公开事件，坐标仅为示意镜头中心，非实测位置'};
