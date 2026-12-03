// Two stable, lightly bowed pencil passes. Coordinates remain inside the measured
// bounds; no random paths are generated while a card is animated or recycled.
export function pencilRadius(width:number,height:number,radius:number) {
  return Math.max(1,Math.min(radius>=24?radius*1.5:radius,Math.max(1,(Math.min(width,height)-8)/2)));
}
export function pencilPaths(width:number,height:number,radius:number,seed=17):string[] {
  if(!Number.isFinite(width)||!Number.isFinite(height)||width<8||height<8)return [];
  const r=pencilRadius(width,height,radius);
  return [0,1].map(pass=>{
    let state=(seed+pass*9431+Math.round(width)*13+Math.round(height)*7)>>>0;
    const jitter=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return (state/4294967296-.5)*3.8;};
    const x=3+pass*.3,y=3+pass*.2,w=width-6-pass*.6,h=height-6-pass*.4;
    const f=(v:number)=>Number(v.toFixed(2));
    const point=(a:number,b:number)=>`${f(a)},${f(b)}`;
    // Corners bow continuously into slightly curved sides, rather than joining
    // copied quarter-circle rasters to ruler-straight vertical strips.
    return `M ${point(x+r,y)} C ${point(x+w*.43,y+jitter())} ${point(x+w*.66,y+jitter())} ${point(x+w-r,y)} C ${point(x+w-r*.45,y+jitter())} ${point(x+w+jitter(),y+r*.45)} ${point(x+w,y+r)} C ${point(x+w+jitter(),y+h*.42)} ${point(x+w+jitter(),y+h*.66)} ${point(x+w,y+h-r)} C ${point(x+w+jitter(),y+h-r*.45)} ${point(x+w-r*.45,y+h+jitter())} ${point(x+w-r,y+h)} C ${point(x+w*.64,y+h+jitter())} ${point(x+w*.39,y+h+jitter())} ${point(x+r,y+h)} C ${point(x+r*.45,y+h+jitter())} ${point(x+jitter(),y+h-r*.45)} ${point(x,y+h-r)} C ${point(x+jitter(),y+h*.66)} ${point(x+jitter(),y+h*.34)} ${point(x,y+r)} C ${point(x+jitter(),y+r*.45)} ${point(x+r*.45,y+jitter())} ${point(x+r,y)} Z`;
  });
}
