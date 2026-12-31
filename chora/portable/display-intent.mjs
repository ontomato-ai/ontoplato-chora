// Both the chat gate and the preview compiler must agree on the grammatical object.
export function placementIntent(clause){
 const direction='顶部|上面|顶端|底端|上方|左边|左侧|右边|右侧|底部|下方|下面|中间|中央|居中';
 const verb='移动|安排|挪|移|放|摆|置|搁|搬';
 const suffix=new RegExp('^(.+?)((?:'+verb+')(?:到|在|至|于|去)?(?:地图)?(?:最)?('+direction+'))$').exec(clause);
 if(suffix)return {phrase:suffix[1],action:suffix[2],position:suffix[3]};
 const reverse=new RegExp('^(.+?)((?:往|向|朝)('+direction+')(?:'+verb+'))$').exec(clause);
 if(reverse)return {phrase:reverse[1],action:reverse[2],position:reverse[3]};
 const prefix=new RegExp('^('+direction+')(留给|放上|放|摆上|摆|安排)(.+)$').exec(clause);
 if(prefix)return {phrase:prefix[3],action:prefix[1]+prefix[2],position:prefix[1]};
}
