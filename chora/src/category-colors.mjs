import {Bold,Prism,Safe} from '../vendor/cartocolor/carto.mjs';
export const palettes={Bold,Prism,Safe};
export function categoryColors(values,palette='Bold'){
  const categories=[...new Set(values.filter(Boolean))].sort();
  const scale=palettes[palette],max=Math.max(...Object.keys(scale).map(Number).filter(Number.isFinite));
  const colors=scale[Math.min(max,Math.max(3,categories.length))];
  // CARTO's categorical arrays reserve the last color for other values.
  return new Map(categories.map((value,i)=>[value,colors[Math.min(i,colors.length-1)]]));
}
