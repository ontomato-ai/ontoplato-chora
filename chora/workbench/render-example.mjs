import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
export async function renderExample(name,plan){
const tmp=await mkdtemp(join(tmpdir(),'chora-preview-'));
try{
  await writeFile(join(tmp,'plan.json'),JSON.stringify(plan));
  const renderer=fileURLToPath(new URL('../../OntoPlato/ontomato/packages/workbench-server/resources/runtime-skills/compose-analysis/render.py',import.meta.url));
  const output=new URL('../public/'+name+'.html',import.meta.url);
  execFileSync('python3',[renderer,'--replay',join(tmp,'plan.json'),fileURLToPath(output)]);
  const mark=await readFile(new URL('../../OntoPlato/platform/apps/workbench/web/public/ontoplato-mark.svg',import.meta.url));
  const icon='<link rel="icon" type="image/svg+xml" href="data:image/svg+xml;base64,'+mark.toString('base64')+'">';
  const html=await readFile(output,'utf8');
  await writeFile(output,html.replace('</head>',icon+'</head>'));
}finally{await rm(tmp,{recursive:true,force:true})}
}
