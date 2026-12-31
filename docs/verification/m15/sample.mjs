// Synthetic WGS84 point samples. Only connects to the M1.5 database container.
import {execFileSync} from 'node:child_process';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {domain,lab,password,post,dq} from './local.mjs';
const side=process.argv[2];
const {api}=await domain(side);
const db='sample15b'+side;
function sql(database,statement){
 try{
   return execFileSync('docker',['--context','colima-chora-m15','compose','exec','-T','postgres','psql','-XAt','-v','ON_ERROR_STOP=1','-U','ontoplato','-d',database],
    {cwd:join(lab,'deploy'),input:statement,stdio:['pipe','pipe','pipe'],encoding:'utf8',timeout:30000}).trim();
 }catch{throw Error('本地样本数据库操作失败，请核对专用实例、数据库和业务表状态。')}
}
if(!sql('ontoplato',"SELECT 1 FROM pg_roles WHERE rolname='"+db+"'")){
 sql('ontoplato',"CREATE ROLE "+db+" LOGIN PASSWORD '"+password(db)+"'");
}
if(!sql('ontoplato',"SELECT 1 FROM pg_database WHERE datname='"+db+"'")){
 sql('ontoplato','CREATE DATABASE '+db+' OWNER '+db);
}
const connection={type:'postgresql',url:'jdbc:postgresql://postgres:5432/'+db,user:db,password:password(db)};
const call=(path,body)=>api(dq+'/'+path,body?post(body):undefined);
const type='m15site',label='模拟监测站';
const config=(await call('businessConfig/getConfig')).data;
if(config.dataAdapter!=='postgresql'||config.dataAdapterConnections?.postgresql?.url!==connection.url){
 const test=(await call('businessConfig/testDataAdapter',connection)).data;
 assert.equal(test.kind,'catalog');
 console.log('connection',test.sandboxCapability?.status);
 await call('businessConfig/useDataAdapter',connection);
}
const schema=async()=>(await call('admin/getSchema')).data.classDefs.find(c=>c.name===type);
const change=(op,values)=>call('ontology/model/'+op,{className:type,...values});
if(!await schema())await change('object-type/create',{showName:label,classDesc:label,primaryKeyName:'id'});
for(const [name,showName,kind] of [['id','编号','varchar'],['name','站名','varchar'],['lon','经度','double'],['lat','纬度','double'],['amount','观测值','double']]){
 const attr=(await schema()).attrs.find(a=>a.name===name);
 if(attr?.showName===showName)continue;
 const field={name,showName,attrDesc:showName,enable:true,businessKey:false,primaryKey:name==='id'};
 if(attr)await change('attribute/update',field);
 else await change('attribute/create',{...field,type:kind});
}
sql(db,'SET ROLE '+db+'; CREATE TABLE IF NOT EXISTS m15site(id varchar PRIMARY KEY,name varchar,lon double precision,lat double precision,amount double precision)');
const table=sql(db,"SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_name='m15site'");
assert.equal(table,type);
const rows=['east','clean'].includes(side)?"('E1','东一',116.39,39.91,7),('E2','东二',116.43,39.94,15),('E3','东三',116.35,39.88,11)":
 "('W1','西一',104.06,30.67,13),('W2','西二',104.12,30.73,18)";
if(sql(db,'SELECT count(*) FROM m15site')==='0')sql(db,'INSERT INTO m15site(id,name,lon,lat,amount) VALUES '+rows);
const result=await call('data/getWholeClassDataByPage',{classname:type,pagenum:1,pagecount:50});
assert.deepEqual(result.data.map(row=>row.id).sort(),['east','clean'].includes(side)?['E1','E2','E3']:['W1','W2']);
console.log('sample',side,result.data.length);
