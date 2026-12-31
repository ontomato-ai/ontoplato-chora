// Filter only rows already made visible by the platform.
export function searchMaps(rows,query){
 const words=query.toLowerCase().trim().split(/\s+/u).filter(Boolean);
 if(!words.length)return rows;
 return rows.filter(({title})=>{
   const text=title.toLowerCase();
   return words.every(word=>text.includes(word));
 });
}
