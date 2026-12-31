import {DatabaseSync} from 'node:sqlite';

export function openFeed(path,historyMs){
  if(!Number.isSafeInteger(historyMs)||historyMs<=0)throw Error('invalid-history-period');
  const db=new DatabaseSync(path,{timeout:2000});
  db.exec(`PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS latest(id INTEGER PRIMARY KEY CHECK(id=1),stamp INTEGER, body TEXT);
    CREATE TABLE IF NOT EXISTS history(bucket INTEGER PRIMARY KEY,stamp INTEGER,body TEXT);
    CREATE TABLE IF NOT EXISTS settings(id INTEGER PRIMARY KEY,period INTEGER);`);
  db.prepare('INSERT OR IGNORE INTO settings VALUES (1,?)').run(historyMs);
  if(db.prepare('SELECT period FROM settings WHERE id=1').get().period!==historyMs){
    db.close();throw Error('history-period-changed');
  }
  const last=db.prepare('SELECT stamp FROM latest WHERE id=1');
  const replace=db.prepare('INSERT OR REPLACE INTO latest VALUES(1,?,?)');
  const save=db.prepare('INSERT OR IGNORE INTO history VALUES(?,?,?)');
  function commit({time,rows},now){
    if(!Number.isSafeInteger(time)||time<=0||time>now||!Array.isArray(rows)||!rows.length)
      throw Error('invalid-snapshot');
    const text=JSON.stringify(rows);
    db.exec('BEGIN IMMEDIATE');
    try{
      const previous=last.get()?.stamp;
      if(previous>=time){
        db.exec('ROLLBACK');
        return {state:previous===time?'unchanged':'older',stamp:previous};
      }
      replace.run(time,text);
      const bucket=Math.floor(time/historyMs);
      const archived=save.run(bucket,time,text).changes;
      db.exec('COMMIT');
      return {state:'updated',stamp:time,archived,count:rows.length,
        missed:previous?Math.max(0,bucket-Math.floor(previous/historyMs)-1):0};
    }catch(error){db.exec('ROLLBACK');throw error}
  }
  return {commit,close:()=>db.close()};
}
