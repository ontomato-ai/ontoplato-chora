import test from 'node:test';
import assert from 'node:assert/strict';
import {probeGuard} from './probe-guard.mjs';
test('同轮成功探查去重，失败可恢复，不跨来源或运行复用',()=>{
 const key=probeGuard('fields',['a','b'],[]).key;
 const prior=[[{type:'text',text:JSON.stringify({choraProbe:key,sources:[]})}]];
 assert(probeGuard('fields',['b','a','a'],prior).stop);
 assert(!probeGuard('fields',['c'],prior).stop);
 assert(!probeGuard('fields',['a','b'],['报错','{"marker":"ExploreRejected"}']).stop);
 assert(!probeGuard('fields',['a','b'],[]).stop);
 assert(!probeGuard('design',[],prior).stop);
 assert(probeGuard('atlas',[],['{"marker":"ExploreReady"}']).stop);
 assert(!probeGuard('compose',[],prior).stop);
});
test('相同错误方案不再取数，允许一次不同的修正，外壳退出提示不影响计数',()=>{
 const failed=plan=>[{text:JSON.stringify({marker:'ExploreRejected',rejectedPlan:probeGuard('design',[plan],[]).key})+'\nCommand exited with code 1'}];
 assert(probeGuard('design',['a'],[failed('a')]).stop);
 assert(!probeGuard('design',['b'],[failed('a')]).stop);
 assert(probeGuard('design',['c'],[failed('a'),failed('b')]).stop);
 assert(!probeGuard('design',['a'],['{"value":"ExploreReady"}']).stop);
});
