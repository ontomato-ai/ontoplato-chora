// A stable per-domain ID keeps installation and runtime bound to the same assistant.
export async function mapAgentId(domainId,legacy=false){
  if(typeof domainId!=='string'||!domainId)throw Error('Missing domain ID');
  const bytes=new TextEncoder().encode((legacy?'local-carto-lab':'chora')+'/map-intent/v1/'+domainId);
  const digest=await crypto.subtle.digest('SHA-256',bytes);
  const hash=Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('');
  return [hash.slice(0,8),hash.slice(8,12),'4'+hash.slice(13,16),'8'+hash.slice(17,20),hash.slice(20,32)].join('-');
}
