const labels={
 FeedReadTimeout:'读取超时',FeedConnectTimeout:'连接超时',FeedTransport:'传输异常',
 FeedRateLimit:'来源限流',FeedHTTP:'来源 HTTP 异常',FeedTLS:'证书或 TLS 异常',
 FeedBudget:'读取时间预算用尽',FeedPayload:'响应格式或大小异常'
};
export function feedFailure(run){
 if(run?.status!=='failed')return;
 for(const text of [run.error,run.error?.message,run.errorMessage,run.result]){
   if(typeof text!=='string')continue;
   const match=/\bfeed\/v1 (Feed[A-Za-z]+) attempts=([0-9]{1,4}) elapsedMs=([0-9]{1,10})\b/.exec(text);
   const code=match?.[1]??text.trim();
   if(!Object.hasOwn(labels,code))continue;
   return labels[code]+(match?' · '+Number(match[2])+' 次请求 · '+Number(match[3])+' ms':'');
 }
 const line=/^Exception at main\.py line ([1-9]\d{0,5})$/.exec(typeof run.error?.message==='string'?run.error.message:'');
 if(line)return '脚本异常 · main.py 第 '+line[1]+' 行 · 平台未返回具体原因';
 return '未提供可识别的失败回执';
}
