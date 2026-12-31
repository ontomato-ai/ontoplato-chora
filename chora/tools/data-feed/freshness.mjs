import {readFileSync} from 'node:fs';
export function monitorDefinition({source,field,limit,age,name}){
  if(![source,field,name].every(v=>typeof v==='string'&&/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(v))||
    ![limit,age].every(v=>Number.isSafeInteger(v)&&v>0))throw Error('invalid-monitor');
  const description='只读巡检 '+source+' 的 '+field+' 最新时间，超过 '+age+' 秒或无法核验时产生任务异常。';
  const content=readFileSync(new URL('freshness.py.in',import.meta.url),'utf8')
    .replace('__SOURCE__',source).replace('__FIELD__',field).replace('__LIMIT__',String(limit)).replace('__AGE__',String(age));
  return {name,description,function:{name:name+'_fn',description,operation:'OPERATION_WRITE',parameters:[],files:[{path:'main.py',content}]}};
}
