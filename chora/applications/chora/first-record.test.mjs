import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFirst,writeFirst} from './first-record.mjs';

test('first-map progress is CAS protected and bound to its conversation and agent',async()=>{
 let value,revision=0;
 const files={
   async readFile(){
     if(!value)throw Object.assign(Error(),{status:404});
     return {data:new Blob([value]),metadata:{mime:'application/json',revision:String(revision)}};
   },
   async writeFile(path,next,match){
     assert.equal(path,'chora-first-map-v1/session.json');
     if(value&&match.ifMatch!==String(revision))throw Object.assign(Error(),{status:412});
     if(!value)assert.equal(match.ifNoneMatch,'*');
     value=next;revision++;
   }
 };
 const record={version:1,session:'session',agent:'agent',question:'生成地图',root:null,choices:[]};
 assert.equal(await readFirst(files,'session','agent'),null);
 const first=await writeFirst(files,record);
 const draft='draft-'+'a'.repeat(32);
 await writeFirst(files,{...record,draft},first.revision);
 await assert.rejects(writeFirst(files,record,first.revision),{status:412});
 assert.equal((await readFirst(files,'session','agent')).record.draft,draft);
 await assert.rejects(readFirst(files,'session','other'),/无法核对/);
});

import {rememberFirstScheme,selectFirstScheme,attachFirstDraft,checkedFirst} from './first-record.mjs';
test('choosing an old scheme and creating a copy preserves saved maps and all comparison records',()=>{
 const initial={version:1,session:'session',agent:'agent',question:'生成地图',root:null,choices:[]};
 const summary={total:5,valid:5,matched:2,statistics:[{label:'深度',count:5,low:10,high:30}]};
 const make=(id,operation)=>({id,root:'root',summary,drafts:[],paths:['地震事件 → 定位修订'],
   choices:[{key:'path-identity',operation}]});
 const one=rememberFirstScheme(initial,make('one','AVG'));
 const firstDraft='draft-'+'a'.repeat(32);
 const saved=attachFirstDraft(one,firstDraft);
 const two=rememberFirstScheme(saved,make('two','MAX'));
 const selected=selectFirstScheme(two,'one');
 const copy='draft-'+'b'.repeat(32);
 const fork=attachFirstDraft(selected,copy);
 assert.equal(checkedFirst(fork,'session','agent').choices[0].operation,'AVG');
 assert.deepEqual(fork.schemes[0].drafts,[firstDraft,copy]);
 assert.equal(fork.schemes[1].choices[0].operation,'MAX');
 assert.deepEqual(two.schemes[0].drafts,[firstDraft]);
});

test('a legacy session retains its original draft link when the new history flow saves a copy',()=>{
 const original='draft-'+'c'.repeat(32),copy='draft-'+'d'.repeat(32);
 const record={version:1,session:'s',agent:'a',question:'生成地图',choices:[],draft:original};
 const next=attachFirstDraft(record,copy);
 assert.deepEqual(checkedFirst(next,'s','a').legacyDrafts,[original]);
 assert.equal(next.draft,copy);
});
