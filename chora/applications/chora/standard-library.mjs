import {checkFocus} from '../../src/multi/metric-focus.mjs';
import {plain} from '../../src/multi/model.mjs';

const path='chora-standards-v1/library.json';
export function validateRules(list){
 if(!Array.isArray(list))throw Error('标准目录格式错误。');
 for(const item of list){
   if(!item||typeof item.name!=='string'||!item.name.trim()||item.name.length>50||
      Object.keys(item).some(k=>!['name','criteria','logic'].includes(k))||
      !Array.isArray(item.criteria)||!item.criteria.length||item.criteria.some(c=>typeof c?.field!=='string'||!c.field.trim()))
     throw Error('请核对名称与判断标准。');
   const {field,order}=item.criteria[0];
   checkFocus({type:'Point',metricFocus:{field,order,theme:'blue',criteria:item.criteria,...'logic' in item?{logic:item.logic}:{}}},
     {display:{labels:Object.fromEntries(item.criteria.map(c=>[c.field,c.field]))}});
 }
 return list;
}
export function recipeFor(name,focus,labels){
 return validateRules([plain({name:name.trim(),criteria:focus.criteria.map(c=>({...c,field:labels[c.field]})),logic:focus.logic})])[0];
}
export function mapping(label,fields){
 const unit=v=>v.match(/[（(]([^()（）]+)[）)]$/)?.[1];
 const options=Object.entries(fields).filter(([,v])=>v===label||unit(label)&&unit(v)===unit(label));
 const exact=options.filter(([,v])=>v===label);
 return {options:Object.fromEntries(options),field:exact.length===1?exact[0][0]:''};
}
export async function readRules(files){
 if(!files)throw Error('请从地图应用打开个人标准库。');
 try{
   const {data,metadata}=await files.readFile(path);
   if(!metadata.revision)throw Error('无法确认标准库版本。');
   return {items:validateRules(JSON.parse(await data.text())),revision:metadata.revision};
 }catch(e){if(e.status!==404)throw e;return {items:[],revision:0}}
}
export async function writeRules(files,current,item){
 const body=JSON.stringify(validateRules([item,...current.items]));
 await files.writeFile(path,body,current.revision?{ifMatch:current.revision}:{ifNoneMatch:'*'});
 return readRules(files);
}
