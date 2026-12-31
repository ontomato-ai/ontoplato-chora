import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {delta} from './model.mjs';
const recheck=await readFile(new URL('recheck.sql',import.meta.url),'utf8');
const quote=v=>typeof v==='string'?"'"+v.replaceAll("'","''")+"'":String(v);
const schema='chora_demo_retail',table=name=>schema+'.'+name;
const label='sample-domain / retail demo v1 / 2026-12-14';
const tables=delta.classList.map(table);
const sqlType={double:'double precision',varchar:'varchar(128)',int:'integer',text:'text'};
const start="BEGIN;\nSET LOCAL search_path=pg_catalog;\nSET LOCAL standard_conforming_strings=on;\nSET LOCAL lock_timeout='5s';\nSET LOCAL statement_timeout='90s';\n";
function canonical(v,type){
 if(type==='double'){
  const b=Buffer.alloc(8);b.writeDoubleBE(v);return b.toString('hex');
 }
 assert(!/[\x1e\x1f]/.test(String(v)));return v;
}

export async function generateSQL(folder,data){
  const audit=[start.replace('BEGIN;','BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;')];
  const seed=['-- 仅在 sample-domain 业务库执行，要求新建独立 schema，遇同名对象自动中止。',start,'CREATE SCHEMA '+schema+';','COMMENT ON SCHEMA '+schema+' IS '+quote(label)+';'];
  const rollback=['-- 仅卸载本批物理数据。请先备份并确认当前连接。对象冲突、数据变动或下游依赖将导致整笔回滚。',start,'LOCK TABLE '+tables.join(', ')+' IN ACCESS EXCLUSIVE MODE;'];
  const check=['DO $guard$','BEGIN',"IF obj_description('"+schema+"'::regnamespace, 'pg_namespace') IS DISTINCT FROM "+quote(label)+" THEN RAISE EXCEPTION '安装版本不匹配，已取消'; END IF;"];
  const countSQL=[];
  for(const {attrs,name,showName} of delta.classDefs){
   const rows=data[name],cols=attrs.map(a=>a.name),to=table(name);
   const fields=attrs.map(a=>{
    const fk=Object.values(delta.relationshipDefs).find(k=>k.fromClass===name&&k.fromField===a.name);
    const range={longitude:' BETWEEN -180 AND 180',latitude:' BETWEEN -90 AND 90',rent_month:' >= 0',demand_day:' >= 0',feasible:' IN (0,1)',covered_base:' IN (0,1)',demand_pct:' BETWEEN 0 AND 100',area_pct:' BETWEEN 0 AND 100'}[a.name];
    return a.name+' '+sqlType[a.type]+(a.primaryKey?' PRIMARY KEY':' NOT NULL')+(fk?' REFERENCES '+table(fk.toClass)+'('+fk.toField+')':'')+(range?' CHECK ('+a.name+range+')':'');
   });
   if(name==='retail_plan_site')fields.push('UNIQUE (plan_id,candidate_id)');
   if(name==='retail_plan')fields.push('UNIQUE (radius_m,site_codes)');
   seed.push('CREATE TABLE '+to+' (\n  '+fields.join(',\n  ')+'\n);','COMMENT ON TABLE '+to+' IS '+quote(showName+' · 望京模拟数据 v1')+';');
   for(const a of attrs)seed.push('COMMENT ON COLUMN '+to+'.'+a.name+' IS '+quote(a.showName+' / '+a.desc)+';');
   seed.push('INSERT INTO '+to+' ('+cols.join(',')+') VALUES\n'+rows.map(r=>'('+cols.map(c=>quote(r[c])).join(',')+')').join(',\n')+';');
   const columnTypes=attrs.map(a=>a.name+":"+sqlType[a.type].replace("varchar","character varying"));
   const actual="SELECT array_agg(attname::text || ':' || format_type(atttypid,atttypmod) ORDER BY attnum) FROM pg_attribute WHERE attrelid="+quote(to)+"::regclass AND attnum>0 AND NOT attisdropped";
   check.push("IF ("+actual+") IS DISTINCT FROM ARRAY["+columnTypes.map(quote).join(",")+"]::text[] THEN RAISE EXCEPTION '"+name+" 列结构已变化，操作已终止'; END IF;");
   const expected=rows.toSorted((a,b)=>Buffer.compare(Buffer.from(a.id),Buffer.from(b.id))).map(r=>attrs.map(a=>canonical(r[a.name],a.type)).join('\x1f')).join('\x1e');
   const hash=createHash('sha256').update(expected,'utf8').digest('hex');
   const colsHash=attrs.map(a=>a.type==='double'?"encode(float8send("+a.name+"),'hex')":a.name+'::text');
   const expr="encode(sha256(convert_to(string_agg(concat_ws(chr(31),"+colsHash.join(',')+"),chr(30) ORDER BY id COLLATE \"C\"),'UTF8')),'hex')";
   check.push("IF (SELECT count(*)<>"+rows.length+" OR "+expr+" IS DISTINCT FROM '"+hash+"' FROM "+to+") THEN RAISE EXCEPTION '"+name+" 行数或数据已变化，操作已终止'; END IF;");
   countSQL.push("SELECT '"+name+"' AS object_type, count(*) AS actual, "+rows.length+' AS expected FROM '+to);
  }
  check.push('END','$guard$;');
  const listing=countSQL.join('\nUNION ALL\n')+';';
  const leaders="SELECT radius_m, site_codes, rent_month,gain_day,covered_day,blind_day,round(demand_pct::numeric,2) AS pct, round(blind_km2::numeric,3) AS gap_km2 FROM "+table('retail_plan')+" WHERE rank_no=1 ORDER BY radius_m;";
  const scripts=[
   ['01_create_and_seed.sql',[...seed,...check,recheck,listing,leaders,'COMMIT;']],
   ['02_verify.sql',[...audit,...check,recheck,listing,leaders,'COMMIT;']],
   ['03_rollback.sql',[...rollback,...check,...tables.toReversed().map(t=>'DROP TABLE '+t+' RESTRICT;'),'DROP SCHEMA '+schema+' RESTRICT;','COMMIT;']],
  ];
  await Promise.all(scripts.map(([k,s])=>writeFile(join(folder,k),s.join('\n')+'\n')));
}
