import {skyWindow} from './sky-window';
const paintedStars=[[23.2,18.1],[61.6,8.45],[70.8,24.4],[35.45,56.1],[32.25,34.5],[92,17],[13,49],[46,29],[80,47]];
export function layout(width:number,height:number,count:number){
  const left=Math.min(100,width/2),right=width-left,top=100,bottom=Math.max(top,height-210);
  const columns=Math.max(1,Math.floor(width/210)),rows=Math.max(1,Math.floor((bottom-top)/110)+1),capacity=columns*rows;
  const cells=Array.from({length:capacity},(_,i)=>({x:columns===1?width/2:left+(i%columns)*(right-left)/(columns-1),y:rows===1?(top+bottom)/2:top+Math.floor(i/columns)*(bottom-top)/(rows-1)}));
  const wanted=Math.min(count,capacity),slots:{x:number;y:number}[]=[];
  const {uSpan,vSpan,uStart,vStart}=skyWindow(width,height);
  const fit=(x:number,y:number)=>slots.every(p=>Math.abs(x-p.x)>=190||Math.abs(y-p.y)>=95);
  for(const [u,v] of paintedStars){if(slots.length===wanted)break;const x=(u/100-uStart)*width/uSpan,y=(v/100-vStart)*height/vSpan;if(x>=left&&x<=right&&y>=top&&y<=bottom&&fit(x,y))slots.push({x,y});}
  for(const p of cells){if(slots.length===wanted)break;if(fit(p.x,p.y))slots.push(p);}
  return {capacity,slots:slots.length===wanted?slots:cells.slice(0,wanted)};
}
