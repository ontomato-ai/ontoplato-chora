// Only a platform-hosted Chora package may serve its own public sample.
export function sampleAsset(request, moduleUrl, origin, ranges) {
  const module = new URL(moduleUrl);
  if(module.origin!==origin || !/^\/apps-sdk\/component-packages\/chora\/[a-f0-9]{64}\/dist\/multi\.mjs$/.test(module.pathname))return request;
  const tile=new URL(request,origin);
  const match=/^\/chora-tiles\/sample\/(\d+)\/(\d+)\/(\d+)\.(mvt|png)$/.exec(tile.pathname);
  if(tile.origin!==origin||!match)return request;
  const [,level,col,row,format]=match;
  const z=Number(level),x=Number(col),y=Number(row);
  if(!ranges[z]||x>=2**z||y>=2**z)return request;
  const [left,right,top,bottom]=ranges[z];
  const name=x<left||x>right||y<top||y>bottom?'empty':z+'/'+x+'/'+y;
  return new URL('./sample-xyz/'+name+'.'+format,module).href;
}
