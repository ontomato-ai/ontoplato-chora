// ADR-066. Only the older, strict package schema omits the catalogue label.
export const mapGroup='地图';

export function groupedBuild(args){
  const strict=args.includes('--strict-sdk');
  if(strict&&args.includes('--map-group'))throw Error('不能同时选择地图分组和旧 SDK 兼容包');
  return !strict;
}

export function archiveName(name,grouped){
  return name==='chora'&&!grouped?'chora-strict.zip':name+'.zip';
}

export function checkComponentGroups(components,grouped,prior){
  if(!Array.isArray(components)||!components.length)throw Error('组件声明为空，无法核对用途分组');
  if(grouped){
    if(components.some(c=>c?.group!==mapGroup))throw Error('Chora 用途分组必须全部为「地图」');
    return;
  }
  if(components.some(c=>!c||Object.hasOwn(c,'group')))throw Error('旧 SDK 兼容包不应包含 group');
  if(prior&&(!Array.isArray(prior.components)||!prior.components.length||
      prior.components.some(c=>!c||Object.hasOwn(c,'group')))){
    throw Error('旧 SDK 兼容包不能覆盖已有用途分组，请使用「地图」分组包');
  }
}
