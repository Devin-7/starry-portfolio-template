import {asset} from './assets';
import {validCatalog, type StoredProject, type Project} from './projects';
let database:Promise<IDBDatabase>|undefined;
function open(){
  return database??=new Promise<IDBDatabase>((resolve,reject)=>{
    const request=indexedDB.open('starry-portfolio:'+new URL('.',location.href).pathname,1);
    request.onupgradeneeded=()=>{request.result.createObjectStore('projects',{keyPath:'id'});request.result.createObjectStore('meta');};
    request.onsuccess=()=>resolve(request.result);request.onerror=()=>{database=undefined;reject(new Error('无法打开浏览器项目库，请检查浏览器存储权限'));};
  });
}
function done(tx:IDBTransaction){return new Promise<void>((resolve,reject)=>{tx.oncomplete=()=>resolve();tx.onerror=tx.onabort=()=>reject(new Error(tx.error?.name==='QuotaExceededError'?'浏览器空间不足。请导出备份或移除不再使用的素材。':'项目保存失败，原项目库保持不变。'));});}
async function all(){const db=await open();return new Promise<StoredProject[]>((resolve,reject)=>{const req=db.transaction('projects').objectStore('projects').getAll();req.onsuccess=()=>resolve(req.result.sort((a:StoredProject,b:StoredProject)=>a.order-b.order));req.onerror=()=>reject(req.error);});}
export async function loadLibrary(){
  const db=await open();
  const initialized=await new Promise<boolean>((resolve,reject)=>{const r=db.transaction('meta').objectStore('meta').get('initialized');r.onsuccess=()=>resolve(!!r.result);r.onerror=()=>reject(r.error);});
  if(!initialized){
    const response=await fetch(asset('projects/catalog.json'));if(!response.ok)throw new Error('无法加载项目清单');
    const seed=validCatalog(await response.json());
    const tx=db.transaction(['projects','meta'],'readwrite'),complete=done(tx);
    for(const p of seed)tx.objectStore('projects').put(p);tx.objectStore('meta').put(true,'initialized');await complete;
  }
  return all();
}
export async function saveProjects(records:StoredProject[]){const db=await open(),tx=db.transaction('projects','readwrite'),complete=done(tx);for(const p of records)tx.objectStore('projects').put(p);await complete;return all();}
export async function deleteProject(id:string){const db=await open(),tx=db.transaction('projects','readwrite'),complete=done(tx);tx.objectStore('projects').delete(id);await complete;return all();}
export function resolveProjects(records:StoredProject[]):{projects:Project[];release:()=>void}{
  const urls:string[]=[];
  const projects=records.map((p,i)=>{
    const media=new Map(p.media.map(m=>{const url=m.blob?URL.createObjectURL(m.blob):asset('projects/'+m.path);if(m.blob)urls.push(url);return [m.id,url];}));
    const video=media.get(p.videoId)||'',image=media.get(p.coverId)||'';
    return {...p,number:String(i+1).padStart(2,'0'),image,video,previewVideo:video,gallery:p.media.filter(m=>m.type.startsWith('image/')&&m.id!==p.coverId).map(m=>media.get(m.id)!)};
  });
  return {projects,release:()=>urls.forEach(url=>URL.revokeObjectURL(url))};
}
