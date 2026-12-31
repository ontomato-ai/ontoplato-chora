// Offset-free source timestamps are UTC. Display in Beijing time.
export function timestampMillis(value){
  if(typeof value!=='string'||!/^\d{4}-\d\d-\d\d[T ]\d\d:\d\d/.test(value))return NaN;
  const iso=value.trim().replace(' ','T').replace(/([+-]\d\d)$/,'$1:00');
  return Date.parse(/(?:Z|[+-]\d\d:\d\d)$/i.test(iso)?iso:iso+'Z');
}
export function beijingTime(value){
  const millis=timestampMillis(value);
  return Number.isFinite(millis)?new Date(millis+8*3600000).toISOString().slice(0,19).replace('T',' '):null;
}
