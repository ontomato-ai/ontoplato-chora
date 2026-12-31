// Adapt the pinned Kepler release's hard-coded tile form labels at bundle time.
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
const locale=fileURLToPath(new URL('./locale.mjs',import.meta.url));
const labels={
 'Vector Tile':'矢量瓦片','Raster Tile':'栅格瓦片','3D Tile':'三维瓦片','Bitmap':'位图','WMS':'WMS 服务','Zarr':'Zarr 数据',
 'Datasets':'数据集','Name':'名称','Name your tileset':'输入瓦片集名称','Tileset URL':'瓦片地址','Tileset metadata URL':'元数据地址','Tileset metadata':'瓦片集元数据',
 'Requires {x}, {y}, {z} placeholders in URL or .pmtile extension.':'地址须包含 {z}、{x}、{y}，也可使用 .pmtiles 文件。',
 'Optional, but recommended. Supports json, txt':'可选，推荐填写。支持 JSON 或 TXT。',
 'Raster tile servers':'栅格瓦片服务','Raster tile servers (separated by commas)':'栅格瓦片服务地址（用逗号分隔）',
 'Supports raster .pmtiles, COG URLs (including extensionless endpoints), STAC Items and Collections.':'支持栅格 PMTiles、COG 地址及 STAC 条目或集合。',
 'Raster tile server URLs for Cloud Optimized GeoTIFF tilesets and elevation.':'用于云优化 GeoTIFF 与高程数据的栅格瓦片服务地址。',
 'Name your 3D tileset':'输入三维瓦片集名称','Enter 3D Tiles URL (tileset.json)':'输入 tileset.json 地址','Access Token (if needed)':'访问令牌（如需）','Enter access token':'输入访问令牌',
 'URL to a 3D Tiles tileset.json, Google 3D Tiles, or Cesium Ion asset.':'填写三维瓦片 tileset.json、Google 3D Tiles 或 Cesium Ion 资源地址。',
 'Name your WMS layer':'输入 WMS 图层名称','WMS URL':'WMS 服务地址','Enter WMS URL':'输入 WMS 服务地址','Provide a valid WMS service URL.':'请输入可访问的 WMS 服务地址。',
 'Name your Zarr layer':'输入 Zarr 图层名称','Zarr store URL':'Zarr 存储地址','Enter Zarr store URL':'输入 Zarr 存储地址','Provide a Zarr store with a GeoZarr or CF-conventions spatial grid.':'填写包含 GeoZarr 或 CF 空间网格的存储地址。'
};
export const importFormPlugin={name:'kepler-tile-labels',setup(build){
 build.onLoad({filter:/@kepler\.gl\/components\/dist\/esm\/.*\/(?:load-tileset|tileset-[\w-]+-form|dataset-section)\.js$/},async args=>{
 let source=await readFile(args.path,'utf8');
 for(const [en,zh] of Object.entries(labels)){
 const expr='t('+JSON.stringify(zh)+','+JSON.stringify(en)+')';
 for(const q of ["'",'"'])source=source.split(q+en+q).join(expr);
 }
 return {contents:'import {t} from '+JSON.stringify(locale)+';\n'+source,loader:'js'};
 });
}};
