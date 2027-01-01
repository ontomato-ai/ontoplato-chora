// Build an additional managed workspace without rewriting any stored map, application id or ACL.
import {ensure} from './plan.mjs';

const original='chora-workspace';
const editor=':ChoraMapEditor';
const paths=['projections/chora-workspace-conversation-map.json','projections/chora-workspace-map.json'];
export function workspaceSlot(files,archive,name){
 ensure(/^chora-workspace-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name),'工作区组件包标识无效');
 const pkg=JSON.parse(archive.get('package.json'));
 const members=JSON.parse(archive.get('components.json'));
 const entries=pkg.ontomato?.entries;
 ensure(pkg.name===original&&Object.keys(entries??{}).length===1&&entries[original]==='dist/editor.mjs'&&
   archive.has(entries[original])&&members.length===1&&members[0].module===original&&
   members[0].componentId===original+editor,'工作区声明与入口不一致');
 pkg.name=name;
 pkg.ontomato.entries={[name]:entries[original]};
 members[0].module=name;
 members[0].componentId=name+editor;
 const workspace=new Map(archive);
 workspace.set('package.json',Buffer.from(JSON.stringify(pkg)));
 workspace.set('components.json',Buffer.from(JSON.stringify(members)));
 const pending=new Set(paths);
 const application=files.map(file=>{
   if(!paths.includes(file.path))return file;
   const projection=JSON.parse(file.content);
   ensure(pending.delete(file.path)&&projection.componentId==='domain-package:'+original+editor&&
     (projection.config?.conversationPreview===true)===file.path.endsWith('-conversation-map.json'),'应用工作区投影不匹配');
   projection.componentId='domain-package:'+name+editor;
   return {...file,content:JSON.stringify(projection)};
 });
 ensure(!pending.size,'缺少应用工作区投影');
 return {workspace,application};
}
