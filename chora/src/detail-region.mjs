// Web Mercator XYZ, inclusive edge tiles. One explicit OpenFreeMap download.
export const byteLimit=50_000_000;
export function regionKeys(bounds,min,max){
 if(!Array.isArray(bounds)||bounds.length!==4||!bounds.every(Number.isFinite))throw Error('需要西南东北四个经纬度');
 const [w,s,e,n]=bounds;
 if(!(w>=-180&&w<e&&e<=180&&s>=-85.05112878&&s<n&&n<=85.05112878))throw Error('请在墨卡托范围内选择不跨日界线的区域');
 if(!Number.isInteger(min)||!Number.isInteger(max)||min<0||min>max||max>14)throw Error('请选择 0–14 级');
 const keys=[];
 for(let z=min;z<=max;z++){
   const size=2**z;
   const tile=v=>Math.max(0,Math.min(size-1,Math.floor(v*size)));
   const x=v=>tile((v+180)/360),y=v=>tile((1-Math.asinh(Math.tan(v*Math.PI/180))/Math.PI)/2);
   for(let i=x(w);i<=x(e);i++)for(let j=y(n);j<=y(s);j++){
     if(keys.length>=3000)throw Error('超过 3000 张，请缩小范围');
     keys.push([z,i,j].join('/'));
   }
 }
 return keys;
}
