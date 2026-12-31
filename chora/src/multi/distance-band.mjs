// Distances must be measured in metres by the source. No inference from coordinates.
export function checkBand(layer,labels){
 const band=layer.distanceBand;
 if(band===undefined)return;
 if(!band||layer.type!=='Point'||layer.where!==undefined||layer.equals!==undefined||
    Object.keys(band).sort().join(',')!=='field,inside,meters'||typeof band.field!=='string'||
    !Object.hasOwn(labels??{},band.field)||!Number.isFinite(band.meters)||band.meters<=0||
    typeof band.inside!=='boolean')throw Error('距离分组需要点图层、可读距离列、正米数和明确的内外范围。');
}
export function insideBand(band,row){
 const value=row[band.field];
 if(!Number.isFinite(value)||value<0)throw Error('距离缺失或无效，无法核实覆盖范围。');
 return (value<=band.meters)===band.inside;
}
