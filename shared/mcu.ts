/** Mackie Control main unit: eight channel strips and one master fader. */
export const MCU_HEADER=[0xf0,0,0,0x66,0x14];
export const mcuSysEx=(...body:number[])=>[...MCU_HEADER,...body,0xf7];
const thresholds=[-60,-50,-40,-30,-20,-14,-10,-8,-6,-4,-2,0];
export function mcuMeter(index:number,db:number|undefined){
 const level=db===undefined||!Number.isFinite(db)?0:thresholds.filter(n=>db>=n).length;
 return [0xd0,index*16+level];
}
export function mcuLabel(index:number,label:string){
 const ascii=label.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^ -~]/g,'?').slice(0,7).padEnd(7);
 return mcuSysEx(0x12,index*7,...Array.from(ascii,c=>c.charCodeAt(0)));
}
export function mcuMotor(index:number,value:number){
 const position=Math.round(Math.min(1,Math.max(0,value))*16383);
 return [0xe0+index,position&127,position>>7];
}
type Desk={values:Record<string,string|number>;meters:number[];selected:number;channels:number;buses?:number;rehearsal?:boolean};
export class McuSurface {
 bank=0;
 mix=0;
 private encoderMode:'pan'|'sends'='pan';
 private touched=new Set<number>();
 private held=new Set<number>();
 private last=new Map<string,string>();
 constructor(private send:(bytes:number[])=>void,private set:(address:string,value:number)=>void,private select:(ch:number)=>void,private onMix?:(bus:number)=>void){}
 private path(strip:number){return strip===8?'/lr':'/ch/'+String(this.bank+strip+1).padStart(2,'0');}
 private level(strip:number){
  if(!this.mix)return this.path(strip)+'/mix/fader';
  return strip===8?'/bus/'+this.mix+'/mix/fader':this.path(strip)+'/mix/'+String(this.mix).padStart(2,'0')+'/level';
 }
 private encoderAddress(strip:number,desk:Desk){
  if(this.encoderMode==='pan')return this.bank+strip<desk.channels?this.path(strip)+'/mix/pan':null;
  if(!desk.selected||strip>=(desk.buses??6))return null;
  return '/ch/'+String(desk.selected).padStart(2,'0')+'/mix/'+String(strip+1).padStart(2,'0')+'/level';
 }
 private feedback(key:string,bytes:number[]){
  const value=bytes.join(',');
  if(this.last.get(key)!==value){this.send(bytes);this.last.set(key,value);}
 }
 initialize(){for(let i=0;i<8;i++)this.send(mcuSysEx(0x20,i,5));}
 receive(data:Uint8Array,desk:Desk){
  if(data.length!==3)return;
  const status=data[0]!,note=data[1]!,velocity=data[2]!;
  if(status===0xb0&&note>=0x10&&note<0x18){
   const address=this.encoderAddress(note-0x10,desk),current=address?desk.values[address]:undefined;
   const ticks=velocity&63;
   if(address&&typeof current==='number'&&ticks)this.set(address,Math.max(0,Math.min(1,current+(velocity&64?-1:1)*ticks/127)));
   return;
  }
  if(status>=0xe0&&status<=0xe8){
   const strip=status-0xe0;
   if(!this.touched.has(strip)||strip!==8&&this.bank+strip>=desk.channels)return;
   if(strip===8&&!this.mix&&desk.rehearsal)return;
   const address=this.level(strip);
   if(typeof desk.values[address]==='number')this.set(address,(note+velocity*128)/16383);
   return;
  }
  if(status!==0x90&&status!==0x80)return;
  const down=status===0x90&&velocity>0;
  if(note>=0x68&&note<=0x70){
   const strip=note-0x68;
   if(down)this.touched.add(strip);
   else{this.touched.delete(strip);this.last.delete('motor'+strip);}
   return;
  }
  if(!down){this.held.delete(note);return;}
  if(this.held.has(note))return;
  this.held.add(note);
  if(note===0x29||note===0x2a){this.encoderMode=note===0x29?'sends':'pan';return;}
  if(note>=0x36&&note<=0x3d){
   const bus=note-0x35;
   if(bus>(desk.buses??6)||this.touched.size)return;
   this.mix=this.mix===bus?0:bus;this.last.clear();this.onMix?.(this.mix);return;
  }
  if(note===0x2e||note===0x2f){
   if(this.touched.size)return;
   this.bank=Math.max(0,Math.min(Math.floor((desk.channels-1)/8)*8,this.bank+(note===0x2e?-8:8)));
   this.last.clear();return;
  }
  const strip=note%8;
  if(strip+this.bank>=desk.channels)return;
  if(note>=0x18&&note<0x20)this.select(this.bank+strip+1);
  if(note>=0x08&&note<0x18){
   const address=note<0x10?'/-stat/solosw/'+String(this.bank+strip+1).padStart(2,'0'):this.path(strip)+'/mix/on',value=desk.values[address];
   if(value===0||value===1)this.set(address,1-value);
  }
 }
 refresh(desk:Desk){
  for(let i=0;i<9;i++){
   const path=this.path(i),value=desk.values[this.level(i)],present=i===8||this.bank+i<desk.channels;
   if(!this.touched.has(i)&&(typeof value==='number'||!present))this.feedback('motor'+i,mcuMotor(i,present?Number(value):0));
   if(i===8)continue;
   const solo=desk.values['/-stat/solosw/'+String(this.bank+i+1).padStart(2,'0')];
   this.feedback('solo'+i,[0x90,0x08+i,present&&solo===1?127:0]);
   this.feedback('bus'+i,[0x90,0x36+i,this.mix===i+1?127:0]);
   const encoder=this.encoderAddress(i,desk),v=encoder?desk.values[encoder]:null;
   this.feedback('ring'+i,[0xb0,0x30+i,typeof v==='number'?1+Math.round(v*10):0]);
   const name=desk.values[path+'/config/name'];
   this.feedback('label'+i,mcuLabel(i,present?String(name||'CH '+(this.bank+i+1)):''));
   this.feedback('mute'+i,[0x90,0x10+i,present&&desk.values[path+'/mix/on']===0?127:0]);
   this.feedback('select'+i,[0x90,0x18+i,present&&desk.selected===this.bank+i+1?127:0]);
   // Hardware meters decay independently. Sustain a steady level with fresh pulses.
   this.send(mcuMeter(i,present?desk.meters[this.bank+i]:undefined));
  }
 }
}
