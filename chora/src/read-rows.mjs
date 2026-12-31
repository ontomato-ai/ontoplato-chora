// Panel queries may use a total only or opaque cursors.
export async function readRows(read) {
  const rows=[], ids=new Set(), cursors=new Set(), size=100;
  let cursor, total;
  for(;;){
    const page=await read(cursor?{size,cursor}:{size:total??size});
    if(page.total!=null){
      if(!Number.isSafeInteger(page.total)||page.total<0||(total!=null&&total!==page.total))throw Error('记录总数变化，请重新读取');
      total=page.total;
    }
    // The installed declarations expose size and cursor, but not page.
    // A full-size read replaces the first page, never appends it.
    if(!cursor&&rows.length){
      if(page.rows.length!==total)throw Error('接口返回的记录不完整，请检查读取上限');
      rows.length=0;ids.clear();
    }
    for(const row of page.rows){
      if(row.primaryKey==null||ids.has(String(row.primaryKey)))throw Error('分页主键缺失或重复，请检查分页参数');
      ids.add(String(row.primaryKey));
      rows.push(row);
    }
    if(total!=null&&rows.length>total)throw Error('分页记录超过总数');
    if(total!=null?rows.length===total:!page.hasMore)return rows;
    cursor=page.nextCursor;
    if(!page.rows.length||(!cursor&&total==null)||cursors.has(cursor))throw Error('分页未能继续，请重新读取');
    if(cursor)cursors.add(cursor);
  }
}
