import {useEffect,useRef,useState} from 'react';
import type {CSSProperties} from 'react';
import {PaintField} from './PaintField';
import {ProjectPreview} from './ProjectPreview';
import {ProjectManager} from './ProjectManager';
import {loadLibrary,resolveProjects} from './library';
import {layout} from './star-layout';
import type {Project,StoredProject} from './projects';
const readRoute=()=>location.hash.slice(1)||'sky';
const artSource='https://commons.wikimedia.org/wiki/File:Van_Gogh_-_Starry_Night_-_Google_Art_Project.jpg';
type Navigate=(route:string)=>void;
function Story({project,next,navigate,onBack}:{project:Project;next?:Project;navigate:Navigate;onBack:()=>void}){
 return <article className="project-story"><button className="back text-link" onClick={onBack}>返回星图</button>
  <header className="story-title"><div>{project.type&&<p className="category">{project.type}{project.duration?' · '+project.duration:''}</p>}<h1><span className="story-number">{project.number}</span><span>{project.name}</span></h1></div>{project.description&&<p className="synopsis">{project.description}</p>}</header>
  {project.video&&<section className="film"><video key={project.video} src={project.video} poster={project.image||undefined} controls playsInline preload="metadata" aria-label={project.name}/></section>}
  {!project.video&&project.image&&<img className="project-image" src={project.image} alt={project.name}/>}
  {project.website&&<a className="play-game" href={project.website} target="_blank" rel="noreferrer">打开项目网站</a>}
  {!!project.gallery.length&&<div className="gallery">{project.gallery.map((src,i)=><img key={src} src={src} alt={project.name+' · '+(i+1)} loading="lazy"/>)}</div>}
  <footer className="story-end"><button className="text-link" onClick={onBack}>返回作品星图</button>{next&&<button className="text-link" onClick={()=>navigate('project-'+next.id)}>下一件作品 · {next.name}</button>}</footer>
 </article>;
}
function Sky({projects,paused,toggle,navigate,returnId}:{projects:Project[];paused:boolean;toggle:()=>void;navigate:Navigate;returnId:string|null}){
 const [hover,setHover]=useState<string|null>(null),[touch,setTouch]=useState<string|null>(null),[size,setSize]=useState([innerWidth,innerHeight]);
 const [page,setPage]=useState(0),[query,setQuery]=useState(''),[entering,setEntering]=useState(false),[origin,setOrigin]=useState('50% 50%');
 const picture=useRef<HTMLDivElement>(null),timer=useRef<ReturnType<typeof setTimeout>|null>(null),locked=useRef(false),gesture=useRef<{x:number;y:number;dragged:boolean}|null>(null);
 const {capacity}=layout(size[0],size[1],0),filtered=projects.filter(p=>p.name.toLowerCase().includes(query.toLowerCase()));
 const pages=Math.max(1,Math.ceil(filtered.length/capacity)),current=Math.min(page,pages-1),visible=filtered.slice(current*capacity,(current+1)*capacity),{slots}=layout(size[0],size[1],visible.length);
 useEffect(()=>{const resize=()=>{setSize([innerWidth,innerHeight]);setHover(null);setTouch(null);};window.addEventListener('resize',resize);return ()=>window.removeEventListener('resize',resize);},[]);
 useEffect(()=>{if(returnId){const index=projects.findIndex(p=>p.id===returnId);if(index>=0){setPage(Math.floor(index/capacity));requestAnimationFrame(()=>document.getElementById('star-'+returnId)?.focus({preventScroll:true}));}}},[returnId,capacity]);
 useEffect(()=>{const cancel=()=>{if(timer.current)clearTimeout(timer.current);locked.current=false;setEntering(false);};window.addEventListener('popstate',cancel);window.addEventListener('hashchange',cancel);return ()=>{if(timer.current)clearTimeout(timer.current);window.removeEventListener('popstate',cancel);window.removeEventListener('hashchange',cancel);};},[]);
 function enter(project:Project,button:HTMLButtonElement){if(locked.current)return;locked.current=true;setHover(null);setTouch(null);const a=button.getBoundingClientRect(),b=picture.current!.getBoundingClientRect();setOrigin(`${a.left+a.width/2-b.left}px ${a.top+a.height/2-b.top}px`);setEntering(true);timer.current=setTimeout(()=>navigate('project-'+project.id),matchMedia('(prefers-reduced-motion: reduce)').matches?0:420);}
 function switchPage(next:number){setPage(next);setHover(null);setTouch(null);}
 return <main className="sky-screen" data-paused={paused} data-entering={entering} aria-busy={entering}
  onPointerDownCapture={e=>{gesture.current=e.pointerType==='touch'?{x:e.clientX,y:e.clientY,dragged:false}:null;if(e.pointerType!=='touch')setTouch(null);}}
  onPointerMoveCapture={e=>{if(e.pointerType==='touch'&&gesture.current&&Math.hypot(e.clientX-gesture.current.x,e.clientY-gesture.current.y)>9)gesture.current.dragged=true;}}
  onPointerCancelCapture={()=>{gesture.current=null;}}
  onClickCapture={e=>{if(locked.current){e.preventDefault();e.stopPropagation();return;}const tap=gesture.current;gesture.current=null;if(!tap||e.detail===0)return;if(tap.dragged){e.preventDefault();e.stopPropagation();return;}const id=(e.target as Element).closest<HTMLButtonElement>('.star')?.id.slice(5);setHover(null);if(id&&touch!==id){e.preventDefault();e.stopPropagation();setTouch(id);}else setTouch(null);}}
  onKeyDown={e=>{if(e.key==='Escape'){setHover(null);setTouch(null);}}}>
   <div className="picture" ref={picture} style={{transformOrigin:origin}}><div className="underpaint"/><PaintField paused={paused}/><div className="sky-shade"/>
    <ProjectPreview projects={visible} activeId={entering?null:touch??hover} paused={paused}/>
    <nav className="star-map" aria-label="作品星图">{visible.map((p,i)=><button type="button" key={p.id} id={'star-'+p.id} className="star" aria-label={'进入 '+p.name} aria-disabled={entering}
      style={{'--x':slots[i].x+'px','--y':slots[i].y+'px','--twinkle-period':(3.2+i*.21)+'s','--twinkle-delay':(-i*.7)+'s'} as CSSProperties}
      onClick={e=>enter(p,e.currentTarget)} onPointerEnter={e=>{if(e.pointerType!=='touch')setHover(p.id);}} onPointerLeave={()=>setHover(null)} onBlur={()=>setHover(null)} onFocus={e=>{if(e.currentTarget.matches(':focus-visible'))setHover(p.id);}}>
      <span className="starlight" aria-hidden="true"/><span className="star-label">{p.number} · {p.name}</span></button>)}</nav>
   </div>
   <header className="sky-header"><button className="motion" onClick={()=>navigate('manage')}>管理作品</button><button className="motion" onClick={toggle} aria-pressed={paused}>{paused?'播放笔触':'暂停笔触'}</button></header>
   {!projects.length&&<section className="empty-state"><p className="eyebrow">YOUR OWN CONSTELLATION</p><h1>让作品成为星星</h1><p>上传你的第一个项目，点亮这片星空。</p><button className="button" onClick={()=>navigate('manage')}>上传自己的项目</button></section>}
   {!!projects.length&&<nav className="pagination" aria-label="星图分页"><input aria-label="搜索星星" placeholder="搜索作品" value={query} onChange={e=>{setQuery(e.target.value);switchPage(0);}}/><span>{filtered.length} 颗星</span>{pages>1&&<><button disabled={current===0} onClick={()=>switchPage(current-1)}>上一页</button><span>{current+1} / {pages}</span><button disabled={current===pages-1} onClick={()=>switchPage(current+1)}>下一页</button></>}</nav>}
   <footer className="sky-footer"><div className="sky-instructions"><p><span className="mouse-guide">停在星上预览，点击进入作品</span><span className="touch-guide">点星预览，再点进入 · 点空白收起</span></p><a href={artSource} target="_blank" rel="noreferrer" lang="en">The Starry Night · Vincent van Gogh, 1889</a></div></footer>
 </main>;
}
export default function Home(){
 const [records,setRecords]=useState<StoredProject[]>([]),[projects,setProjects]=useState<Project[]>([]),[loaded,setLoaded]=useState(false),[error,setError]=useState('');
 const [route,setRoute]=useState(readRoute),[paused,setPaused]=useState(()=>matchMedia('(prefers-reduced-motion: reduce)').matches);
 const root=useRef<HTMLDivElement>(null),returnId=useRef<string|null>(null);
 useEffect(()=>{let active=true;loadLibrary().then(data=>{if(active){setRecords(data);setLoaded(true);}}).catch(e=>{if(active){setError(e.message);setLoaded(true);}});return ()=>{active=false;};},[]);
 useEffect(()=>{const result=resolveProjects(records);setProjects(result.projects);return result.release;},[records]);
 useEffect(()=>{if(!('starryDepth' in (history.state||{})))history.replaceState({...history.state,starryDepth:readRoute()==='sky'?0:null},'');const sync=()=>{setRoute(readRoute());scrollTo(0,0);};window.addEventListener('popstate',sync);window.addEventListener('hashchange',sync);return ()=>{window.removeEventListener('popstate',sync);window.removeEventListener('hashchange',sync);};},[]);
 function navigate(next:string){if(next===readRoute())return;const before=history.state?.starryDepth,depth=next==='sky'?0:typeof before==='number'?before+1:null;history.pushState({...history.state,starryDepth:depth},'',next==='sky'?location.pathname+location.search:'#'+next);if(next.startsWith('project-'))returnId.current=next.slice(8);setRoute(next);scrollTo(0,0);}
 function back(){const depth=Number(history.state?.starryDepth)||0;if(depth>0)history.go(-depth);else navigate('sky');}
 const project=projects.find(p=>route==='project-'+p.id),index=project?projects.indexOf(project):-1;
 useEffect(()=>{document.title=(project?.name||'星空作品集');if(route!=='sky')requestAnimationFrame(()=>root.current?.focus({preventScroll:true}));},[route,project]);
 if(!loaded)return <main className="loading" role="status">正在打开星空…</main>;
 return <div className={'site '+(project?'exhibition':route==='manage'?'manage-view':'home')} tabIndex={-1} ref={root}>
  {error&&<div className="storage-error" role="alert">{error}<button onClick={()=>location.reload()}>重试</button></div>}
  {route==='manage'?<ProjectManager records={records} onChange={setRecords} onClose={()=>navigate('sky')}/>:
   project?<><div className="mono-ground"><PaintField monochrome paused={paused}/></div><header className="masthead"><nav><button className="text-link" onClick={back}>作品星图</button><button className="text-link" onClick={()=>navigate('manage')}>管理作品</button></nav></header><main><Story project={project} next={projects.length>1?projects[(index+1)%projects.length]:undefined} navigate={navigate} onBack={back}/></main></>:
   <Sky key="sky" projects={projects} paused={paused} toggle={()=>setPaused(p=>!p)} navigate={navigate} returnId={returnId.current}/>}
 </div>;
}
