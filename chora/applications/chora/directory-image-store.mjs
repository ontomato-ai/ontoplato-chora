import {hasSessionFile} from './session-sync.mjs';
export const layoutVersion=3;
export const completeImage=item=>isScreenshot(item)&&item.layoutVersion>=layoutVersion;
export const isScreenshot=item=>item?.image?.startsWith('data:image/jpeg;');
const root='chora-directory-images-v1';
const fileLimit=512*1024;
const validRef=/^(?:draft|live|board)-[a-f0-9]{32}$/;
const filePath=ref=>root+'/'+ref+'.json';
const revisionNumber=value=>Number.isSafeInteger(value)&&value>0;
const missing=error=>error.status===404;
const validImage=(ref,item)=>validRef.test(ref)&&item?.ref===ref&&revisionNumber(item.revision)&&
  typeof item.label==='string'&&item.label.length<200&&typeof item.image==='string'&&
  item.image.length<fileLimit&&/^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/]+=*$/.test(item.image);

export function directoryImageStore(files){
  // Coalesce concurrent card reads, never reuse a listing after the read.
  let pages;
  async function exists(ref){
    const batch=pages??=new Map();
    try{return await hasSessionFile(files,filePath(ref),batch)}
    finally{if(batch===pages)pages=null}
  }
  async function read(ref){
    if(!await exists(ref))return {};
    try{
      const {data,metadata}=await files.readFile(filePath(ref));
      if(metadata.mime!=='application/json'||data.size>fileLimit)return {metadata};
      const item=await data.text().then(text=>{
        try{return JSON.parse(text)}catch{return null}
      });
      return {metadata,item:validImage(ref,item)?item:null};
    }catch(error){
      if(missing(error))return {};
      throw error;
    }
  }
  return {
    async get(ref,revision){
      if(!files||!validRef.test(ref)||!revisionNumber(revision))return null;
      const {item}=await read(ref);
      return item?.revision===revision?item:null;
    },
    async put(ref,image){
      const candidate={...image,ref};
      if(!files||!validImage(ref,candidate))return image;
      const payload=JSON.stringify(candidate);
      if(new Blob([payload]).size>fileLimit)return image;
      for(let attempt=0;attempt<2;attempt++){
        const {item,metadata}=await read(ref);
        // A rendered map may replace the geometry-only PNG at the same revision.
        const quality=value=>isScreenshot(value)?Math.max(1,Number(value.layoutVersion)||1):0;
        if(item?.revision===candidate.revision&&quality(item)>=quality(candidate))return item;
        if(item?.revision>candidate.revision)return image;
        const condition=metadata?{ifMatch:metadata.revision}:{ifNoneMatch:'*'};
        try{
          await files.writeFile(filePath(ref),payload,condition);
          return candidate;
        }catch(error){
          if(error.status!==412||attempt===1)throw error;
        }
      }
    },
    async remove(ref){
      if(!files||!validRef.test(ref))return;
      try{if(await exists(ref))await files.remove(filePath(ref))}
      catch(error){if(!missing(error))throw error}
    }
  };
}
