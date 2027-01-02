import {readFile} from 'node:fs/promises';
import {gzipSync} from 'node:zlib';

// Only immutable bundled data. Keep the regular JSON exports and the original
// worker bytes. Neither private tiles nor application data pass this boundary.
export const compactAssets={name:'workspace-static-data',setup(builder){
 builder.onLoad({filter:/[/\\](explore-areas|national)\.json$/},async({path})=>{
   const packed=gzipSync(await readFile(path),{level:9}).toString('base64');
   return {loader:'js',resolveDir:builder.initialOptions.absWorkingDir,contents:`
     import {unpackAsset} from './applications/chora/unpack-asset.mjs';
     export default JSON.parse(new TextDecoder().decode(unpackAsset('${packed}')));
   `};
 });
}};
