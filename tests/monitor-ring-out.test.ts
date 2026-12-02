import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {randomUUID} from 'node:crypto';
import {EqRta} from '../src/eq-rta.js';
import {MonitorRingOut} from '../src/monitor-ring-out.js';
import {ConsoleControl} from '../src/console-control.js';
import {LibraryStore} from '../src/library-store.js';
import {previewMixPreparationBackup} from '../src/mix-preparation.js';
import {PARAMETERS,defaultWire,type Value} from '../src/parameters.js';
import {MIXER_MODELS,type MixerModelId} from '../shared/mixer-models.js';
import type {XR18} from '../src/xr18.js';

class MeterMixer extends EventEmitter{
 mode='real';source=32;post=false;writable=true;now=10000;generation=0;
 values:Record<string,Value>={};writes:string[]=[];afterWrite?:()=>void;
 constructor(private modelId:MixerModelId){super();}
 model(){return MIXER_MODELS[this.modelId];}
 status(){return {model:this.modelId,mode:this.mode,connected:true,writesEnabled:this.writable,host:'127.0.0.1',port:10024};}
 connectionId(){return this.generation;}operationId(){return this.generation;}
 supports(a:string){return Object.hasOwn(PARAMETERS,a);}
 async readParameter(a:string){const value=this.values[a]??defaultWire(PARAMETERS[a]!);this.emit('parameter',{address:a,value});return value;}
 async query(a:string){return {args:[a.endsWith('source')?this.source:Number(this.post)]};}
 setRtaSource(n:number,p:boolean){this.source=n;this.post=p;}subscribeAnalysis(){}
 async applyParameters(values:Record<string,Value>,_phantom:boolean,_tolerant:boolean,check:()=>void){
  for(const [a,v] of Object.entries(values)){check();this.values[a]=v;this.writes.push(a);this.afterWrite?.();}
  check();return {failed:[]};
 }
 frame(...bins:number[]){this.now+=400;const bands=Array(100).fill(-78);for(const i of bins)bands[i]=-25;this.emit('rta',{bands,at:this.now});}
}
function setup(model:MixerModelId='XR18'){
 const mixer=new MeterMixer(model),xr=mixer as unknown as XR18,lib=new LibraryStore(':memory:'),clock=()=>mixer.now;
 const control=new ConsoleControl(xr,lib),rta=new EqRta(xr,()=>false,clock),pass=new MonitorRingOut(xr,control,lib,rta,clock);
 const id=randomUUID(),owner='admin';
 return {mixer,xr,lib,control,rta,pass,id,owner,async start(bus:number,linked=false){
  const {token}=await rta.start({kind:'ch',n:7},false);
  mixer.frame();await pass.arm(token,owner,id,7,bus,linked);
  return {pulse:()=>pass.pulse(token,owner,id),stop:()=>pass.stop(token,owner,id),token};
 },async close(){await rta.close();lib.close();}};
}

test('six distinct GEQ bands at most, current post-arm evidence only; durable grouped undo restores only the chosen bus',async()=>{
 const f=setup();try{
  const {mixer:m}=f;m.values['/bus/2/eq/mode']=1;m.values['/bus/1/geq/1k']=.8;m.values['/ch/07/eq/2/g']=.7;
  const before={...m.values};const s=await f.start(2);
  assert.equal(m.writes.length,0);
  for(let i=0;i<5;i++){m.frame(30,44);await s.pulse();}
  assert.equal(m.writes.length,0);
  m.frame(30,44);await s.pulse();m.frame(30,44);let state=await s.pulse();assert.equal(state.cuts.length,2);
  for(let i=0;i<8;i++){m.frame(30,44);await s.pulse();}
  assert.equal(m.writes.length,2);
  for(const bin of [52,60,68,78,89])for(let i=0;i<7;i++){m.frame(bin);state=await s.pulse();}
  assert.equal(state.active,false);assert.equal(state.cuts.length,6);assert.equal(new Set(m.writes).size,6);
  assert.ok(m.writes.every(a=>a.startsWith('/bus/2/geq/')));assert.ok(state.cuts.every(c=>Math.abs(c.afterDb-c.beforeDb+2)<1e-6));
  const backups=f.lib.list('mix-preparation-backup');assert.equal(backups.length,1);assert.equal(backups[0]!.id,state.backupId);
  m.values['/bus/2/geq/20']=.75;
  const undo=await previewMixPreparationBackup(f.xr,f.control,f.lib,state.backupId!);await f.control.apply(undo.token);
  for(const address of m.writes)assert.equal(m.values[address],before[address]??defaultWire(PARAMETERS[address]!));
  assert.equal(m.values['/bus/2/geq/20'],.75);assert.equal(m.values['/bus/1/geq/1k'],.8);assert.equal(m.values['/ch/07/eq/2/g'],.7);
 }finally{await f.close();}
});

test('stereo pair must be confirmed, interruptions between sides keep one usable backup, external GEQ edits are protected',async()=>{
 const f=setup('MR12');try{
  const {mixer:m}=f;m.values={'/config/buslink/1-2':1,'/bus/1/eq/mode':2,'/bus/2/eq/mode':2};
  assert.deepEqual((await f.pass.target(2)).targets,['/bus/1','/bus/2']);await assert.rejects(f.pass.target(3));
  const {token}=await f.rta.start({kind:'ch',n:7},false);m.frame();
  await assert.rejects(f.pass.arm(token,f.owner,f.id,7,2,false),/liaisons/);
  await f.pass.arm(token,f.owner,f.id,7,2,true);
  for(let i=0;i<6;i++)m.frame(55);
  await assert.rejects(f.pass.pulse(token,'other',f.id));assert.equal(m.writes.length,0);
  let stopped:ReturnType<MonitorRingOut['stop']>|undefined;
  m.afterWrite=()=>{stopped=f.pass.stop(token,f.owner,f.id);};
  await assert.rejects(f.pass.pulse(token,f.owner,f.id),/partielle/);delete m.afterWrite;
  const state=await stopped!;assert.equal(state.active,false);assert.equal(state.partial,true);assert.ok(state.backupId);assert.equal(m.writes.length,1);
  const address=m.writes[0]!,applied=m.values[address]!;
  m.values[address]=.1;await assert.rejects(previewMixPreparationBackup(f.xr,f.control,f.lib,state.backupId!),/modifiée depuis/);
  m.values[address]=applied;const plan=await previewMixPreparationBackup(f.xr,f.control,f.lib,state.backupId!);
  await f.control.apply(plan.token);assert.equal(m.values[address],.5);
 }finally{await f.close();}
});

test('fresh acquisition, no retained/silent peaks, deadline, lease, retarget, routing and GEQ topology changes disarm the pass',async()=>{
 for(const reason of ['lease','deadline','source','route','mode','stop','write-disabled'] as const){
  const f=setup();try{
   const m=f.mixer;m.values['/bus/1/eq/mode']=1;const {token}=await f.rta.start({kind:'ch',n:7},false);
   for(let i=0;i<7;i++)m.frame(55);
   await assert.rejects(f.pass.arm(token,f.owner,f.id,8,1,false));
   await f.pass.arm(token,f.owner,f.id,7,1,false);await f.pass.pulse(token,f.owner,f.id);assert.equal(m.writes.length,0);
   for(let i=0;i<6;i++)m.frame(55);m.frame();await f.pass.pulse(token,f.owner,f.id);assert.equal(m.writes.length,0);
   for(let i=0;i<6;i++)m.frame(55);
   if(reason==='lease')m.now+=4600;
   if(reason==='deadline')for(let i=0;i<150;i++){m.frame();await f.pass.pulse(token,f.owner,f.id);}
   if(reason==='source')m.source=2;
   if(reason==='route')m.values['/ch/07/config/insrc']=4;
   if(reason==='mode')m.values['/bus/1/eq/mode']=2;
   if(reason==='stop')await f.pass.stop(token,f.owner,f.id);
   if(reason==='write-disabled')m.writable=false;
   try{assert.equal((await f.pass.pulse(token,f.owner,f.id)).active,false);}catch(error){assert.ok(error instanceof Error);}
   assert.equal(m.writes.length,0);assert.equal(f.lib.list('mix-preparation-backup').length,0);
  }finally{await f.close();}
 }
});

test('a stopped pass can save a named report without further mixer writes or duplicating a retry',async()=>{
 const f=setup('MR12');try{
  const {mixer:m}=f;m.values['/bus/2/eq/mode']=1;
  const s=await f.start(2),save=(room:string)=>f.pass.saveReport(s.token,f.owner,f.id,room,'downstage');
  assert.throws(()=>save('Room'));
  for(let i=0;i<7;i++){m.frame(50);await s.pulse();}
  await s.stop();const writes=m.writes.length;assert.equal(writes,1);
  assert.throws(()=>save(' '));assert.throws(()=>f.pass.saveReport(s.token,'other',f.id,'Room',''));
  const entry=save('Room');assert.equal(save('Room').id,entry.id);assert.equal(f.lib.list('monitor-report').length,1);
  const report=f.lib.get(entry.id).data as import('../shared/monitor-ring-out.js').MonitorReport;
  assert.deepEqual(report.buses,[2]);assert.equal(report.channel,7);assert.equal(report.model,'MR12');assert.equal(report.position,'downstage');
  assert.equal(report.peaks.length,1);assert.ok(report.peaks[0]!.prominenceDb>0);assert.equal(m.writes.length,writes);
 }finally{await f.close();}
});
