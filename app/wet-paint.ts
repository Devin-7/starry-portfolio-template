export const rippleSlots = 6;
const rippleLife = 2.6;
// Each ripple keeps its contact point in CSS pixels as the pointer moves away.
// All coats share a screen-space displacement field, so neighbouring bristles shear together.
export class WetPaint {
  readonly cols: number;
  readonly rows: number;
  readonly pixels: Float32Array;
  readonly rings = new Float32Array(rippleSlots*4); // origin x/y, radius, strength
  private readonly ringAges = new Float32Array(rippleSlots).fill(rippleLife);
  private readonly ringPower = new Float32Array(rippleSlots);
  private ringIndex = 0;
  private sinceRing = rippleLife;
  private ringX = 0;
  private ringY = 0;
  private velocity: Float32Array;
  private lastX = 0;
  private lastY = 0;
  private following = false;

  constructor(readonly width:number, readonly height:number) {
    this.cols = Math.ceil(width/14)+1;
    this.rows = Math.ceil(height/14)+1;
    this.pixels = new Float32Array(this.cols*this.rows*4);
    this.velocity = new Float32Array(this.cols*this.rows*2);
  }

  contact(x:number,y:number,speed:number,entering:boolean) {
    const travelled=Math.hypot(x-this.ringX,y-this.ringY);
    if(!entering && (this.sinceRing<.56 || travelled<28)) return;
    const i=this.ringIndex;
    this.ringIndex=(i+1)%rippleSlots;
    this.rings[i*4]=this.ringX=x;
    this.rings[i*4+1]=this.ringY=y;
    this.ringAges[i]=0;
    this.ringPower[i]=.73+.27*Math.min(1,speed/690);
    this.sinceRing=0;
  }

  step(dt:number, x:number, y:number, vx:number, vy:number, weight:number) {
    if (!dt) return;
    this.sinceRing+=dt;
    const propagation=Math.min(48,Math.max(35,this.width*.047));
    for(let i=0;i<rippleSlots;i++){
      const age=Math.min(rippleLife,this.ringAges[i]+dt);
      this.ringAges[i]=age;
      this.rings[i*4+2]=5+propagation*age;
      this.rings[i*4+3]=this.ringPower[i]*Math.min(1,age/.16)*(1-age/rippleLife)**1.35;
    }
    const ax = this.following ? this.lastX : x, ay = this.following ? this.lastY : y;
    const sx = x-ax, sy = y-ay, span = sx*sx+sy*sy;
    const radius = Math.min(106,Math.max(67,this.width*.09));
    const follow = 1-Math.exp(-dt*11);
    const motion=Math.min(1,Math.hypot(vx,vy)/700);
    const spring = 1-Math.exp(-dt*4.9);
    for(let row=0;row<this.rows;row++) for(let col=0;col<this.cols;col++) {
      const k=(row*this.cols+col)*4, v=k/2;
      const px=col*this.width/(this.cols-1), py=row*this.height/(this.rows-1);
      const t=Math.min(1,Math.max(0,((px-ax)*sx+(py-ay)*sy)/(span+.001)));
      const dx=ax+sx*t-px, dy=ay+sy*t-py;
      const q=(dx*dx+dy*dy)/(radius*radius);
      const fall=Math.max(0,1-q);
      const w=fall*fall*weight;
      // The local centre follows the nib. A narrow velocity wake stretches one end
      // of a long mark before its other end enters the disturbance.
      const targetX=w*(dx*.69 + vx*.045);
      const targetY=w*(dy*.69 + vy*.045);
      // A shallow depression with a rounded shoulder, strongest during a sweep.
      const radiusFraction=Math.sqrt(q);
      const shoulder=Math.max(0,1-Math.abs(radiusFraction-.44)/.28);
      const relief=w*(2.7*shoulder*shoulder-1.6*fall)*(1+motion*.48);
      this.pixels[k+2]+=(relief-this.pixels[k+2])*(1-Math.exp(-dt*(w>.02?12:4.9)));
      this.velocity[v]+=(targetX-this.velocity[v])*follow;
      this.velocity[v+1]+=(targetY-this.velocity[v+1])*follow;
      const ease=w>.03 ? 1-Math.exp(-dt*16) : spring;
      this.pixels[k]+=(this.velocity[v]-this.pixels[k])*ease;
      this.pixels[k+1]+=(this.velocity[v+1]-this.pixels[k+1])*ease;
    }
    this.lastX=x; this.lastY=y; this.following=weight>.05;
  }

  offset(x:number,y:number,channel:number) {
    const gx=Math.max(0,Math.min(this.cols-1,x/this.width*(this.cols-1)));
    const gy=Math.max(0,Math.min(this.rows-1,y/this.height*(this.rows-1)));
    const col=Math.min(this.cols-2,Math.floor(gx)), row=Math.min(this.rows-2,Math.floor(gy));
    const index=(row*this.cols+col)*4+channel, next=index+this.cols*4;
    const u=gx-col, v=gy-row, data=this.pixels;
    return (1-v)*(data[index]*(1-u)+data[index+4]*u)+v*(data[next]*(1-u)+data[next+4]*u);
  }
}
