import {useState} from 'react';
import type {FormEvent} from 'react';
import {deleteProject,saveProjects} from './library';
import {download,exportLibrary,importArchive,importFiles} from './import-export';
import {safeWebsite,type StoredProject} from './projects';
export function ProjectManager({records,onChange,onClose}:{records:StoredProject[];onChange:(p:StoredProject[])=>void;onClose:()=>void}){
  const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState('');
  const [editing,setEditing]=useState<string|null>(null),[page,setPage]=useState(0),[query,setQuery]=useState('');
  const filtered=records.filter(p=>p.name.toLowerCase().includes(query.toLowerCase()));
  const pages=Math.max(1,Math.ceil(filtered.length/20)),current=Math.min(page,pages-1);
  async function task(run:()=>Promise<void>){if(busy)return;setBusy(true);setError('');try{await run();}catch(e){setError(e instanceof Error?e.message:'操作失败，请重试');}finally{setBusy(false);}}
  const upload=(files:File[],folders=false)=>task(async()=>{
    const archive=files.length===1&&files[0].name.endsWith('.zip');
    const imported=archive?{projects:await importArchive(files[0]),skipped:0}:await importFiles(files,folders,setMessage);
    const next=imported.projects.map((p,i)=>({...p,order:records.length+i}));
    onChange(await saveProjects(next));setMessage(`已添加 ${next.length} 件作品${imported.skipped?`，跳过 ${imported.skipped} 个不支持的文件`:''}`);setPage(0);
  });
  const selected=records.find(p=>p.id===editing);
  async function save(event:FormEvent<HTMLFormElement>){event.preventDefault();const data=new FormData(event.currentTarget);await task(async()=>{
    const name=String(data.get('name')||'').trim();if(!name)throw new Error('请填写作品名称');
    const project:StoredProject={...(selected||{id:crypto.randomUUID(),order:records.length,media:[],coverId:'',videoId:'',duration:''}),name,description:String(data.get('description')||''),website:safeWebsite(String(data.get('website')||'')),type:String(data.get('type')||'')};
    onChange(await saveProjects([project]));setEditing(null);setMessage('作品已保存');
  });}
  const move=(p:StoredProject,offset:number)=>task(async()=>{const index=records.findIndex(x=>x.id===p.id),other=records[index+offset];if(!other)return;onChange(await saveProjects([{...p,order:other.order},{...other,order:p.order}]));});
  return <main className="manager" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();if(!busy)void upload(Array.from(e.dataTransfer.files));}}>
    <header className="manager-header"><div><p className="eyebrow">YOUR OWN CONSTELLATION</p><h1>把作品放进星空</h1></div><button className="button secondary" onClick={onClose}>返回星图</button></header>
    <p className="manager-intro">一件作品，一颗星。图片和视频可直接拖到这里；同一项目有多份素材时，使用文件夹导入。</p>
    <fieldset disabled={busy} className="import-panel"><legend>添加自己的项目</legend>
      <label className="button">上传图片 / 视频<input aria-label="上传图片或视频" type="file" multiple accept="image/jpeg,image/png,image/webp,image/gif,image/avif,video/mp4,video/webm" onChange={e=>{void upload(Array.from(e.target.files||[]));e.target.value='';}}/></label>
      <label className="button secondary">按文件夹导入<input aria-label="按文件夹导入" type="file" multiple {...{webkitdirectory:''}} onChange={e=>{void upload(Array.from(e.target.files||[]),true);e.target.value='';}}/></label>
      <button className="button secondary" onClick={()=>setEditing('new')}>添加链接项目</button>
      <label className="button secondary">导入项目包<input aria-label="导入项目包" type="file" accept=".zip" onChange={e=>{void upload(Array.from(e.target.files||[]));e.target.value='';}}/></label>
      <p>直接上传：每个文件成为一件项目。文件夹导入：每个子文件夹成为一件项目，自动选择封面、视频和图库。</p>
    </fieldset>
    <div className="library-note"><p>素材保存在此浏览器，刷新后仍在，不会上传到模板作者的账户。清除浏览器数据会移除本地项目，请导出项目包备份。</p><button className="button secondary" disabled={busy||!records.length} onClick={()=>void task(async()=>{download(await exportLibrary(records,setMessage),'starry-projects.zip');setMessage('项目包已导出。可重新导入，也可用 npm run import 接入源码后构建发布。');})}>导出项目包</button></div>
    {message&&<p className="status" role="status">{message}</p>}{error&&<p className="error" role="alert">{error}</p>}
    {editing&&<form className="project-editor" key={editing} onSubmit={save}><h2>{selected?'编辑作品':'添加链接项目'}</h2><fieldset disabled={busy}>
      <label>作品名称<input name="name" required defaultValue={selected?.name||''}/></label><label>作品类型<input name="type" defaultValue={selected?.type||'项目'}/></label>
      <label className="wide">简介<textarea name="description" rows={4} defaultValue={selected?.description||''}/></label><label className="wide">项目网站链接（可选）<input name="website" type="url" placeholder="https://" defaultValue={selected?.website||''}/></label>
      <div className="wide form-actions"><button className="button" type="submit">保存作品</button><button className="button secondary" type="button" onClick={()=>setEditing(null)}>取消</button></div>
    </fieldset></form>}
    <section className="library"><div className="library-title"><h2>{records.length} 件作品 · {records.length} 颗星</h2><input aria-label="查找作品" placeholder="查找作品名称" value={query} onChange={e=>{setQuery(e.target.value);setPage(0);}}/></div>
      {!records.length?<p className="empty-library">尚未添加作品。上传后，星星会自动出现。</p>:<ul>{filtered.slice(current*20,(current+1)*20).map(p=><li key={p.id}><div><strong>{p.name}</strong><span>{p.type||'项目'} · {p.media.length} 份素材{p.duration?' · '+p.duration:''}</span></div><div className="row-actions"><button disabled={busy||records[0].id===p.id} onClick={()=>void move(p,-1)} aria-label={'上移 '+p.name}>上移</button><button disabled={busy||records.at(-1)!.id===p.id} onClick={()=>void move(p,1)} aria-label={'下移 '+p.name}>下移</button><button disabled={busy} onClick={()=>setEditing(p.id)}>编辑</button><button disabled={busy} onClick={()=>{if(window.confirm('从本地项目库删除“'+p.name+'”？'))void task(async()=>{onChange(await deleteProject(p.id));setMessage('已删除作品');});}}>删除</button></div></li>)}</ul>}
      {pages>1&&<nav className="manager-pagination" aria-label="项目库分页"><button disabled={current===0} onClick={()=>setPage(current-1)}>上一页</button><span>{current+1} / {pages}</span><button disabled={current===pages-1} onClick={()=>setPage(current+1)}>下一页</button></nav>}
    </section>
    <p className="manager-footnote">不限制项目总数。星图按屏幕大小分页，实际素材容量取决于浏览器存储和设备性能。发布步骤见源码中的 README。</p>
  </main>;
}
