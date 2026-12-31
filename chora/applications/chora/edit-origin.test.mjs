import {test} from 'node:test';
import assert from 'node:assert/strict';
import {bindEditLink,readEditLink,editLink,editLinkPath,editRequest} from './result.mjs';
import {appendJournal,readJournal,describeEdit,journalFile} from '../../portable/edit-journal.mjs';

function memory(){
 const rows=new Map();
 const fail=status=>{throw Object.assign(Error(),{status})};
 return {
   async readFile(path){
     if(!rows.has(path))fail(404);
     const {text,revision}=rows.get(path);
     return {metadata:{mime:'application/json',revision},data:new Blob([text])};
   },
   async writeFile(path,text,guard){
     const old=rows.get(path);
     if(old?old.revision!==guard.ifMatch:guard.ifNoneMatch!=='*')fail(412);
     rows.set(path,{text,revision:(old?.revision||0)+1});
   }
 };
}
const original={session:'s',agent:'a',run:'r',ref:'s.r.1234abcd-123.'+'a'.repeat(64),title:'原图',target:'图层',revision:2,unsaved:true};
test('编辑来源仅可指向完整附件或草稿，按会话和助手隔离',async()=>{
 const files=memory();
 await bindEditLink(files,original);
 assert.deepEqual((await readEditLink(files,'s','a')).link,original);
 assert.equal(await readEditLink(files,'other','a'),null);
 await assert.rejects(readEditLink(files,'s','other'));
 for(const ref of ['https://bad/',original.ref+'&x','draft-bad','live-'+'a'.repeat(32)])assert.throws(()=>editLink({...original,ref},'s','a'));
 assert.throws(()=>editLinkPath('../s'));
 const updated={...original,ref:'draft-'+'a'.repeat(32),revision:3};
 await bindEditLink(files,updated);
 assert.deepEqual((await readEditLink(files,'s','a')).link,updated);
});
test('仅识别精确的内部编辑后缀',()=>{
 assert.equal(editRequest('改为18（当前选中的是图层，请只回复一条简短的中文修改指令，保留数值，不调用工具、不生成地图。）'),'改为18');
 assert.equal(editRequest('不要生成地图。'),null);
});
test('回执显示实际变更，不保存完整地图和其他业务数据',()=>{
 const before={layers:[{id:'a',name:'柱子',height:25}],private:'不保存'};
 const after={layers:[{id:'a',name:'柱子',height:18}]};
 assert.equal(describeEdit(before,after),'图层 · 柱子 · 高度倍数 25 → 18');
 assert.match(describeEdit(after,before),/18 → 25/);
});
test('地图编辑历史并发保留两项，按地图隔离，重复写入幂等',async()=>{
 const files=memory(),p=journalFile('chora-edit-'+'a'.repeat(32));
 const entry=id=>({id,text:'修改',time:123});
 await Promise.all(['1','2'].map(id=>appendJournal(files,p,entry(id))));
 await appendJournal(files,p,entry('1'));
 assert.equal((await readJournal(files,p)).items.length,2);
 assert.equal((await readJournal(files,journalFile('chora-edit-'+'b'.repeat(32)))).items.length,0);
 assert.throws(()=>journalFile('../test'));
});

test('旧版前置编辑模板仅去掉完整前缀，保留后续原话、数字和普通提问',()=>{
 const prefix='请把下面一句话改写成一条简短的中文样式指令，只回复指令本身，不调用工具，不生成地图。保留数值，不用解释。当前对象是图层。例如“高度改为18倍”“改成蓝色”“放到右侧”。要求：';
 const request='请把当前选中的三维柱子的高度倍数改为18';
 assert.equal(editRequest(prefix+request),request);
 assert.equal(editRequest(prefix.replace('图层','组件')+'标题改为要求：18'), '标题改为要求：18');
 for(const v of [prefix,'解释一下'+prefix+request,'请把下面一句话改写成摘要','请把当前选中的三维柱……',null])assert.equal(editRequest(v),null);
});
