import assert from 'node:assert/strict';
import test from 'node:test';
import {parse} from 'acorn';
import {consolidateStaticImports} from './static-imports.mjs';

test('consolidates named imports without losing aliases, ordering, or live bindings',async()=>{
  const dependency='data:text/javascript,export let n=1;export const update=()=>n++';
  const source=[
    'import {n as before} from '+JSON.stringify(dependency)+';',
    'import "data:text/javascript,export {};";',
    'import {n as after,update} from '+JSON.stringify(dependency)+';',
    'export const observed=()=>[before,update(),after];'
  ].join('\n');
  const bundled=consolidateStaticImports(source);
  const imports=parse(bundled,{ecmaVersion:'latest',sourceType:'module'}).body
    .filter(node=>node.type==='ImportDeclaration');
  assert.deepEqual(imports.map(node=>node.source.value),[dependency,'data:text/javascript,export {};']);
  const {observed}=await import('data:text/javascript,'+encodeURIComponent(bundled));
  assert.deepEqual(observed(),[1,1,2]);
});

test('preserves namespace, default, attributed, and dynamic imports',()=>{
  const source='import all from "a"; import * as b from "b"; import {v} from "c" with {type:"json"}; import("a");';
  assert.equal(consolidateStaticImports(source),source);
});
