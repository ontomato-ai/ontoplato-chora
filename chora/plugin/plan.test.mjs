import {test} from 'node:test';
import assert from 'node:assert/strict';
import {targets,resume,validate,state,steps,select,sha256} from './plan.mjs';
const ids=['application:chora','component-package:chora-history','component-package:chora-editor','component-package:chora-workspace','skill:chora-spatial'];
function release(version,previous,n){
 const products=ids.map(id=>({id:'vendor:'+id,kind:id.split(':')[0],version,checksum:'sha256:'+n.repeat(64)}));
 return {id:'chora',format:1,publisher:'vendor',domainId:'east',file:'chora-'+version+'.zip',version,previous,products};
}
const old=release('1.0.0',null,'a'),next=release('1.0.1','1.0.0','b'),catalog=[old,next];
const rows=r=>r.products.map((p,i)=>({...p,instanceId:String(i),scope:{kind:'domain',domainId:'east'}}));
test('清单严格按域、产品、版本链核对',()=>{
 validate(catalog,'east');
 assert.throws(()=>validate(catalog,'west'));
 assert.throws(()=>validate([next,old],'east'));
 assert.throws(()=>validate([{...old,products:old.products.slice(1)}],'east'));
 assert.throws(()=>validate([old,{...old,previous:old.version}],'east'));
});
test('新装先预载，升级先应用，回退先恢复依赖',()=>{
 assert.deepEqual(steps(null,old,[],select([],old)),[1,2,3,4,0]);
 assert.deepEqual(steps(old,next,rows(old),rows(old)),[0,1,2,3,4]);
 assert.deepEqual(steps(next,old,rows(next),rows(next)),[4,3,2,1,0]);
 assert.equal(state(catalog,rows(next)),next);
});
test('中断后只续做未完成项，拒绝第三方变化',()=>{
 const partial=rows(old);
 partial[0]=rows(next)[0];
 assert.throws(()=>state(catalog,partial));
 assert.deepEqual(steps(old,next,partial,rows(old)),[1,2,3,4]);
 partial[0].instanceId='replacement';
 assert.throws(()=>steps(old,next,partial,rows(old)));
 assert.throws(()=>state(catalog,rows(old).concat(rows(old))));
 assert.throws(()=>state(catalog,rows(old).map(r=>({...r,checksum:'changed'}))));
});
test('文件内容变化触发不同摘要',async()=>assert.notEqual(await sha256('Chora'),await sha256('chora')));
test('恢复单仅允许原账号、相同实例与有序部分写入',()=>{
 const releases=catalog.map(r=>({...r,sha256:r.version}));
 const mixed=[rows(next)[0],...rows(old).slice(1)];
 const receipt={format:1,actor:'owner',instances:mixed.map(r=>r.instanceId),from:old.version,to:next.version};
 const restore=(list,override={})=>resume({...receipt,...override},releases,list,'owner');
 assert.equal(restore(mixed).target,next.version);
 assert.equal(restore(mixed,{from:next.version,to:old.version}).target,old.version);
 assert.throws(()=>restore(mixed,{actor:'other'}));
 assert.throws(()=>restore(mixed,{instances:[]}));
 assert.throws(()=>restore(mixed,{to:'unknown'}));
 assert.throws(()=>restore(rows(next)));
 assert.throws(()=>restore([rows(old)[0],rows(next)[1],...rows(old).slice(2)]));
});

test('单版本新装完成后无切换动作，待恢复记录仍严格验证',()=>{
 const one={...next,previous:null,sha256:'current'};
 const pending={target:one.version,digest:one.sha256};
 assert.deepEqual(targets([one],null,null),[one]);
 assert.deepEqual(targets([one],one,null),[]);
 assert.deepEqual(targets([one],null,pending),[one]);
 assert.throws(()=>targets([one],null,{...pending,digest:'changed'}));
 assert.throws(()=>targets([one],one,{...pending,target:'unknown'}));
 assert.deepEqual(targets(catalog,next,null),[old]);
 assert.deepEqual(targets(catalog,old,null),[next]);
});
