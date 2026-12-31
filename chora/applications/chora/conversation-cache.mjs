// Only successful JPEGs are retained within this mounted, authenticated workbench.
export function conversationThumbnails({entries=24,bytes=24*1024*1024}={}){
  const cache=new Map();
  let used=0;
  const key=message=>JSON.stringify([message.sessionId,message.runId,message.messageId]);
  function remove(id){
    const item=cache.get(id);
    if(!item)return;
    used-=item.preview.image.length*2;
    cache.delete(id);
  }
  function accepts(message,candidate,preview){
    return !!candidate&&typeof message.messageId==='string'&&!!message.messageId&&
      preview.ref.startsWith(message.sessionId+'.'+message.runId+'.')&&
      (!candidate.ref||candidate.ref===preview.ref)&&
      (!candidate.suffix||candidate.suffix===preview.ref.split('.')[2]);
  }
  return {
    get(message,candidate){
      const id=key(message),item=cache.get(id);
      if(!item||!accepts(message,candidate,item.preview))return null;
      cache.delete(id);
      cache.set(id,item);
      return item.preview;
    },
    put(message,candidate,preview){
      if(!preview?.image||!accepts(message,candidate,preview))return;
      const cost=preview.image.length*2;
      if(cost>bytes)return;
      const id=key(message);
      remove(id);
      cache.set(id,{session:message.sessionId,preview});
      used+=cost;
      while(cache.size>entries||used>bytes)remove(cache.keys().next().value);
    },
    clearSession(session){
      for(const [id,item] of cache)if(item.session===session)remove(id);
    },
    clear(){cache.clear();used=0}
  };
}
