import assert from 'node:assert/strict';
export function higher(current,target){
 const parts=value=>{
   assert(/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(value),'仅接受三段数字版本');
   return value.split('.').map(BigInt);
 };
 const a=parts(current),b=parts(target);
 const index=b.findIndex((v,i)=>v!==a[i]);
 assert(index>=0&&b[index]>a[index],'目标须为更高版本');
}
export function archiveName(kind,checksum){
 assert(['application','skill'].includes(kind));
 assert(/^sha256:[a-f0-9]{64}$/.test(checksum),'市场摘要无效');
 return kind+'-'+checksum+'.zip';
}
export function rollbackSource(current,receipt){
 assert.equal(current?.instanceId,receipt.instanceId,'安装实例已变化');
 assert.equal(current?.scope.domainId,receipt.domainId,'安装域已变化');
 assert.equal(current?.checksum,receipt.to,'当前内容与回退记录不匹配');
 assert.equal(current?.version,receipt.version,'当前版本与回退记录不匹配');
 higher(receipt.previousVersion,receipt.version);
 return archiveName(receipt.kind,receipt.from);
}
export function compatible(old,next){
 const {manifest,files}=next;
 assert.equal(manifest.id,old.manifest.id);
 assert.equal(manifest.kind,old.manifest.kind);
 assert.equal(manifest.sourceLevel,'private');
 assert.notEqual(manifest.version,old.manifest.version);
 assert.notEqual(manifest.checksum,old.manifest.checksum);
 assert.deepEqual(manifest.inputs,old.manifest.inputs);
 assert.deepEqual(manifest.provides,old.manifest.provides);
 assert.deepEqual([...files.keys()].sort(),[...old.files.keys()].sort());
 if(manifest.kind==='application'){
   const config=JSON.parse(files.get('application.json'));
   const previous=JSON.parse(old.files.get('application.json'));
   for(const key of ['delivery','panelUses','entry','initialOpenEntryIds','allowStandalone'])
     assert.deepEqual(config[key],previous[key]);
   assert.deepEqual(config.declaration.names,previous.declaration.names);
   for(const [name,bytes] of files){
     if(name.endsWith('/panel.json')||name.startsWith('projections/'))
       assert.deepEqual(JSON.parse(bytes),JSON.parse(old.files.get(name)));
   }
 }else{
   assert.equal(manifest.kind,'skill');
   assert.deepEqual(JSON.parse(files.get('ontoplato.json')),JSON.parse(old.files.get('ontoplato.json')));
 }
}

export function verifySkill(binding,domainId,hashes){
 assert.equal(binding.domainId,domainId,'技能交付域不匹配');
 assert.deepEqual(binding.fileHashes,hashes,'技能交付文件不匹配');
}
