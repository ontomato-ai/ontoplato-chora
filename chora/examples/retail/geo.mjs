// 坐标来源 https://zh.wikipedia.org/wiki/望京站_(地铁)
// WGS84 望京站 (地铁) 公开位置，仅用作模拟框中心
export const origin=[116.4629361,39.9974667];
export const earthRadius=6371008.8, rad=Math.PI/180;
const fix=v=>Number(v.toFixed(7));
export const coord=(x,y)=>[fix(origin[0]+x/earthRadius/rad/Math.cos(origin[1]*rad)),fix(origin[1]+y/earthRadius/rad)];
export const sw=coord(-2400,-1800),ne=coord(2400,1800);
