import {readFile} from 'node:fs/promises';

// UI code is compiled only from these reviewed assets. Neither profile JSON nor user input supplies scripts.
export async function readViewAssets(){
 const names=['frame','engine','coverage','areas','selection','network','air','run'];
 return Object.fromEntries(await Promise.all(names.map(async name=>{
  const file=new URL('./views/'+name+(name==='frame'?'.html':'.js'),import.meta.url);
  return [name,await readFile(file,'utf8')];
 })));
}
