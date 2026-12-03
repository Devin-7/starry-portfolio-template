import {Zip,ZipPassThrough,unzipSync,strFromU8,strToU8} from 'fflate';
import {asset} from './assets';
import {safeWebsite,validCatalog,type StoredProject,type Media} from './projects';
const types:Record<string,string>={jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp',gif:'image/gif',avif:'image/avif',mp4:'video/mp4',webm:'video/webm'};
const extension=(name:string)=>name.split('.').pop()?.toLowerCase()||'';
export const mediaType=(file:File)=>types[extension(file.name)]||'';
function newMedia(file:File):Media{return {id:crypto.randomUUID(),name:file.name,type:mediaType(file),blob:file};}
async function videoInfo(media:Media):Promise<{duration:string;cover?:Media}>{
  const video=document.createElement('video'),url=URL.createObjectURL(media.blob!);video.muted=true;video.playsInline=true;video.preload='metadata';
  try{
    await new Promise<void>((resolve,reject)=>{const timeout=setTimeout(()=>reject(new Error('metadata timeout')),8000);video.onloadedmetadata=()=>{clearTimeout(timeout);resolve();};video.onerror=()=>{clearTimeout(timeout);reject(new Error('unsupported video'));};video.src=url;});
    const seconds=Math.round(video.duration),duration=Number.isFinite(seconds)?`${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')}`:'';
    try{
      await new Promise<void>((resolve,reject)=>{const timeout=setTimeout(()=>reject(new Error('thumbnail timeout')),5000);video.onseeked=()=>{clearTimeout(timeout);resolve();};video.currentTime=Math.min(.2,video.duration/2);});
      const canvas=document.createElement('canvas');canvas.width=640;canvas.height=Math.max(1,Math.round(640*video.videoHeight/video.videoWidth));canvas.getContext('2d')!.drawImage(video,0,0,canvas.width,canvas.height);
      const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/jpeg',.85));
      return {duration,cover:blob?{id:crypto.randomUUID(),name:'自动封面.jpg',type:'image/jpeg',blob}:undefined};
    }catch{return {duration};}
  }catch{return {duration:''};}
  finally{video.removeAttribute('src');video.load();URL.revokeObjectURL(url);}
}
export async function importFiles(files:File[],folders:boolean,onProgress:(message:string)=>void){
  const groups=new Map<string,File[]>();let skipped=0;
  for(const file of files){
    if(!mediaType(file)&&!(folders&&file.name==='project.json')){skipped++;continue;}
    const parts=file.webkitRelativePath?.split('/')||[];
    const key=folders?(parts.length>2?parts[1]:parts[0]||'项目'):crypto.randomUUID();
    groups.set(key,[...(groups.get(key)||[]),file]);
  }
  const result:StoredProject[]=[];
  for(const [key,group] of groups){
    const usable=group.filter(mediaType);if(!usable.length)continue;
    onProgress(`正在导入 ${result.length+1} / ${groups.size}`);
    const config=group.find(f=>f.name==='project.json');const data=config?JSON.parse(await config.text()):{};
    if(!data||typeof data!=='object'||Array.isArray(data))throw new Error('project.json 须为 JSON 对象');
    const media=usable.map(newMedia),video=media.find(m=>m.type.startsWith('video/'));
    let cover=media.find(m=>m.type.startsWith('image/')&&/cover|poster|封面/i.test(m.name))||media.find(m=>m.type.startsWith('image/'));
    let duration='';if(video){const info=await videoInfo(video);duration=info.duration;if(!cover&&info.cover){cover=info.cover;media.push(cover);}}
    const name=typeof data.title==='string'?data.title:(folders?key:usable[0].name.replace(/\.[^.]+$/,''));
    result.push({id:crypto.randomUUID(),name:name.trim()||'未命名作品',description:typeof data.description==='string'?data.description:'',website:safeWebsite(typeof data.website==='string'?data.website:''),type:video?'影像作品':'视觉作品',duration,order:result.length,media,coverId:cover?.id||'',videoId:video?.id||''});
    await new Promise(resolve=>setTimeout(resolve,0));
  }
  if(!result.length)throw new Error('没有可导入的素材，请选择 JPG、PNG、WebP、GIF、AVIF、MP4 或 WebM 文件');
  return {projects:result,skipped};
}
export async function exportLibrary(projects:StoredProject[],onProgress:(message:string)=>void){
  const chunks:Uint8Array[]=[];
  let failure:Error|undefined,finish!:()=>void;
  const ready=new Promise<void>(resolve=>{finish=resolve;});
  const zip=new Zip((error,data,final)=>{if(error){failure=error;finish();return;}chunks.push(data);if(final)finish();});
  const catalog:StoredProject[]=[];let total=0;
  for(const [i,p] of projects.entries()){
    onProgress(`正在打包 ${i+1} / ${projects.length}`);
    const media:Media[]=[];
    for(const m of p.media){
      let blob=m.blob;if(!blob){const r=await fetch(asset('projects/'+m.path));if(!r.ok)throw new Error('素材读取失败：'+m.name);blob=await r.blob();}
      total+=blob.size;if(total>3.5*1024**3)throw new Error('此浏览器项目包接近 ZIP 的 4 GB 限制，请分批导出素材或使用源文件部署。');
      const ext=Object.keys(types).find(e=>types[e]===m.type)||extension(m.name);if(!types[ext])throw new Error('不支持的素材类型');
      const path='media/'+m.id+'.'+ext,entry=new ZipPassThrough('projects/'+path);zip.add(entry);
      for(let offset=0;offset<blob.size;offset+=1024*1024){entry.push(new Uint8Array(await blob.slice(offset,offset+1024*1024).arrayBuffer()),offset+1024*1024>=blob.size);}
      if(!blob.size)entry.push(new Uint8Array(),true);
      media.push({id:m.id,name:m.name,type:m.type,path});
    }
    catalog.push({...p,media});
  }
  const manifest=new ZipPassThrough('projects/catalog.json');zip.add(manifest);manifest.push(strToU8(JSON.stringify({version:1,projects:catalog},null,2)),true);zip.end();await ready;if(failure)throw failure;
  return new Blob(chunks as BlobPart[],{type:'application/zip'});
}
export async function importArchive(file:File){
  if(file.size>512*1024**2)throw new Error('网页导入项目包支持 512 MB 以内；更大的包请用 npm run import 导入。');
  let total=0;
  const files=unzipSync(new Uint8Array(await file.arrayBuffer()),{filter:entry=>{
    total+=entry.originalSize;if(total>512*1024**2)throw new Error('解压内容超过网页导入的 512 MB 限制');
    return entry.name==='projects/catalog.json'||/^projects\/media\/[a-zA-Z0-9_-]+\.(png|jpg|jpeg|webp|gif|avif|mp4|webm)$/i.test(entry.name);
  }});
  if(!files['projects/catalog.json'])throw new Error('请选择由此模板导出的项目包');
  const projects=validCatalog(JSON.parse(strFromU8(files['projects/catalog.json'])));
  return projects.map(p=>{
    const ids=new Map(p.media.map(m=>[m.id,crypto.randomUUID()]));
    return {...p,id:crypto.randomUUID(),coverId:ids.get(p.coverId)||'',videoId:ids.get(p.videoId)||'',media:p.media.map(m=>{const bytes=files['projects/'+m.path];if(!bytes)throw new Error('项目包缺少素材：'+m.name);return {...m,id:ids.get(m.id)!,blob:new Blob([bytes as BlobPart],{type:m.type}),path:undefined};})};
  });
}
export function download(blob:Blob,name:string){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);}
