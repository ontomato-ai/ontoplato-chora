import {fromArrayBuffer} from 'geotiff';
import {rasterGrid} from './resources.mjs';

// 只接收地理参考和量纲明确的数值栅格，不从显示颜色猜测原始值。
export async function readGeoTiff(buffer){
  if(!(buffer instanceof ArrayBuffer)||buffer.byteLength>2_000_000)throw Error('请选择 2 MB 以内的 GeoTIFF');
  let image;
  try{image=await (await fromArrayBuffer(buffer)).getImage()}
  catch(cause){throw Error('无法解析 GeoTIFF，请检查文件头与地理参考',{cause})}
  const d=image.getFileDirectory(),keys=image.getGeoKeys(),tie=d.ModelTiepoint,scale=d.ModelPixelScale;
  const width=image.getWidth(),height=image.getHeight(),count=image.getSamplesPerPixel();
  if(!width||!height||width*height>16384||!count||count>16)throw Error('请裁剪至 16384 格、16 个波段以内');
  if(keys?.GeographicTypeGeoKey!==4326||keys.GTModelTypeGeoKey!==2||keys.GTRasterTypeGeoKey!==1||keys.ProjectedCSTypeGeoKey||
    d.ModelTransformation||tie?.length!==6||tie[0]!==0||tie[1]!==0||!(scale?.[0]>0&&scale[1]>0))throw Error('需要北向上、按像元面积定位的 EPSG:4326 栅格');
  if(d.PhotometricInterpretation!==1||d.ColorMap||d.ExtraSamples?.some(v=>v!==0))throw Error('请选择数值波段，不支持彩色影像或透明度通道');
  const offsets=d.TileOffsets??d.StripOffsets,lengths=d.TileByteCounts??d.StripByteCounts;
  if(!offsets?.length||lengths?.length!==offsets.length||offsets.some((offset,i)=>!lengths[i]||offset+lengths[i]>buffer.byteLength))throw Error('像元数据不完整');
  const raw=d.GDAL_NODATA?.replace(/\0+$/,'').trim();
  const nan=/^nan$/i.test(raw),nodata=nan?null:Number(raw);
  if(!raw||!nan&&!Number.isFinite(nodata))throw Error('请明确标注无数据值');
  const bands=Array.from({length:count},(_,i)=>{
    const meta=image.getGDALMetadata(i);
    if(!meta?.DESCRIPTION?.trim()||!meta.UNITTYPE?.trim())throw Error('第 '+(i+1)+' 波段缺少名称或单位');
    if(meta.SCALE!==undefined||meta.OFFSET!==undefined)throw Error('请先将缩放和偏移换算为实际数值');
    const missing=!nan&&image.getSampleFormat(i)===3&&d.BitsPerSample[i]===32?Math.fround(nodata):nodata;
    return {name:meta.DESCRIPTION,unit:meta.UNITTYPE,nodata:missing};
  });
  let values;
  try{values=await image.readRasters()}
  catch(cause){throw Error('数值读取失败，请检查数据类型、压缩和文件完整性',{cause})}
  for(const [i,band] of bands.entries()){
    const data=values[i];
    if(data?.length!==width*height)throw Error('波段数据不完整');
    band.values=Array.from({length:height},(_,y)=>Array.from(data.subarray(y*width,(y+1)*width),v=>nan&&Number.isNaN(v)?null:v));
  }
  return rasterGrid({crs:'EPSG:4326',bounds:image.getBoundingBox(),bands});
}
