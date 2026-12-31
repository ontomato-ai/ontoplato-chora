import {test} from 'node:test';
import assert from 'node:assert/strict';
import {transitions,previewSteps} from './plan.mjs';

function fixture(){
 const ids=['app','history','editor','workspace','skill'];
 const release=(id,version)=>({manifest:{id,version,checksum:id+version},bytes:version});
 const items=ids.map(id=>({id,old:release(id,'1'),next:release(id,'2')}));
 const products=ids.map((id,i)=>({id,instanceId:String(i)}));
 const journal={domainId:'east',products};
 const rows=items.map((item,i)=>({...item.old.manifest,...products[i],scope:{domainId:'east'}}));
 return {items,journal,rows};
}

test('先升级应用，回退先还原依赖，旧应用单独预检',()=>{
 const g=fixture();
 const up=transitions(g.rows,'east',g,'next');
 assert.deepEqual(up.map(s=>s.from.id),['app','history','editor','workspace','skill']);
 assert.equal(previewSteps(up,'next','app').length,5);
 g.rows.forEach((r,i)=>Object.assign(r,g.items[i].next.manifest));
 const down=transitions(g.rows,'east',g,'old');
 assert.deepEqual(down.map(s=>s.from.id),['skill','workspace','editor','history','app']);
 assert.deepEqual(previewSteps(down,'old','app'),down.slice(0,4));
 assert.deepEqual(previewSteps(down.slice(4),'old','app'),down.slice(4));
});
test('中断后按库存补偿，仅还原已变动的原实例',()=>{
 const g=fixture();
 assert.deepEqual(transitions(g.rows,'east',g,'old'),[]);
 for(const i of [0,1])Object.assign(g.rows[i],g.items[i].next.manifest);
 assert.deepEqual(transitions(g.rows,'east',g,'old').map(s=>s.from.id),['history','app']);
});
test('拒绝串域、实例替换、版本或内容漂移及重复记录',()=>{
 for(const change of [{scope:{domainId:'west'}},{instanceId:'x'},{version:'3'},{checksum:'x'}]){
   const g=fixture();
   Object.assign(g.rows[2],change);
   assert.throws(()=>transitions(g.rows,'east',g,'old'));
 }
 const g=fixture();
 assert.throws(()=>transitions([...g.rows,g.rows[0]],'east',g,'next'));
 assert.throws(()=>transitions(g.rows,'west',g,'next'));
});
