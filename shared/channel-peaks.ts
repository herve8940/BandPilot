import {sustainedResonance,type Resonance} from './resonance-tracker.js';

export const PEAK_MEMORY_MS=30000;
export const CHANNEL_NOTCH={gainDb:-2,q:6} as const;
export type ChannelPeak=Resonance&{anchor:number};
type Frame={bands:number[];at:number};

function median(a:number,b:number,c:number){return a+b+c-Math.min(a,b,c)-Math.max(a,b,c);}

/** Follow independent narrow peaks on one input. A stationary musical note can
 * satisfy these criteria too. Observations survive silence so the operator can
 * turn down a ringing monitor before reading the proposal. */
export class ChannelPeaks {
 private tracks:ChannelPeak[]=[];
 private observations=new Map<number,ChannelPeak>();
 private lastAt=-Infinity;

 update({bands,at}:Frame,now:number){
  if(!Number.isFinite(at)||at<=this.lastAt||at>now||now-at>=1500||
     bands.length!==100||!bands.every(Number.isFinite))return;
  this.lastAt=at;
  const candidates:ChannelPeak[]=[];
  for(let bin=4;bin<96;bin++){
   const db=bands[bin]!,hz=20*1000**(bin/99);
   if(hz<40||hz>12500||db< -55||db<bands[bin-1]!||db<=bands[bin+1]!)continue;
   const left=median(bands[bin-4]!,bands[bin-3]!,bands[bin-2]!);
   const right=median(bands[bin+2]!,bands[bin+3]!,bands[bin+4]!);
   const prominence=db-Math.max(left,right);
   if(prominence>=8)candidates.push({bin,hz,db,prominence,anchor:bin,since:at,at,frames:1});
  }
  candidates.sort((a,b)=>b.prominence-a.prominence);
  const next:ChannelPeak[]=[];
  for(const peak of candidates){
   if(next.some(other=>Math.abs(peak.bin-other.bin)<=2))continue;
   const prior=this.tracks.find(other=>Math.abs(other.anchor-peak.bin)<=1&&Math.abs(other.bin-peak.bin)<=1&&at-other.at<=1000);
   if(prior){peak.anchor=prior.anchor;peak.since=prior.since;peak.frames=prior.frames+1;}
   next.push(peak);
   if(sustainedResonance(peak)){
    for(const anchor of this.observations.keys())if(Math.abs(anchor-peak.anchor)<=1)this.observations.delete(anchor);
    this.observations.set(peak.anchor,peak);
   }
  }
  this.tracks=next;
 }

 current(now:number){
  return this.tracks.filter(p=>now-p.at<1000&&sustainedResonance(p));
 }

 recent(now:number){
  return [...this.observations.values()].filter(p=>now-p.at<PEAK_MEMORY_MS)
   .sort((a,b)=>b.at-a.at||b.prominence-a.prominence).slice(0,3);
 }
}
