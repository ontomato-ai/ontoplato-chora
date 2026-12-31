import {test} from 'node:test';
import assert from 'node:assert/strict';
import {conversationThumbnails} from './conversation-cache.mjs';

const reply=(sessionId,runId,messageId)=>({sessionId,runId,messageId});
const preview=(message,suffix='abc')=>({ref:[message.sessionId,message.runId,'12345678-'+suffix,'a'.repeat(64)].join('.'),
  title:'望京地图',image:'data:image/jpeg;base64,snapshot'});
const lookup={discover:true};

test('已生成的同轮截图在会话切换后按原引用复用',()=>{
  const cache=conversationThumbnails(),message=reply('session','run','answer');
  const image=preview(message);
  cache.put(message,{ref:image.ref},image);
  assert.equal(cache.get(message,lookup),image);
  assert.equal(cache.get(message,{suffix:'12345678-abc'}),image);
  assert.equal(cache.get(message,{ref:preview(message,'def').ref}),null);
  assert.equal(cache.get(reply('other','run','answer'),lookup),null);
  assert.equal(cache.get(reply('session','run','new-answer'),lookup),null);
  cache.clearSession('session');
  assert.equal(cache.get(message,lookup),null);
});

test('限定截图数量和容量，优先保留最近访问',()=>{
  const cache=conversationThumbnails({entries:2,bytes:200});
  const a=reply('s','r1','a'),b=reply('s','r2','b'),c=reply('t','r1','c');
  for(const message of [a,b])cache.put(message,lookup,preview(message));
  assert.ok(cache.get(a,lookup));
  cache.put(c,lookup,preview(c));
  assert.equal(cache.get(b,lookup),null);
  cache.put(c,lookup,{...preview(c),image:'x'.repeat(101)});
  assert.equal(cache.get(c,lookup).image,preview(c).image);
  cache.clearSession('s');
  assert.equal(cache.get(a,lookup),null);
  assert.ok(cache.get(c,lookup));
  cache.clear();
  assert.equal(cache.get(c,lookup),null);
});
