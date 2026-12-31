export function previewCard(title,target){
 const text=title.replace(/[\r\n]+/gu,' ').trim().replace(/[\\[\]<>*_`~|&]/gu,c=>'\\'+c);
 return '**'+text+'**\n\n[打开地图 ↗]('+target+')';
}
