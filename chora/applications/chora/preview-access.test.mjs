import test from 'node:test';
import assert from 'node:assert/strict';
import {unrestricted,sourceTypes} from './preview-access.mjs';

test('a preview cannot assume full access from a role, partial fields or mandatory row restrictions',()=>{
 assert.equal(unrestricted({fullData:true,requiredRowPermissions:{}}),true);
 for(const grant of [null,{}, {fullData:true},{fullData:'true',requiredRowPermissions:{}},
   {fullData:true,requiredRowPermissions:[]},{fullData:false,requiredRowPermissions:{}},
   {fullData:true,requiredRowPermissions:{stops:{operator:'and'}}}]){
   assert.equal(unrestricted(grant),false);
 }
});
test('metadata check includes related, historical and extended draft sources',()=>{
 const config=[{type:'stops',join:{type:'routes'},widgets:[{config:{history:'changes'}}]}];
 const plan={sources:[{type:'lines',kind:'ontology'}],choraLayers:[{type:'stops'}]};
 assert.deepEqual(sourceTypes(config,plan),['stops','routes','changes','lines']);
 assert.throws(()=>sourceTypes(config,{sources:[{kind:'unknown'}]}));
 assert.throws(()=>sourceTypes([],{}));
});
