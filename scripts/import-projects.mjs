import fs from 'node:fs/promises';
import path from 'node:path';
import {unzipSync,strFromU8} from 'fflate';
import {fileURLToPath} from 'node:url';
const root=path.resolve(fileURLToPath(new URL('..',import.meta.url)));
export function validateArchive(bytes){
  let size=0;
  const files=unzipSync(bytes,{filter:entry=>{size+=entry.originalSize;if(size>3.5*1024**3)throw new Error('项目包超过支持的 3.5 GB 大小');if(entry.name.endsWith('/'))return false;if(entry.name!=='projects/catalog.json'&&!/^projects\/media\/[a-zA-Z0-9_-]+\.(png|jpg|jpeg|webp|gif|avif|mp4|webm)$/i.test(entry.name))throw new Error('项目包包含非项目文件：'+entry.name);return true;}});
  if(!files['projects/catalog.json'])throw new Error('项目包缺少 projects/catalog.json');
  const catalog=JSON.parse(strFromU8(files['projects/catalog.json']));
  if(catalog.version!==1||!Array.isArray(catalog.projects))throw new Error('项目清单格式不正确');
  const ids=new Set();
  for(const p of catalog.projects){
    if(typeof p.id!=='string'||!/^[a-zA-Z0-9_-]+$/.test(p.id)||ids.has(p.id)||typeof p.name!=='string'||!p.name.trim()||!Array.isArray(p.media))throw new Error('无效项目或重复项目 ID');ids.add(p.id);
    if(p.website&&!/^https?:\/\//i.test(p.website))throw new Error('项目链接只允许 HTTP(S)');
    for(const m of p.media)if(typeof m.path!=='string'||!/^media\/[a-zA-Z0-9_-]+\.(png|jpg|jpeg|webp|gif|avif|mp4|webm)$/i.test(m.path)||!files['projects/'+m.path])throw new Error('素材路径无效或缺少素材');
  }
  return files;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{
  const archive=process.argv[2];if(!archive)throw new Error('用法：npm run import -- /路径/starry-projects.zip');
  const bytes=new Uint8Array(await fs.readFile(path.resolve(archive))),files=validateArchive(bytes);
  const staging=path.join(root,'.projects-import-'+Date.now());await fs.mkdir(staging,{recursive:true});
  try{
   for(const [name,data] of Object.entries(files)){const output=path.join(staging,name.slice('projects/'.length));await fs.mkdir(path.dirname(output),{recursive:true});await fs.writeFile(output,data);}
   const destination=path.join(root,'public/projects'),backup=path.join(root,'artifacts/projects-backup-'+Date.now());await fs.mkdir(path.dirname(backup),{recursive:true});
   await fs.rename(destination,backup);try{await fs.rename(staging,destination);}catch(e){await fs.rename(backup,destination);throw e;}
   console.log('项目包已导入 public/projects。旧数据已备份至 '+path.relative(root,backup)+'。运行 npm run build 生成网站。');
  }finally{await fs.rm(staging,{recursive:true,force:true});}
 }catch(e){console.error(e.message);process.exitCode=1;}
}
