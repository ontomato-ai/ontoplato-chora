// A dedicated, insert-only inbox receives one complete JSON array per statement.
// Never build identifiers from a submitted row or from a user's question.
function name(value){
  if(typeof value!=='string'||!(/^[a-z][a-z0-9_]{0,62}$/).test(value))throw Error('invalid SQL name');
  return '"'+value+'"';
}

export function snapshotInbox({target,inbox,key,stamp,limit,columns}){
  const table='public.'+name(target),input='public.'+name(inbox);
  const pk=name(key),time=name(stamp),fn='public.'+name(inbox+'_commit');
  if(target===inbox||key===stamp||!Number.isSafeInteger(limit)||limit<1||
     !Array.isArray(columns)||!columns.includes(key)||!columns.includes(stamp)||
     new Set(columns).size!==columns.length)throw Error('invalid snapshot contract');
  const names=columns.map(name).join(',');
  const keys=columns.map(c=>"'"+c+"'").join(',');
  const install=`BEGIN;
SET LOCAL lock_timeout='3s';
CREATE TABLE ${input} (id text PRIMARY KEY, payload text NOT NULL);
REVOKE ALL ON ${input} FROM PUBLIC;
CREATE FUNCTION ${fn}() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER
SET search_path=pg_catalog SET row_security=off AS $commit$
DECLARE
  batch jsonb := NEW.payload::jsonb;
  seen integer;
BEGIN
  IF jsonb_typeof(batch) IS DISTINCT FROM 'array' OR jsonb_array_length(batch) NOT BETWEEN 1 AND ${limit}
     OR NEW.id IS NULL OR NEW.id !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}[.][0-9]{3}Z$'
     OR NEW.id::timestamptz > clock_timestamp()
  THEN RAISE EXCEPTION 'invalid batch'; END IF;
  IF EXISTS (SELECT FROM jsonb_array_elements(batch) AS a(r)
    WHERE jsonb_typeof(r) <> 'object' OR NOT (r ?& ARRAY[${keys}])
       OR (r - ARRAY[${keys}]) <> '{}'::jsonb
       OR r->>'${stamp}' IS DISTINCT FROM NEW.id OR nullif(btrim(r->>'${key}'),'') IS NULL)
     OR (SELECT count(DISTINCT r->>'${key}') FROM jsonb_array_elements(batch) AS a(r)) <> jsonb_array_length(batch)
  THEN RAISE EXCEPTION 'incomplete batch'; END IF;
  LOCK TABLE ${table} IN SHARE ROW EXCLUSIVE MODE NOWAIT;
  IF EXISTS (SELECT FROM ${table} WHERE ${time} IS NULL OR ${time}::timestamptz >= NEW.id::timestamptz)
  THEN RAISE EXCEPTION 'stale batch'; END IF;
  DELETE FROM ${table};
  INSERT INTO ${table} (${names})
    SELECT ${names} FROM jsonb_populate_recordset(NULL::${table},batch);
  GET DIAGNOSTICS seen = ROW_COUNT;
  IF seen <> jsonb_array_length(batch) OR (SELECT count(*) FROM ${table}) <> seen
     OR EXISTS (SELECT FROM ${table} WHERE ${time} IS DISTINCT FROM NEW.id OR ${pk} IS NULL)
  THEN RAISE EXCEPTION 'snapshot mismatch'; END IF;
  RETURN NULL;
END
$commit$;
REVOKE ALL ON FUNCTION ${fn}() FROM PUBLIC;
CREATE TRIGGER apply_snapshot BEFORE INSERT ON ${input} FOR EACH ROW EXECUTE FUNCTION ${fn}();
COMMIT;`;
  const rollback=`BEGIN;
SET LOCAL lock_timeout='3s';
LOCK TABLE ${input} IN ACCESS EXCLUSIVE MODE;
DO $guard$ BEGIN
 IF EXISTS (SELECT FROM ${input}) THEN RAISE EXCEPTION 'nonempty inbox'; END IF;
END $guard$;
DROP TABLE ${input};
DROP FUNCTION ${fn}();
COMMIT;`;
  return {install,rollback};
}
