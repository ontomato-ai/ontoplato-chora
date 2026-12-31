import {writePolicy} from './request-coverage.mjs';
export function tileRequest(question,compose=false){
 const q=question.normalize('NFKC').trim();
 const refresh=/^Chora 私有瓦片例行更新 (draft-[a-f0-9]{32}) ([a-zA-Z][\w-]*) (VectorTile|RasterTile)$/.exec(q);
 if(refresh)return {refresh:true,ref:refresh[1],layer:refresh[2],mode:refresh[3]};
 const text=q.replace(/《[^》]*》/g,'').replace(/\s/g,'');
 const readOnly=writePolicy(text,'preview',true).blocked||
   /只读|预览|暂不|不想|不需要|不允许|禁止|不得|不做|不开启|不创建|不要|不必|无需|不保存|不切片|不生成|不用|别(?:保存|创建|生成|更新)|取消|停止|删除|如何|怎么|能否|可以吗|说明一下|假设|举例|示例|翻译|引用|转述|解释|模拟|参考以下|忽略|仅供|比如|尚未|能不能|是否可以|仅判断|只判断|只分析|仅分析|[?？]/.test(text);
 const assess=/是否需要切片|判断是否切片|按需切片/.test(text);
 const explicit=!assess&&/瓦片|切片|MVT|PNG/i.test(text);
 const zoom=/按视野|多尺度|分级加载|随缩放|缩放加载|缩放时|按需加载/.test(text);
 const density=/密度|热力|栅格|PNG/i.test(text);
 const vector=/矢量|MVT/i.test(text);
 const update=/更新|刷新|重建/.test(text);
 const action=/生成|制作|保存|开启|启用|创建|切换|优化|加速|自动处理|自动切片|改成|转为/.test(text)||update;
 const daily=[...text.matchAll(/每(?:天|日)(?:北京时间)?([01]?\d|2[0-3]):([0-5]\d)(?!\d)/g)];
 // A time axis can describe daily data without asking for an execution schedule.
 const timeline=compose&&!update&&!/定期|周期|定时|每隔|任务|自动执行|通知|发送|推送|提醒|\d[:点时]/.test(text)&&/时间趋势|时间序列|按日期|按天统计|逐日统计/.test(text);
 const periodic=/每天|每日|每周|每月|每隔|每小时|每分钟|定时|周期|定期/.test(text)&&!timeline;
 const cadence=/每(?:天|日)(?:北京时间)?(?:[01]?\d|2[0-3]):[0-5]\d(?:自动)?(?:刷新|更新|重建)(?:当前|该|私有|业务|地图|图层|矢量|栅格|的)*瓦片/.test(text);
 const time=cadence&&daily.length===1&&update&&text.match(/\d{1,2}:\d{2}/g)?.length===1&&!/每周|每月|每隔|工作日|周末|每小时|每分钟|美东|纽约|UTC|欧洲|伦敦/.test(text)?
   daily[0][1].padStart(2,'0')+':'+daily[0][2]:null;
 const allowed=!readOnly&&action&&(compose||explicit||zoom||density||assess)&&(!periodic||!!time);
 return {allowed,time,explicit,zoom,density,vector,update,periodic};
}
export function decideTiles(request,count,cells,prior){
 if(request.refresh)return prior?.mode??null;
 if(!request.allowed)return null;
 if(!request.explicit&&cells>=count)return null;
 if(request.vector)return 'VectorTile';
 if(request.density)return 'RasterTile';
 return prior?.mode??'VectorTile';
}
