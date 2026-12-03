import {asset} from './assets';
import {WetPaint} from './wet-paint';
import {skyWindow} from './sky-window';

// A stroke carries its pigment along a short streamline sampled from the painting.
const brushLengths = [4.65, 4.15, 3.45];
const brushWidths  = [2.05, 1.85, 2.40];
export const trackSegments = 16;
export const trackNodes = trackSegments+1;
const tau = Math.PI * 2;
const starCentres = [[78,24,47],[180,17,21],[271,14,39],[327,37,24],[387,-3,24],
  [489,52,47],[186,109,36],[259,209,23],[566,146,45],[736,103,90],[29,289,17],[101,302,24],[282,339,55]];
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
function smooth(v: number) { const n = clamp01(v); return n*n*(3-2*n); }

export type PaintInput = { x: number; y: number; vx: number; vy: number; weight: number };
export type PaintImages = { colour: ImageData; direction: ImageData; regions: ImageData; fullPainting?: boolean };

async function readImage(url: string, paintedRegion=false) {
  const image = new Image();
  image.src = url;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = paintedRegion ? 1885 : image.naturalWidth;
  canvas.height = paintedRegion ? 1410 : image.naturalHeight;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(image, paintedRegion?17:0, paintedRegion?12:0, canvas.width,canvas.height, 0,0,canvas.width,canvas.height);
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

let imageData: Promise<PaintImages> | undefined;
export function getPaintImages() {
  imageData ??= Promise.all([readImage(asset('paint/starry-night-original.jpg'),true), readImage(asset('paint/brush-direction.png')), readImage(asset('paint/impasto-regions.png'))])
    .then(([colour, direction, regions]) => ({colour, direction, regions})).catch(error => { imageData = undefined; throw error; });
  return imageData;
}

function wrap(n: number, size: number) { return n-size*Math.floor(n/size); }

function pixel(image: ImageData, u: number, v: number) {
  return 4 * (Math.min(image.width-1, Math.floor(clamp01(u)*image.width))
    + Math.min(image.height-1, Math.floor(clamp01(v)*image.height))*image.width);
}

export class PaintMotion {
  readonly count: number;
  readonly pose: Float32Array;  // translation and rotation from the traced curve into screen space
  readonly appearance: Float32Array;  // length scale, lift, opacity, position on the curve
  readonly shape: Float32Array;  // brush length, width, bristle seed
  readonly colours: Uint8Array;
  readonly tracks: Float32Array;  // x, y and unit tangent at each traced node
  readonly trackInfo: Float32Array;  // first node, inverse arc length, fraction traversed by the centre
  private readonly timing: Float32Array;
  private readonly fold: Float32Array;
  readonly wet: WetPaint;
  readonly coatCounts: number[];
  readonly heightMap: Float32Array;
  private readonly offset: Float32Array;

  constructor(readonly width: number, readonly height: number, readonly mono: boolean, images: PaintImages, software: boolean) {
    const spacing = Math.max(mono ? 9 : 6.1, Math.sqrt(width*height/(software ? 11000 : 29500)));
    const cols = Math.ceil(width/spacing), rows = Math.ceil(height/spacing);
    const cells = cols*rows;
    const paintedCells=cells-Math.floor((cells+1)/4);
    this.count = mono ? Math.ceil(paintedCells/2) : paintedCells;
    this.pose = new Float32Array(this.count*4);
    this.shape = new Float32Array(this.count*3);
    this.appearance = new Float32Array(this.count*4);
    this.colours = new Uint8Array(this.count*3);
    this.tracks = new Float32Array(this.count*trackNodes*4);
    this.trackInfo = new Float32Array(this.count*3);
    this.timing = new Float32Array(this.count*2);
    this.fold = new Float32Array(this.count*2);
    this.wet = new WetPaint(width,height);
    const baseCount=this.count;
    const weight=new Float32Array(baseCount);
    const reliefAccent=new Float32Array(baseCount);
    const raised:number[]=[], crowns:number[]=[];
    const croppedStars=starCentres.map(([x,y,r])=>[
      (x/800-skyWindow(width,height).uStart)*width/skyWindow(width,height).uSpan,
      (y/600-skyWindow(width,height).vStart)*height/skyWindow(width,height).vSpan,
      r/800*width/skyWindow(width,height).uSpan
    ]);
    let state = 193;
    function rand() { state = (Math.imul(1664525,state)+1013904223)>>>0; return state/4294967296; }
    // Interleave the paint layers so a horizontal row never cuts off the ends of all its neighbours.
    const layers=Uint32Array.from({length:this.count},(_,i)=>i);
    for(let i=layers.length-1;i>0;i--){
      const j=Math.floor(rand()*(i+1)),previous=layers[i];
      layers[i]=layers[j];layers[j]=previous;
    }
    state=193;
    const {colour, direction} = images;
    const crop = images.fullPainting ? {uStart:0,vStart:0,uSpan:1,vSpan:1} : skyWindow(width,height);
    const aspect = (height/direction.height/crop.vSpan)/(width/direction.width/crop.uSpan);
    const tangentAt = (x: number, y: number, refX: number, refY: number) => {
      if(mono) {
        // A continuous diagonal flow with gently bending bands across the exhibition.
        const tilt=-.66+.45*Math.sin((x-.38*y)/51+.8*Math.sin(y/96));
        const n=Math.hypot(1,tilt);
        return [1/n,tilt/n];
      }
      const gx=clamp01(crop.uStart+x/width*crop.uSpan)*(direction.width-1);
      const gy=clamp01(crop.vStart+y/height*crop.vSpan)*(direction.height-1);
      const ix=Math.floor(gx),iy=Math.floor(gy),fx=gx-ix,fy=gy-iy;
      const a=(iy*direction.width+ix)*4, b=a+(ix+1<direction.width?4:0);
      const dyRow=iy+1<direction.height ? direction.width*4 : 0;
      const data=direction.data;
      // Interpolate double angles (an unoriented line field) before choosing its sign.
      const channel=(c:number)=>(1-fy)*((1-fx)*data[a+c]+fx*data[b+c])
        +fy*((1-fx)*data[a+dyRow+c]+fx*data[b+dyRow+c])-127.5;
      const angle = Math.atan2(channel(1),channel(0))*.5;
      let dx = Math.cos(angle), dy = Math.sin(angle)*aspect;
      const n = Math.hypot(dx,dy) * (dx*refX+dy*refY < 0 ? -1 : 1);
      return [dx/n,dy/n];
    };
    let omittedCell = -1, retained = 0, candidates = 0;
    for (let cell=0; cell<cells; cell++) {
      const u = (cell%cols + .5 + (rand()-.5)*.48)/cols;
      const v = (Math.floor(cell/cols) + .5 + (rand()-.5)*.48)/rows;
      const seed = rand(), grain = rand(), sizeVariation = rand(), phaseJitter = rand();
      // Keep three marks per four cells, with a different gap in each group.
      if (cell%4===0) {
        const groupSize = Math.min(4,cells-cell);
        omittedCell = groupSize>=3 ? cell+Math.floor(phaseJitter*groupSize) : -1;
      }
      if (cell===omittedCell) continue;
      if(mono && candidates++%2===1) continue;
      const i = layers[retained++];
      const x = u*width, y = v*height;
      const j = i*3, pathStart = i*trackNodes*4;
      const kind=Math.min(2,Math.floor(seed*3));
      const size=(.67+1.15*Math.pow(sizeVariation,1.8))*spacing;
      let length=brushLengths[kind]*size*2;
      const regionPixel=pixel(images.regions,crop.uStart+u*crop.uSpan,crop.vStart+v*crop.vSpan);
      const region=mono ? .24 : images.regions.data[regionPixel]/255;
      reliefAccent[i]=mono ? 0 : images.regions.data[regionPixel+1]/255;
      weight[i]=region;
      if ((seed*31.87)%1 < .08+.65*region**1.25) {
        raised.push(i);
        if((grain*9.33)%1 < .11+.65*region) crowns.push(i);
      }
      let orbit=0, ox=0, oy=0, orbitRadius=0;
      if(!mono && !images.fullPainting) for(const [cx,cy,r] of croppedStars){
        const rx=x-cx, ry=y-cy, d=Math.hypot(rx,ry);
        const strength=smooth((1.28-d/r)/.63);
        if(strength>orbit){
          orbit=strength; orbitRadius=Math.max(6,d); ox=-ry/(d||1); oy=rx/(d||1);
        }
      }
      if(orbit>0) length+=(Math.min(length,orbitRadius*1.96)-length)*orbit;
      // A few finer bristle marks thread between the broad deposits of paint.
      const widthSample=(grain*17)%1;
      const widthScale=widthSample<.19 ? .59+.20*(widthSample/.19) : 1;
      this.shape.set([length,Math.min(length*.42,brushWidths[kind]*size*1.125*widthScale),seed],j);
      const travel=mono ? 0 : (22+seed*15)*(.63+.37*Math.min(1,width/690));
      // Include the full dab at maximum stretch, as well as its entire idle travel.
      const span=travel+length*1.48,stepLength=span/trackSegments;
      this.trackInfo.set([i*trackNodes,1/span,travel/span],j);
      const start=tangentAt(x,y,orbit>0?ox:1,orbit>0?oy:-.12);
      const blendedX=start[0]*(1-orbit)+ox*orbit, blendedY=start[1]*(1-orbit)+oy*orbit;
      const mag=Math.hypot(blendedX,blendedY)||1;
      const mid=trackSegments/2;
      // Fit one circular arc to the local field. The turn cannot reverse within a dab.
      const probe=length*.35;
      const dx=blendedX/mag,dy=blendedY/mag;
      const before=tangentAt(x-dx*probe,y-dy*probe,dx,dy);
      const after=tangentAt(x+dx*probe,y+dy*probe,dx,dy);
      const turn=Math.atan2(before[0]*after[1]-before[1]*after[0],before[0]*after[0]+before[1]*after[1]);
      const minTurn=kind===0 ? .10 : .28;
      const bend=(turn<0?-1:1)*Math.max(minTurn,Math.min(1.55,Math.abs(turn)*span/(2*probe)));
      const curvature=(1-orbit)*bend/span + orbit/Math.max(6,orbitRadius);
      const radius=1/(Math.abs(curvature)<.00001?.00001:curvature);
      for(let n=0;n<trackNodes;n++){
        const angle=(n-mid)*stepLength/radius;
        const sn=Math.sin(angle),cs=Math.cos(angle);
        const along=radius*sn, across=radius*(1-cs);
        this.tracks.set([x+dx*along-dy*across,y+dy*along+dx*across,dx*cs-dy*sn,dy*cs+dx*sn],pathStart+4*n);
      }
      const colourPixel = pixel(colour,crop.uStart+u*crop.uSpan,crop.vStart+v*crop.vSpan);
      const vein = .5 + .28*Math.sin(u*18+v*13+1.8*Math.sin(v*8)) + .17*Math.cos(u*27-v*21);
      const value = grain*.63+vein*.37;
      const grey = value < .36 ? 6+grain*21 : value < .62 ? 40+grain*59 :
                   value < .82 ? 98+grain*58 : 204+grain*46;
      const rgb=colour.data;
      const luminance=.2126*rgb[colourPixel]+.7152*rgb[colourPixel+1]+.0722*rgb[colourPixel+2];
      const blue=smooth((rgb[colourPixel+2]-rgb[colourPixel])/42)*smooth((rgb[colourPixel+2]-rgb[colourPixel+1])/24);
      for(let c=0;c<3;c++){
        const saturated=luminance+(1.34+.61*blue)*(rgb[colourPixel+c]-luminance);
        const gain=c===0 ? 1-.19*blue : c===1 ? 1-.17*blue : 1+.035*blue;
        this.colours[j+c]=mono ? grey : Math.round(Math.max(0,Math.min(255,(saturated*gain-98)*1.12+98)));
      }
      // Close neighbours share phase so the lattice keeps its folds as it flows.
      this.timing[2*i]=1.5+u*5.4+v*3.1+.32*Math.sin(u*11-v*6)+phaseJitter*.34;
      this.timing[2*i+1]=mono ? (6+seed*6) : (.19+.012*Math.sin(9*u+6*v));
      // Two travelling fronts bend neighbouring rows in phase.
      this.fold[2*i]=tau*(1.85*u+1.55*v)+1.45*Math.sin(6.4*u-2.7*v);
      this.fold[2*i+1]=tau*(1.05*u-2.1*v)+1.1*Math.cos(4.1*v+1.7*u);
    }
    this.count=baseCount+raised.length+crowns.length;
    this.coatCounts=[baseCount,raised.length,crowns.length];
    this.heightMap=new Float32Array(this.count);
    this.offset=new Float32Array(this.count*2);
    const origin=Array.from({length:baseCount},(_,i)=>i).concat(raised,crowns);
    const extend=(data:Float32Array,columns:number)=>{
      const out=new Float32Array(this.count*columns);
      origin.forEach((parent,i)=>out.set(data.subarray(parent*columns,(parent+1)*columns),i*columns));
      return out;
    };
    this.pose=new Float32Array(this.count*4);
    this.appearance=new Float32Array(this.count*4);
    this.trackInfo=extend(this.trackInfo,3);
    this.shape=extend(this.shape,3);
    this.fold=extend(this.fold,2);
    this.timing=extend(this.timing,2);
    const colourLayers=new Uint8Array(this.count*3);
    origin.forEach((parent,i)=>{
      const level=i<baseCount?0:i<baseCount+raised.length?1:2;
      const w=weight[parent], p=parent*3, j=i*3;
      this.heightMap[i]=(.56+w*.67)*(1+level*.84)*(1+.21*reliefAccent[parent]);
      const gain=level ? .91+rand()*.23 : 1;
      for(let c=0;c<3;c++) colourLayers[j+c]=Math.min(255,Math.round(this.colours[p+c]*gain));
      if(!level) return;
      const halfWidth=this.shape[p+1]*.5;
      this.shape[j]*=level===1?.79:.58;
      this.shape[j+1]*=level===1?.53:.27;
      // The crest remains seated in the same deposit as its wider underlayer.
      this.offset[i*2]=(level===1?-.21:.14)*halfWidth;
      this.offset[i*2+1]=(level===1?.12:-.05)*this.shape[p];
    });
    this.colours=colourLayers;
  }

  advance(time: number, dt: number, input: PaintInput) {
    const {width,height,mono,tracks,pose,shape,appearance} = this;
    const radius = Math.max(74, Math.min(150, Math.min(width,height)*.26));
    const scale = Math.min(1, Math.min(width,height)/490);
    this.wet.step(dt,input.x,input.y,input.vx,input.vy,input.weight);
    for (let i=0; i<this.count; i++) {
      const j=i*3, k=i*4, q=i*2, path=this.trackInfo[j]*4;
      const seed=shape[j+2], speed=this.timing[q+1];
      const a=this.fold[q]-time*.92, b=this.fold[q+1]+time*.69;
      const wave=Math.sin(a), crossWave=Math.sin(b);
      const crest = Math.pow(Math.max(0, .77*wave+.23*crossWave),3);
      const phase=mono ? .5 : .5+.5*Math.sin(tau*this.timing[q]+time*(.90+speed*.45));
      const centre=.5+(phase-.5)*this.trackInfo[j+2]+this.offset[q+1]*this.trackInfo[j+1];
      const t=centre*trackSegments,index=Math.min(trackSegments-1,Math.floor(t)),mix=t-index;
      const n=path+index*4;
      const bx=tracks[n]+(tracks[n+4]-tracks[n])*mix,by=tracks[n+1]+(tracks[n+5]-tracks[n+1])*mix;
      const tx=tracks[n+2]+(tracks[n+6]-tracks[n+2])*mix,ty=tracks[n+3]+(tracks[n+7]-tracks[n+3])*mix;
      let x=bx,y=by;
      if(mono){
        x=wrap(bx+time*speed*.82,width)+scale*wave*2.7;
        y=wrap(by-time*speed*.57,height)+scale*crossWave*1.8;
      } else {
        const drift=scale*(wave*1.35+crossWave*.6);
        x-=ty*drift;y+=tx*drift;
      }
      const distance=Math.hypot(input.x-x,input.y-y);
      const light=input.weight*smooth(1-distance/radius);
      pose[k]=x-bx-ty*this.offset[q];
      pose[k+1]=y-by+tx*this.offset[q];
      pose[k+2]=1; pose[k+3]=0;
      appearance[k]=1+.025*crest+.16*light;
      appearance[k+1]=.02*crest+.24*light;
      appearance[k+2]=1;appearance[k+3]=centre;
    }
  }
}
