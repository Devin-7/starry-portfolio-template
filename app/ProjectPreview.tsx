import {useEffect, useLayoutEffect, useRef, useState} from 'react';
import type {Project} from './projects';

const columns=80,rows=45,spriteSize=16;
const smooth=(n:number)=>{const t=Math.max(0,Math.min(1,n));return t*t*(3-2*t);};
const particles=Array.from({length:columns*rows},(_,i)=>{
  const random=(seed:number)=>{const n=Math.sin(i*91.37+seed*43.19)*43758.5453;return n-Math.floor(n);};
  return {u:(i%columns+.5)/columns,v:(Math.floor(i/columns)+.5)/rows,
    sx:i%columns*spriteSize,sy:Math.floor(i/columns)*spriteSize,
    delay:random(1)*.16,angle:random(2)*Math.PI*2,spread:55+random(3)*145,turn:random(4)-.5};
});

// Retain each outgoing film until its particles finish, including interrupted entrances.
function PreviewPlane({project,active,paused}:{project:Project;active:boolean;paused:boolean}) {
  const [present,setPresent]=useState(active);
  const layer=useRef<HTMLDivElement>(null),card=useRef<HTMLElement>(null);
  const canvas=useRef<HTMLCanvasElement>(null),video=useRef<HTMLVideoElement>(null),poster=useRef<HTMLImageElement>(null);
  const flags=useRef({active,paused});flags.current={active,paused};
  const wake=useRef<(()=>void)|null>(null);
  useLayoutEffect(()=>{if(active)setPresent(true);wake.current?.();},[active]);
  useEffect(()=>{
    const clip=video.current;if(!clip)return;
    const playback=()=>{
      if(!active||paused||document.hidden)clip.pause();
      else void clip.play().catch(()=>{/* Keep the poster if autoplay is unavailable. */});
    };
    playback();document.addEventListener('visibilitychange',playback);
    return ()=>{clip.pause();document.removeEventListener('visibilitychange',playback);};
  },[active,paused,present]);

  useLayoutEffect(()=>{
    if(!present)return;
    const element=canvas.current!,ctx=element.getContext('2d');
    const pane=card.current!,host=layer.current!;
    if(!ctx){pane.style.opacity='1';wake.current=()=>{if(!flags.current.active)setPresent(false);};return ()=>{wake.current=null;};}
    const surface=document.createElement('canvas');surface.width=640;surface.height=360;
    const paint=surface.getContext('2d')!;
    const sample=document.createElement('canvas');sample.width=columns;sample.height=rows;
    const small=sample.getContext('2d')!;
    const sheet=document.createElement('canvas');sheet.width=columns*spriteSize;sheet.height=rows*spriteSize;
    const atlas=sheet.getContext('2d')!;
    const stamp=document.createElement('canvas');stamp.width=stamp.height=spriteSize;
    const stampCtx=stamp.getContext('2d')!,r=spriteSize/2;
    const glow=stampCtx.createRadialGradient(r,r,0,r,r,r);
    glow.addColorStop(0,'#fff');glow.addColorStop(.48,'#fff');glow.addColorStop(.72,'#ffffff55');glow.addColorStop(1,'#fff0');
    stampCtx.fillStyle=glow;stampCtx.fillRect(0,0,spriteSize,spriteSize);
    const mask=atlas.createPattern(stamp,'repeat')!;
    let progress=0,raf=0,previous=0,width=0,height=0,left=0,top=0,w=0,h=0,originX=0,originY=0;
    const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
    function place(){
      const anchor=document.getElementById('star-'+project.id)?.getBoundingClientRect();if(!anchor)return;
      // Use untransformed layout dimensions: the parent also zooms when entering a film.
      width=host.clientWidth;height=host.clientHeight;
      const gutter=width<660?14:30;
      w=Math.min(550,width<660?width-2*gutter:width*.37);h=w*9/16;
      originX=anchor.left+anchor.width/2;originY=anchor.top+anchor.height/2;
      left=Math.max(gutter,Math.min(width-w-gutter,originX+(originX<width*.55?30:-w-30)));
      top=Math.max(gutter,Math.min(height-h-gutter,originY+h+74<height?originY+48:originY-h-48));
      Object.assign(pane.style,{left:left+'px',top:top+'px',width:w+'px'});
      const dpr=Math.min(1.5,window.devicePixelRatio);
      element.width=Math.round(width*dpr);element.height=Math.round(height*dpr);ctx!.setTransform(dpr,0,0,dpr,0,0);
      start();
    }
    function snapshot(){
      const clip=video.current,img=poster.current;
      const source=clip&&clip.readyState>=2?clip:img;
      const sw=source instanceof HTMLVideoElement?source.videoWidth:source?.naturalWidth;
      const sh=source instanceof HTMLVideoElement?source.videoHeight:source?.naturalHeight;
      paint.clearRect(0,0,640,360);paint.save();
      paint.beginPath();paint.roundRect(0,0,640,360,14*640/w);paint.clip();
      paint.fillStyle='#080c15';paint.fillRect(0,0,640,360);
      if(source&&sw&&sh){const scale=Math.max(640/sw,360/sh);paint.drawImage(source,(640-sw*scale)/2,(360-sh*scale)/2,sw*scale,sh*scale);}
      const shade=paint.createLinearGradient(0,144,0,360);shade.addColorStop(0,'transparent');shade.addColorStop(1,'rgba(0,0,0,.88)');
      paint.fillStyle=shade;paint.fillRect(0,144,640,216);
      paint.fillStyle='#fff7e7';paint.font='24px "Portfolio Serif", serif';paint.fillText(project.name,24,330);
      paint.font='16px "Portfolio Sans", sans-serif';paint.textAlign='right';paint.fillText(project.duration||project.type||'项目',616,330);paint.textAlign='left';
      paint.restore();
      small.clearRect(0,0,columns,rows);small.drawImage(surface,0,0,columns,rows);
      atlas.globalCompositeOperation='copy';atlas.imageSmoothingEnabled=false;atlas.drawImage(sample,0,0,sheet.width,sheet.height);
      // Lift dark footage into luminous, warm dust instead of black specks.
      atlas.globalCompositeOperation='screen';atlas.fillStyle='rgba(239,228,195,.62)';atlas.fillRect(0,0,sheet.width,sheet.height);
      atlas.globalCompositeOperation='destination-in';atlas.fillStyle=mask;atlas.fillRect(0,0,sheet.width,sheet.height);
    }
    function tick(now:number){
      raf=0;
      const dt=previous?Math.min(50,now-previous):0;previous=now;
      const visible=flags.current.active;
      progress=reduced.matches?Number(visible):Math.max(0,Math.min(1,progress+dt/(visible?720:-620)));
      host.dataset.phase=visible?(progress===1?'shown':'gathering'):'scattering';
      const solid=smooth((progress-.68)/.32);
      pane.style.opacity=String(solid);
      ctx!.clearRect(0,0,width,height);
      if(progress>0&&progress<1){
        snapshot();
        for(const dot of particles){
          const t=smooth((progress-dot.delay)/(1-dot.delay));if(t<=0)continue;
          const remaining=1-t,angle=dot.angle+remaining*dot.turn*2;
          const tx=left+dot.u*w,ty=top+dot.v*h;
          const x=tx+Math.cos(angle)*dot.spread*remaining+(originX-tx)*remaining*.18;
          const y=ty+Math.sin(angle)*dot.spread*remaining+(originY-ty)*remaining*.18;
          const size=w/columns*(.45+.8*t);
          ctx!.globalAlpha=Math.min(1,t*5)*(1-solid);
          ctx!.drawImage(sheet,dot.sx,dot.sy,spriteSize,spriteSize,x-size/2,y-size/2,size,size);
        }
        ctx!.globalAlpha=1;
      }
      if(!visible&&progress===0){setPresent(false);return;}
      if((visible&&progress<1)||(!visible&&progress>0))raf=requestAnimationFrame(tick);
      else previous=0;
    }
    function start(){if(!raf){previous=0;raf=requestAnimationFrame(tick);}}
    wake.current=start;
    const resize=new ResizeObserver(place);resize.observe(host);place();
    reduced.addEventListener('change',start);
    return ()=>{wake.current=null;cancelAnimationFrame(raf);resize.disconnect();reduced.removeEventListener('change',start);};
  },[present,project]);
  if(!present)return null;
  return <div ref={layer} className="preview-layer" data-project={project.id} style={{zIndex:active?2:1}} aria-hidden="true">
    <aside ref={card} className="project-preview" style={{opacity:0}}>
      {project.image&&<img ref={poster} src={project.image} alt="" className={project.video?'preview-poster':''}/>}
      {project.video&&<video ref={video} src={project.previewVideo||project.video} poster={project.image} muted playsInline loop preload="auto"/>}
      <div className="preview-caption"><span>{project.name}</span><span className="preview-duration">{project.duration||project.type||'项目'}</span></div>
    </aside>
    <canvas ref={canvas} className="preview-particles"/>
  </div>;
}

export function ProjectPreview({projects,activeId,paused}:{projects:Project[];activeId:string|null;paused:boolean}) {
  return <>{projects.map(project=><PreviewPlane key={project.id} project={project} active={activeId===project.id} paused={paused}/>)}</>;
}
