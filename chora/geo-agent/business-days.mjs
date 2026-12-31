import {beijingTime} from '../src/beijing-time.mjs';

export function requestedDays(question){
 const text=question.normalize('NFKC');
 const years=new Set([...text.matchAll(/(?<!\d)(\d{4})年/g)].map(m=>m[1]));
 const days=new Set();
 for(const [,y,m,d] of text.matchAll(/(?<!\d)(?:(\d{4})年)?(\d{1,2})月(\d{1,2})日/g)){
   const year=y??(years.size===1?[...years][0]:null);
   if(year)days.add(year+'-'+m.padStart(2,'0')+'-'+d.padStart(2,'0'));
 }
 for(const [date] of text.matchAll(/(?<!\d)\d{4}-\d{2}-\d{2}(?!\d)/g))days.add(date);
 return [...days].filter(day=>Number.isFinite(Date.parse(day))&&new Date(day).toISOString().slice(0,10)===day);
}
export function dayOf(value){
 return typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)?value:beijingTime(value)?.slice(0,10);
}
