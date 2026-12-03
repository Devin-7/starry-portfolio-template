export type Media={id:string;name:string;type:string;blob?:Blob;path?:string};
export type StoredProject={id:string;name:string;description:string;website:string;type:string;duration:string;order:number;media:Media[];coverId:string;videoId:string};
export type Project=StoredProject & {number:string;image:string;video:string;previewVideo:string;gallery:string[]};
export function safeWebsite(value:string){
  if(!value.trim())return '';
  const url=new URL(value);if(!['http:','https:'].includes(url.protocol))throw new Error('项目链接须以 https:// 或 http:// 开头');return url.href;
}
export function validCatalog(data:unknown):StoredProject[]{
  if(!data||typeof data!=='object'||(data as {version?:number}).version!==1||!Array.isArray((data as {projects?:unknown}).projects))throw new Error('项目包缺少 projects 数组');
  const ids=new Set<string>();
  return (data as {projects:StoredProject[]}).projects.map((p,i)=>{
    if(!p||typeof p.id!=='string'||!/^[a-zA-Z0-9_-]+$/.test(p.id)||ids.has(p.id))throw new Error('项目 ID 无效或重复');ids.add(p.id);
    if(typeof p.name!=='string'||!p.name.trim())throw new Error('项目须有名称');
    if(!Array.isArray(p.media))throw new Error('项目素材列表无效');
    const mediaIds=new Set<string>();
    const media=p.media.map(m=>{
      if(!m||typeof m.id!=='string'||mediaIds.has(m.id)||typeof m.type!=='string'||typeof m.path!=='string'||!/^media\/[a-zA-Z0-9_-]+\.(png|jpg|jpeg|webp|gif|avif|mp4|webm)$/i.test(m.path))throw new Error('素材路径无效');
      mediaIds.add(m.id);return {id:m.id,name:String(m.name||'素材'),type:m.type,path:m.path};
    });
    return {id:p.id,name:p.name.trim(),description:typeof p.description==='string'?p.description:'',website:safeWebsite(typeof p.website==='string'?p.website:''),type:typeof p.type==='string'?p.type:'',duration:typeof p.duration==='string'?p.duration:'',order:Number.isFinite(p.order)?p.order:i,media,coverId:mediaIds.has(p.coverId)?p.coverId:'',videoId:mediaIds.has(p.videoId)?p.videoId:''};
  });
}
