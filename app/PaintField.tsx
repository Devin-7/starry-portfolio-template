import {asset} from './assets';
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import {rippleSlots} from './wet-paint';
import {skyWindow} from './sky-window';
import { getPaintImages, PaintMotion, trackSegments, type PaintImages, type PaintInput } from './paint-motion';

const vertex = `
attribute float deposit;
uniform sampler2D wetField;
uniform vec2 gridSize;
attribute vec4 pose;
attribute vec4 appearance;
attribute vec3 shape, pigment, trackInfo;
uniform sampler2D curves;
uniform vec2 curveTextureSize;
uniform vec2 viewport;
varying vec2 dabUv,localLight;
varying vec3 base;
varying float thickness;
varying float kind, lift, alpha, glintSeed;
vec4 curveNode(float index){
  vec2 texel=vec2(mod(index,curveTextureSize.x),floor(index/curveTextureSize.x));
  return texture2D(curves,(texel+.5)/curveTextureSize);
}
vec2 rotateIntoView(vec2 p){
  return vec2(p.x*pose.z-p.y*pose.w,p.x*pose.w+p.y*pose.z);
}
vec3 flow(vec2 px) {
  vec2 grid=clamp(px/viewport,0.,1.)*(gridSize-1.);
  vec2 cell=(floor(grid)+.5)/gridSize, f=fract(grid), stepUv=1./gridSize;
  return mix(mix(texture2D(wetField,cell).rgb,texture2D(wetField,cell+vec2(stepUv.x,0.)).rgb,f.x),
    mix(texture2D(wetField,cell+vec2(0.,stepUv.y)).rgb,texture2D(wetField,cell+stepUv).rgb,f.x),f.y);
}
void main() {
  thickness=deposit;
  dabUv=uv; base=pigment; kind=floor(shape.z*3.);
  glintSeed=fract(shape.z*61.73);
  lift=appearance.y; alpha=appearance.z;
  float t=clamp(appearance.w+position.x*shape.x*appearance.x*trackInfo.y,0.,1.)*${trackSegments}.;
  float node=min(floor(t),${trackSegments-1}.);
  vec4 curve=mix(curveNode(trackInfo.x+node),curveNode(trackInfo.x+node+1.),t-node);
  vec2 tangent=normalize(rotateIntoView(curve.zw)),normal=vec2(-tangent.y,tangent.x);
  vec2 centre=pose.xy+rotateIntoView(curve.xy);
  vec2 sun=(viewport*vec2(.66,.43)-centre)/min(viewport.x,viewport.y);
  localLight=vec2(dot(sun,tangent),dot(sun,normal));
  float tip=fract(shape.z*3.);
  float taper=tip<.14 ? 1.-(.51+.18*tip/.14)*smoothstep(.66,.95,uv.x) : 1.;
  vec2 px=pose.xy+rotateIntoView(curve.xy)+normal*position.y*shape.y*taper;
  vec3 displacement=flow(px);
  px+=displacement.xy+vec2(-.18,-.54)*displacement.z;
  thickness*=1.+.20*displacement.z;
  gl_Position=vec4(px/viewport*vec2(2.,-2.)+vec2(-1.,1.),0.,1.);
}`;
const fragment = `
uniform float monochrome;
uniform sampler2D support;
uniform vec2 bufferSize;
uniform float upperCoat;
uniform sampler2D relief;
varying vec2 dabUv,localLight;
varying vec3 base;
varying float thickness;
varying float kind, lift, alpha, glintSeed;
vec4 sampleDab(vec2 st) {
  return texture2D(relief,(vec2(kind,0.)+clamp(st,.002,.998))/vec2(3.,1.));
}
float bell(float x){return exp(-x*x);}
void main(){
  vec4 oil=sampleDab(dabUv);
  vec2 slope=(oil.rg*2.-1.)*vec2(1.,-1.);
  float nz=sqrt(max(.04,1.-dot(slope,slope)));
  vec2 broadSlope=vec2(sampleDab(dabUv-vec2(.024,0.)).b-sampleDab(dabUv+vec2(.024,0.)).b,
    sampleDab(dabUv-vec2(0.,.062)).b-sampleDab(dabUv+vec2(0.,.062)).b);
  vec3 normal=normalize(vec3(slope*1.21+broadSlope*1.45,nz*.82));
  vec3 light=normalize(vec3(localLight,.46));
  float diffuse=dot(normal,light);
  float sheen=pow(max(0.,dot(normal,normalize(light+vec3(0.,0.,1.)))),16.);
  vec3 paint=mix(base,mix(vec3(1.,.93,.76),vec3(.96),monochrome),lift*.60);
  vec3 colour=paint*(.62+.38*diffuse+.65*(oil.b-.20))+(.012+.23*sheen)*oil.b;
  // A short length of raised pigment catches the light. Its contour comes from the relief.
  float along=(dabUv.x-mix(.29,.71,glintSeed))/mix(.105,.24,fract(glintSeed*7.));
  float glintMask=exp(-along*along*2.);
  float ridge=smoothstep(.26,.48,oil.b)*oil.a;
  float reflection=ridge*glintMask*(.14+.77*sheen)*(.56+.44*max(0.,diffuse));
  colour=mix(colour,vec3(.995),reflection);
  // Blend only the narrow bristle silhouette; the body is opaque oil.
  float coverage=smoothstep(.12,.82,oil.a);
  if(coverage<.39) discard;
  vec4 lower=vec4(0.);
  if(upperCoat>.5){
    lower=texture2D(support,gl_FragCoord.xy/bufferSize);
    if(lower.a<.012) discard;
  }
  float crown=sin(3.14159*dabUv.y);
  // Two uneven shoulders flank the shallow furrow left by a loaded brush.
  float crosscut=dabUv.y+.034*sin(dabUv.x*7.+glintSeed*6.);
  float shoulders=bell((crosscut-.27)/.15)+.78*bell((crosscut-.71)/.12);
  float channel=bell((crosscut-.49)/.105);
  float reliefProfile=.26+.27*crown+.95*oil.b+(.24*shoulders-.17*channel)*crown;
  float heightPx=thickness*reliefProfile*coverage;
  gl_FragColor=vec4(mix(lower.rgb,colour,smoothstep(.38,.83,coverage)*alpha),
    min(1.,lower.a+heightPx/10.));
}`;

let atlasImage:Promise<HTMLImageElement>|undefined;
function loadAtlas(){
  atlasImage??=(async()=>{const image=new Image();image.src=asset('paint/reference-dabs.png');await image.decode();return image;})()
    .catch(error=>{atlasImage=undefined;throw error;});
  return atlasImage;
}

function makeRenderer(element: HTMLCanvasElement, mono: boolean) {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer=new THREE.WebGLRenderer({canvas:element,alpha:true,antialias:false,powerPreference:'high-performance'});
  } catch { return null; }
  const viewport={value:new THREE.Vector2(1,1)};
  const relief=new THREE.Texture();
  relief.flipY=false; relief.colorSpace=THREE.NoColorSpace;
  const curves={value:null as THREE.DataTexture|null};
  const curveTextureSize={value:new THREE.Vector2(1,1)};
  const wetField={value:null as THREE.DataTexture|null};
  const gridSize={value:new THREE.Vector2()};
  const bufferSize={value:new THREE.Vector2()};
  const support={value:null as THREE.Texture|null};
  const upperCoat={value:0};
  const material=new THREE.ShaderMaterial({
    vertexShader:vertex,fragmentShader:fragment,uniforms:{viewport,wetField,gridSize,bufferSize,support,upperCoat,curves,curveTextureSize,monochrome:{value:mono?1:0},relief:{value:relief}},
    blending:THREE.NoBlending,depthTest:false,depthWrite:false,side:THREE.DoubleSide,forceSinglePass:true
  });
  const plane=new THREE.PlaneGeometry(1,1,12,1);
  const scene=new THREE.Scene(), camera=new THREE.Camera();
  const coats:THREE.Mesh<THREE.InstancedBufferGeometry,THREE.ShaderMaterial>[]=[];
  const buffers=[0,1].map(()=>new THREE.WebGLRenderTarget(1,1,{
    depthBuffer:false,stencilBuffer:false,minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter
  }));
  const finish={value:0};
  const rings={value:new Float32Array(rippleSlots*4)};
  const surface=new THREE.ShaderMaterial({
    uniforms:{support,viewport,finish,rings},depthWrite:false,depthTest:false,blending:THREE.NoBlending,
    vertexShader:`varying vec2 st; void main(){ st=uv; gl_Position=vec4(position.xy,0.,1.); }`,
    fragmentShader:`varying vec2 st; uniform vec2 viewport; uniform sampler2D support; uniform float finish;
      uniform vec4 rings[${rippleSlots}];
      void main(){
        if(finish<.5){gl_FragColor=texture2D(support,st);return;}
        vec2 pix=1./viewport;
        vec2 screenPx=vec2(st.x,1.-st.y)*viewport;
        vec2 waveSlope=vec2(0.);
        float glimmer=0.;
        for(int i=0;i<${rippleSlots};i++){
          vec4 ring=rings[i];
          if(ring.w<=.001)continue;
          vec2 radial=screenPx-ring.xy;
          float distancePx=length(radial);
          float band=2.9+ring.z*.018;
          float d=(distancePx-ring.z)/band;
          if(abs(d)>4.)continue;
          float crest=exp(-d*d);
          float wake=exp(-(d+1.65)*(d+1.65));
          vec2 direction=radial/max(distancePx,1.);
          waveSlope+=direction*vec2(1.,-1.)*ring.w*(crest-.62*wake);
          glimmer+=ring.w*crest;
        }
        vec2 sampleUv=clamp(st-waveSlope*pix*1.8,0.,1.);
        vec4 paint=texture2D(support,sampleUv);
        vec2 grad=5.*vec2(texture2D(support,sampleUv+vec2(pix.x,0.)).a-texture2D(support,sampleUv-vec2(pix.x,0.)).a,
                          texture2D(support,sampleUv+vec2(0.,pix.y)).a-texture2D(support,sampleUv-vec2(0.,pix.y)).a);
        vec2 lamp=(vec2(.66,.57)-st)*viewport;
        vec3 light=normalize(vec3(lamp,min(viewport.x,viewport.y)*.35));
        vec2 ray=lamp/max(length(lamp),1.)*pix;
        float shade=max(texture2D(support,sampleUv+ray).a-paint.a,texture2D(support,sampleUv+ray*2.).a-paint.a-.045);
        float bevel=dot(normalize(vec3(-grad+.39*waveSlope,1.)),light)-light.z;
        float lighting=clamp(1.+bevel*.64-.30*smoothstep(.028,.19,shade),.52,1.32);
        float opacity=smoothstep(.0,.034,paint.a);
        float gleam=min(.21,glimmer*.24);
        vec3 reflection=vec3(.99,.965,.89);
        gl_FragColor=vec4(paint.rgb*lighting*opacity*(1.-gleam)+reflection*gleam,
                          opacity+(1.-opacity)*gleam);
      }`
  });
  const screen=new THREE.Scene(), quad=new THREE.PlaneGeometry(2,2);
  const panel=new THREE.Mesh(quad,surface);
  panel.frustumCulled=false; screen.add(panel);
  renderer.autoClear=false;
  renderer.setClearColor(0,0);
  return {
    setAtlas(image:HTMLImageElement){relief.image=image;relief.needsUpdate=true;},
    layout(field: PaintMotion) {
      const texWidth=Math.min(1024,renderer.capabilities.maxTextureSize);
      const texHeight=Math.ceil(field.tracks.length/4/texWidth);
      const texels=new Float32Array(texWidth*texHeight*4);
      texels.set(field.tracks);
      curves.value?.dispose();
      curves.value=new THREE.DataTexture(texels,texWidth,texHeight,THREE.RGBAFormat,THREE.FloatType);
      curves.value.needsUpdate=true;
      curveTextureSize.value.set(texWidth,texHeight);
      wetField.value?.dispose();
      const wet=field.wet;
      rings.value=wet.rings as typeof rings.value;
      wetField.value=new THREE.DataTexture(wet.pixels,wet.cols,wet.rows,THREE.RGBAFormat,THREE.FloatType);
      wetField.value.needsUpdate=true; gridSize.value.set(wet.cols,wet.rows);
      for(const mesh of coats){scene.remove(mesh);mesh.geometry.dispose();}
      coats.length=0;
      let first=0;
      for(const count of field.coatCounts){
        const geometry=new THREE.InstancedBufferGeometry();
        geometry.index=plane.index;
        geometry.setAttribute('position',plane.attributes.position);
        geometry.setAttribute('uv',plane.attributes.uv);
        const end=first+count;
        function attach(name:string,array:Float32Array|Uint8Array,size:number,dynamic=false){
          const attribute=new THREE.InstancedBufferAttribute(array.subarray(first*size,end*size),size,array instanceof Uint8Array);
          if(dynamic)attribute.setUsage(THREE.DynamicDrawUsage);
          geometry.setAttribute(name,attribute);
        }
        attach('pose',field.pose,4,true);attach('appearance',field.appearance,4,true);
        attach('shape',field.shape,3);attach('pigment',field.colours,3);
        attach('trackInfo',field.trackInfo,3);attach('deposit',field.heightMap,1);
        geometry.instanceCount=count;
        const mesh=new THREE.Mesh(geometry,material);
        mesh.frustumCulled=false;mesh.visible=false;
        scene.add(mesh);coats.push(mesh);first=end;
      }
      renderer.setPixelRatio(Math.min(window.devicePixelRatio,1.45));
      renderer.setSize(field.width,field.height,false);
      viewport.value.set(field.width,field.height);
      renderer.getDrawingBufferSize(bufferSize.value);
      for(const buffer of buffers)buffer.setSize(bufferSize.value.x,bufferSize.value.y);
    },
    draw() {
      wetField.value!.needsUpdate=true;
      finish.value=0;
      for(let i=0;i<coats.length;i++){
        const mesh=coats[i];
        mesh.geometry.attributes.pose.needsUpdate=true;
        mesh.geometry.attributes.appearance.needsUpdate=true;
        upperCoat.value=i;
        support.value=buffers[(i+1)%2].texture;
        renderer.setRenderTarget(buffers[i%2]);
        if(i===0)renderer.clear();else renderer.render(screen,camera);
        mesh.visible=true;renderer.render(scene,camera);mesh.visible=false;
      }
      renderer.setRenderTarget(null);
      support.value=buffers[(coats.length-1)%2].texture;finish.value=1;
      renderer.render(screen,camera);
    },
    dispose() {
      for(const mesh of coats)mesh.geometry.dispose();
      for(const buffer of buffers)buffer.dispose();
      quad.dispose();surface.dispose();plane.dispose();material.dispose();relief.dispose();
      curves.value?.dispose();wetField.value?.dispose();renderer.dispose();
    }
  };
}

// Tint the same three reference impressions for the Canvas renderer.
function makeSoftwareRenderer(element:HTMLCanvasElement,mono:boolean) {
  const ctx=element.getContext('2d',{alpha:true});
  if(!ctx)return null;
  const cellW=80,cellH=36;
  const sw=cellW*3,sh=cellH;
  const shade=new Float32Array(sw*sh),mask=new Uint8Array(sw*sh);
  const glints=document.createElement('canvas');
  glints.width=sw;glints.height=sh;
  const tints=new Map<number,HTMLCanvasElement>();
  let dpr=1;
  function sheet(r:number,g:number,b:number) {
    const key=(r<<16)|(g<<8)|b;
    const cached=tints.get(key);if(cached)return cached;
    const canvas=document.createElement('canvas');canvas.width=sw;canvas.height=sh;
    const context=canvas.getContext('2d')!, output=context.createImageData(sw,sh);
    for(let i=0;i<shade.length;i++){
      const o=i*4, light=shade[i];
      output.data[o]=r*light;output.data[o+1]=g*light;output.data[o+2]=b*light;output.data[o+3]=mask[i];
    }
    context.putImageData(output,0,0);tints.set(key,canvas);return canvas;
  }
  return {
    setAtlas(image:HTMLImageElement){
      const canvas=document.createElement('canvas');canvas.width=sw;canvas.height=sh;
      const c=canvas.getContext('2d')!;c.drawImage(image,0,0,sw,sh);
      const pixels=c.getImageData(0,0,sw,sh).data;
      const crests=c.createImageData(sw,sh);
      for(let i=0;i<shade.length;i++){
        const k=i*4;shade[i]=.80-(pixels[k]/255-.5)*.45+(pixels[k+1]/255-.5)*.44+(pixels[k+2]/255-.20)*.70;
        const edge=Math.min(1,Math.max(0,(pixels[k+3]/255-.12)/.70));
        mask[i]=Math.round(255*edge*edge*(3-2*edge));
        const cross=((Math.floor(i/sw)+.5)/sh)+.025*Math.sin((i%cellW)/cellW*7);
        const bell=(v:number)=>Math.exp(-v*v);
        shade[i]+=.12*bell((cross-.27)/.15)+.08*bell((cross-.71)/.12)-.11*bell((cross-.49)/.105);
        const height=pixels[k+2]/255;
        crests.data.set([252,252,252,pixels[k+3]*Math.max(0,Math.min(1,(height-.26)/.22))],k);
      }
      glints.getContext('2d')!.putImageData(crests,0,0);
    },
    layout(field:PaintMotion){
      dpr=Math.min(1.5,window.devicePixelRatio);
      element.width=Math.ceil(field.width*dpr);element.height=Math.ceil(field.height*dpr);
    },
    draw(field:PaintMotion){
      ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,element.width,element.height);
      const {pose,appearance,shape,colours}=field;
      for(let i=0;i<field.count;i++){
        const j=i*3,k=i*4,kind=Math.floor(shape[j+2]*3),lift=appearance[k+1]*.60;
        const bin=(v:number)=>Math.min(255,Math.round(v/32)*32);
        const r=bin(colours[j]*(1-lift)+(mono?245:255)*lift);
        const g=bin(colours[j+1]*(1-lift)+(mono?245:237)*lift);
        const b=bin(colours[j+2]*(1-lift)+(mono?245:194)*lift);
        const brush=sheet(r,g,b),length=shape[j]*appearance[k],h=shape[j+1];
        const tip=(shape[j+2]*3)%1;
        const strips=Math.max(3,Math.min(10,Math.ceil(length/10)));
        const width=length/strips, cs=pose[k+2],sn=pose[k+3],curve=field.tracks;
        const seed=(shape[j+2]*61.73)%1;
        for(let strip=0;strip<strips;strip++){
          const column=(strip+.5)/strips;
          const tTip=Math.min(1,Math.max(0,(column-.66)/.29));
          const height=tip<.14 ? h*(1-(.51+.18*tip/.14)*tTip*tTip*(3-2*tTip)) : h;
          const t=(appearance[k+3]+(column-.5)*length*field.trackInfo[j+1])*trackSegments;
          const index=Math.min(trackSegments-1,Math.max(0,Math.floor(t))),f=t-index;
          const n=(field.trackInfo[j]+index)*4;
          const x=curve[n]+(curve[n+4]-curve[n])*f,y=curve[n+1]+(curve[n+5]-curve[n+1])*f;
          const tx=curve[n+2]+(curve[n+6]-curve[n+2])*f,ty=curve[n+3]+(curve[n+7]-curve[n+3])*f;
          let dx=cs*tx-sn*ty,dy=sn*tx+cs*ty;
          const px=pose[k]+cs*x-sn*y,py=pose[k+1]+sn*x+cs*y;
          const stretch=4, fluid=field.wet;
          const ox=fluid.offset(px,py,0),oy=fluid.offset(px,py,1);
          const depth=fluid.offset(px,py,2);
          const aheadX=px+dx*stretch,aheadY=py+dy*stretch;
          dx+=(fluid.offset(aheadX,aheadY,0)-ox)/stretch;
          dy+=(fluid.offset(aheadX,aheadY,1)-oy)/stretch;
          ctx.setTransform(dpr*dx,dpr*dy,-dpr*dy,dpr*dx,dpr*(px+ox-.18*depth),dpr*(py+oy-.54*depth));
          const sx=(kind+strip/strips)*cellW,sy=0;
          ctx.globalAlpha=appearance[k+2];
          ctx.drawImage(brush,sx,sy,cellW/strips,cellH,-width/2,-height/2,width+.22,height);
          const along=(column-(.29+.42*seed))/(.105+.135*((seed*7)%1));
          if(Math.abs(along)<1.5){
            const lx=field.width*.66-px,ly=field.height*.43-py;
            const lightSide=(-dy*lx+dx*ly)/Math.hypot(lx,ly,.46*Math.min(field.width,field.height));
            ctx.globalAlpha*=Math.exp(-2*along*along)*(.18+.14*lightSide)*Math.min(1.65,.83+.16*field.heightMap[i]+.08*depth);
            ctx.drawImage(glints,sx,sy,cellW/strips,cellH,-width/2,-height/2,width+.22,height);
          }
        }
      }
      ctx.setTransform(dpr,0,0,dpr,0,0);
      ctx.globalAlpha=1;
      const rings=field.wet.rings;
      for(let i=0;i<rings.length;i+=4){
        const x=rings[i],y=rings[i+1],r=rings[i+2],power=rings[i+3];
        if(power<.001)continue;
        const width=Math.min(r,6+r*.028);
        const gradient=ctx.createRadialGradient(x,y,r-width,x,y,r+width);
        gradient.addColorStop(0,'transparent');
        gradient.addColorStop(.23,`rgba(8,12,23,${power*.09})`);
        gradient.addColorStop(.57,`rgba(252,245,227,${power*.24})`);
        gradient.addColorStop(1,'transparent');
        ctx.fillStyle=gradient;ctx.fillRect(x-r-width,y-r-width,2*(r+width),2*(r+width));
      }
    },
    dispose(){tints.clear();}
  };
}

export function PaintField({monochrome=false,paused=false}: {monochrome?:boolean;paused?:boolean}) {
  const canvas=useRef<HTMLCanvasElement>(null);
  const pause=useRef(paused);
  pause.current=paused;
  useEffect(()=>{
    const element=canvas.current!;
    const gpu=makeRenderer(element,monochrome);
    const renderer=gpu??makeSoftwareRenderer(element,monochrome);
    if(!renderer) return;
    let images: PaintImages | undefined, field: PaintMotion | undefined;
    let disposed=false, raf=0, previous=0, time=0, redraw=true;
    let bounds=element.getBoundingClientRect();
    let active=false, lastEvent=0, pointerX=0, pointerY=0;
    const input: PaintInput={x:0,y:0,vx:0,vy:0,weight:0};
    let screenX=0, screenY=0;

    function layout() {
      bounds=element.getBoundingClientRect();
      if(!bounds.width || !bounds.height) return;
      if(!monochrome){
        const {uSpan,vSpan,uStart,vStart}=skyWindow(bounds.width,bounds.height);
        const frame=element.parentElement!;
        const w=bounds.width/uSpan,h=bounds.height/vSpan;
        frame.style.setProperty('--paint-width',w+'px');frame.style.setProperty('--paint-height',h+'px');
        frame.style.setProperty('--paint-left',-uStart*w+'px');frame.style.setProperty('--paint-top',-vStart*h+'px');
      }
      if(!images) return;
      if(field?.width===bounds.width && field.height===bounds.height) return;
      field=new PaintMotion(bounds.width,bounds.height,monochrome,images,!gpu);
      renderer!.layout(field);
      redraw=true;
    }
    const resize=new ResizeObserver(layout);
    resize.observe(element);
    Promise.all([getPaintImages(),loadAtlas()]).then(([data,atlas])=>{ if(!disposed) { images=data; renderer.setAtlas(atlas); layout(); } }).catch(()=>{ /* Keep the static underpainting on asset failure. */ });

    function locate() {
      pointerX=screenX-bounds.left; pointerY=screenY-bounds.top;
      return pointerX>=0 && pointerY>=0 && pointerX<=bounds.width && pointerY<=bounds.height;
    }
    function track(event: PointerEvent) {
      if(!event.isPrimary) return;
      const now=performance.now();
      const dt=Math.max(.016,Math.min(.12,(now-lastEvent)/1000));
      const prevX=screenX, prevY=screenY;
      screenX=event.clientX; screenY=event.clientY;
      if(!locate()){ active=false; return; }
      if(active) {
        const fraction=1-Math.exp(-dt*24);
        input.vx+=(THREE.MathUtils.clamp((screenX-prevX)/dt,-900,900)-input.vx)*fraction;
        input.vy+=(THREE.MathUtils.clamp((screenY-prevY)/dt,-900,900)-input.vy)*fraction;
      } else {
        input.x=pointerX; input.y=pointerY; input.vx=0; input.vy=0;
      }
      if(!pause.current)field?.wet.contact(pointerX,pointerY,Math.hypot(input.vx,input.vy),!active);
      lastEvent=now; active=true;
    }
    function leave(){ active=false; }
    function lift(event: PointerEvent){ if(event.pointerType!=='mouse') leave(); }
    function scroll(){ bounds=element.getBoundingClientRect(); if(active) active=locate(); }
    function visibility(){ if(document.hidden) leave(); previous=0; }
    function frame(now: number) {
      raf=requestAnimationFrame(frame);
      if(!field || document.hidden){ previous=0; return; }
      const elapsed=previous ? (now-previous)/1000 : .033;
      if(elapsed < (gpu ? .014 : .031)) return;
      previous=now;
      if(pause.current && !redraw) return;
      const dt=Math.min(.09,elapsed);
      if(!pause.current) {
        time+=dt;
        const catchUp=1-Math.exp(-dt*25);
        input.x+=(pointerX-input.x)*catchUp; input.y+=(pointerY-input.y)*catchUp;
        input.weight+=((active?1:0)-input.weight)*(1-Math.exp(-dt*(active?14:5.5)));
        if(now-lastEvent>32) { const decay=Math.exp(-dt*10); input.vx*=decay; input.vy*=decay; }
      }
      field.advance(time,pause.current?0:dt,input);
      renderer!.draw(field);
      if(redraw) element.dataset.ready='true';
      redraw=false;
    }
    raf=requestAnimationFrame(frame);
    window.addEventListener('pointermove',track,{passive:true});
    window.addEventListener('pointerdown',track,{passive:true});
    window.addEventListener('pointerup',lift);
    window.addEventListener('pointercancel',leave);
    window.addEventListener('blur',leave);
    window.addEventListener('scroll',scroll,{passive:true});
    document.documentElement.addEventListener('pointerleave',leave);
    document.addEventListener('visibilitychange',visibility);
    return ()=>{
      disposed=true; cancelAnimationFrame(raf); resize.disconnect(); renderer.dispose();
      delete element.dataset.ready;
      window.removeEventListener('pointermove',track);
      window.removeEventListener('pointerdown',track);
      window.removeEventListener('pointerup',lift);
      window.removeEventListener('pointercancel',leave);
      window.removeEventListener('blur',leave);
      window.removeEventListener('scroll',scroll);
      document.documentElement.removeEventListener('pointerleave',leave);
      document.removeEventListener('visibilitychange',visibility);
    };
  },[monochrome]);
  return <canvas ref={canvas} className="paint-field" aria-hidden="true"/>;
}
