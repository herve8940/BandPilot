import {RING_OUT,type MonitorCut,type MonitorReport,type MonitorPassState} from '../shared/monitor-ring-out.js';
import {roomCorrections,ROOM_FREQUENCIES} from '../shared/room-eq.js';
import type {XR18} from './xr18.js';
import type {ConsoleControl} from './console-control.js';
import type {LibraryStore} from './library-store.js';
import type {EqRta} from './eq-rta.js';
import {previewRoomEq,roomEqTarget} from './mix-preparation.js';
import type {Value} from './parameters.js';

type Pass={
 id:string;owner:string;token:string;channel:number;bus:number;targets:string[];guards:Record<string,Value>;
 source:Awaited<ReturnType<EqRta['monitorInput']>>;until:number;lease:number;active:boolean;pending?:Promise<void>;
 report:Omit<MonitorReport,'position'|'partial'>;reportId?:string;
 used:Set<number>;anchors:Set<number>;cuts:MonitorCut[];partial?:boolean;backupId?:string;before:Record<string,Value>;after:Record<string,Value>;
};
const stopped='Correction arrêtée.';
const lostPeak=Symbol('peak ended');
const leaseMs=4500;
export class MonitorRingOut {
 private pass?:Pass;
 constructor(private xr:XR18,private control:ConsoleControl,private library:LibraryStore,private rta:EqRta,private clock=Date.now){
  xr.on('reset',()=>{if(this.pass)this.end(this.pass);});
  xr.on('parameter',({address,value}:{address:string;value:Value})=>{
   const p=this.pass;
   if(p?.active&&Object.hasOwn(p.guards,address)&&p.guards[address]!==value)this.end(p);
  });
 }
 private end(p:Pass){p.active=false;p.source.close();}
 private state(p:Pass):MonitorPassState{return {active:p.active,cuts:[...p.cuts],backupId:p.backupId,partial:p.partial};}
 private check(p:Pass){
  if(!p.active||this.pass!==p||this.clock()>=Math.min(p.until,p.lease))throw Error(stopped);
  p.source.check();
 }
 private owned(token:unknown,owner:string,id:unknown){
  const p=this.pass;
  if(!p||p.token!==token||p.owner!==owner||p.id!==id)throw Error(stopped);
  return p;
 }
 async target(bus:unknown){
  if(typeof bus!=='number'||!Number.isInteger(bus)||bus<1||bus>this.xr.model().monitorOutputs)throw Error('Sortie de mesure invalide.');
  return roomEqTarget(this.xr,this.control,'/bus/'+bus);
 }
 async arm(token:unknown,owner:string,id:unknown,channel:unknown,bus:unknown,linked:unknown){
  if(typeof token!=='string'||typeof id!=='string'||!/^[-a-f0-9]{36}$/.test(id)||typeof channel!=='number'||
     !Number.isInteger(channel)||channel<1||channel>this.xr.model().channels||typeof linked!=='boolean'||typeof bus!=='number')throw Error('Vérifie le RTA et le GEQ du retour.');
  const old=this.pass;
  if(old?.active){try{this.check(old);}catch{this.end(old);}}
  if(old?.id===id)throw Error(stopped);
  if(old?.active||old?.pending)throw Error('Une correction est déjà armée.');
  const {targets,guards}=await this.target(bus);
  if((targets.length===2)!==linked)throw Error('Les liaisons ou les sources ont changé. Prépare un nouvel aperçu.');
  const source=await this.rta.monitorInput(token,channel);
  const now=this.clock();
  const pass:Pass={id,owner,token,channel,bus,targets,guards,source,until:now+RING_OUT.durationMs,lease:now+leaseMs,active:true,
   report:{version:1,model:this.xr.model().id,measuredAt:new Date(now).toISOString(),channel,buses:targets.map(t=>Number(t.split('/')[2])),peaks:[]},
   used:new Set(),anchors:new Set(),cuts:[],before:{},after:{}};
  this.pass=pass;
  return this.state(pass);
 }
 async stop(token:unknown,owner:string,id:unknown){
  const p=this.owned(token,owner,id);this.end(p);await p.pending;return this.state(p);
 }
 saveReport(token:unknown,owner:string,id:unknown,name:unknown,position:unknown){
  const p=this.owned(token,owner,id);
  if(p.active||p.pending)throw Error('Arrête la correction avant d’enregistrer le relevé.');
  if(p.reportId)return this.library.get(p.reportId);
  if(typeof name!=='string'||!name.trim()||name.length>120||typeof position!=='string'||position.length>120)throw Error('Renseigne le nom de la salle.');
  const data:MonitorReport={...p.report,position:position.trim(),partial:!!p.partial};
  const entry=this.library.save('monitor-report',name.trim(),data);
  p.reportId=entry.id;
  return entry;
 }
 stopForBackup(id:string){if(this.pass?.backupId===id)this.end(this.pass);}

 // Called before the first write of each band. The same durable record also
 // covers a lost reply or a stop between the two sides of a stereo pair.
 private journal(p:Pass,before:Record<string,Value>,after:Record<string,Value>,guards:Record<string,Value>){
  const {model,mode,host,port}=this.xr.status();
  const data={version:1,model,device:JSON.stringify([mode,host,port]),guards,values:{...p.before,...before},after:{...p.after,...after}};
  if(p.backupId)this.library.update(p.backupId,data);
  else p.backupId=this.library.save('mix-preparation-backup',`GEQ · CH ${p.channel} → Bus ${p.targets.map(t=>t.split('/')[2]).join('–')}`,data).id;
  p.before=data.values;p.after=data.after;
  return {id:p.backupId};
 }
 async pulse(token:unknown,owner:string,id:unknown){
  const p=this.owned(token,owner,id);
  if(!p.active||p.pending)return this.state(p);
  let finish!:()=>void;
  p.pending=new Promise<void>(resolve=>{finish=resolve;});
  try{
   this.check(p);p.lease=this.clock()+leaseMs;
   await p.source.verify();this.check(p);
   for(const peak of p.source.current()){
    const index=roomCorrections(undefined,peak.hz,RING_OUT.cutDb)[0]!.index;
    if(p.used.has(index)||[...p.anchors].some(a=>Math.abs(a-peak.anchor)<=1))continue;
    const plan=await previewRoomEq(this.xr,this.control,{model:this.xr.model().id,target:'/bus/'+p.bus,peak:peak.hz,maxCut:RING_OUT.cutDb},p.guards);
    this.check(p);
    if(!plan.token){p.used.add(index);continue;}
    const stillRinging=()=>p.source.current().some(r=>r.anchor===peak.anchor&&r.since===peak.since&&roomCorrections(undefined,r.hz,RING_OUT.cutDb)[0]!.index===index);
    await p.source.verify();
    if(!stillRinging())break;
    const change=plan.changes[0]!;
    await this.control.apply(plan.token,false,false,()=>this.check(p),(before,after,guards)=>{
     if(!stillRinging())throw lostPeak;
     return this.journal(p,before,after,guards);
    });
    p.used.add(index);p.anchors.add(peak.anchor);
    p.report.peaks.push({hz:peak.hz,bandHz:ROOM_FREQUENCIES[index]!,prominenceDb:peak.prominence});
    p.cuts.push({hz:peak.hz,bandHz:ROOM_FREQUENCIES[index]!,beforeDb:Number(change.before),afterDb:Number(change.after)});
    if(p.cuts.length>=RING_OUT.maxBands)this.end(p);
    break;
   }
  }catch(error){
   if(error!==lostPeak){
    if(error instanceof Error&&'backupId' in error&&error.backupId===p.backupId)p.partial=true;
    const expired=this.clock()>=Math.min(p.until,p.lease);
    this.end(p);
    if(!expired)throw Object.assign(error instanceof Error?error:Error(stopped),{backupId:p.backupId});
   }
  }finally{delete p.pending;finish();}
  return this.state(p);
 }
}
