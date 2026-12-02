import {lowRadioBattery} from '../shared/wireless.js';
import {validatePortableScene} from '../shared/portable-scene.js';
import {OutputSceneRecall} from '../src/output-scene-recall.js';
import {identifyReceiver} from '../src/radio-discovery.js';
import {prepareKit} from '../src/preset-recipes.js';
import {factoryStripPreset} from '../src/factory-strips.js';
import {PROCESSING_PRESETS} from '../src/coach-presets.js';
import {SoundCoach,SOURCES} from '../src/sound-coach.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import dgram from 'node:dgram';
import type {AddressInfo} from 'node:net';
import {LibraryStore} from '../src/library-store.js';
import {XR18} from '../src/xr18.js';
import {ConsoleControl} from '../src/console-control.js';
import {LiveGain} from '../src/live-gain.js';
import {capturePortable,previewPortable,previewPortableBackup} from '../src/portable-scenes.js';
import {pollRadio,WirelessMonitor} from '../src/wireless.js';
import {fromWire,toWire} from '../src/parameters.js';
import {McuSurface,mcuMotor,mcuLabel} from '../shared/mcu.js';
import type {MixerModelId} from '../shared/mixer-models.js';

function fixture(model:MixerModelId){
 const xr=new XR18({mode:'simulation',model,enableWrites:false,host:'127.0.0.1',port:model==='X32'?10023:10024});
 const library=new LibraryStore(':memory:'),control=new ConsoleControl(xr,library);
 return {xr,library,control,close(){xr.close();library.close();}};
}
test('live gain arming is silent, compensates shared sources, rejects stale tokens and disconnected sessions',async()=>{
 const f=fixture('XR18'),{xr,control,library}=f,live=new LiveGain(xr,control);
 try{
  await xr.writeParameter('/ch/02/config/insrc',0);
  for(const channel of ['01','02'])await xr.writeParameter('/ch/'+channel+'/mix/fader',0.75);
  await xr.writeParameter('/ch/03/mix/fader',0.5);
  const gain='/headamp/01/gain',before=Number(fromWire(gain,await xr.readParameter(gain)));
  const arm=live.arm('owner','XR18');assert.equal(library.list('mix-preparation-backup').length,0);
  await assert.rejects(live.prepare('other',arm.token,gain,before+2,false),/compensation globale/);
  const proposal=await live.prepare('owner',arm.token,gain,toWire(gain,before+2),true);
  assert.deepEqual(proposal.affectedChannels,[1,2]);
  assert.equal(await xr.readParameter('/ch/01/mix/fader'),0.75);
  const applied=await control.apply(proposal.token);
  assert.ok(library.get(applied.backupId));
  for(const channel of ['01','02'])assert.ok(Math.abs(Number(fromWire('/ch/01/mix/fader',await xr.readParameter('/ch/'+channel+'/mix/fader')))+2)<1e-6);
  assert.equal(await xr.readParameter('/ch/03/mix/fader'),0.5);
  await assert.rejects(live.prepare('owner',arm.token,gain,before+2,false),/déjà/);
  const pending=await live.prepare('owner',arm.token,gain,before,false);
  live.stop('owner',arm.token);
  await assert.rejects(control.apply(pending.token),/compensation globale/);
  const next=live.arm('owner','XR18');await xr.reconnect({mode:'simulation',model:'MR12',host:'127.0.0.1',port:10024,enableWrites:false});
  await assert.rejects(live.prepare('owner',next.token,gain,before,false),/compensation globale/);
 }finally{f.close();}
});
test('portable scene round trip between MR18 and X32 channel 31 with guarded undo',async()=>{
 const air=fixture('MR18'),x32=fixture('X32');
 try{
  await air.xr.writeParameter('/ch/04/config/name','Voice');
  await air.xr.writeParameter('/ch/04/eq/2/g',.75);
  const scene=await capturePortable(air.xr,air.control,'MR18');
  const source=x32.library.save('portable-scene','Portable',scene);
  const scope={model:'X32',mapping:[{source:4,target:31}],sections:['labels','eq']};
  const plan=await previewPortable(x32.xr,x32.control,x32.library,source,scope);
  assert.ok(plan.changes.every(change=>change.address.startsWith('/ch/31/')));
  assert.equal(await x32.xr.readParameter('/ch/31/config/name'),'');
  const saved=await x32.control.apply(plan.token);
  const roundTrip=await capturePortable(x32.xr,x32.control,'X32');
  const back=air.library.save('portable-scene','Portable',roundTrip);
  const returned=await previewPortable(air.xr,air.control,air.library,back,{model:'MR18',mapping:[{source:31,target:7}],sections:['eq','labels']});
  await air.control.apply(returned.token);
  assert.equal(await air.xr.readParameter('/ch/07/config/name'),'Voice');assert.equal(await air.xr.readParameter('/ch/07/eq/2/g'),.75);
  const undo=await previewPortableBackup(x32.xr,x32.control,x32.library,x32.library.get(saved.backupId));
  await x32.control.apply(undo.token);assert.equal(await x32.xr.readParameter('/ch/31/config/name'),'');
  await assert.rejects(x32.xr.writeParameter('/config/chlink/31-32',1),/Lecture seule/);
 }finally{air.close();x32.close();}
});
test('MCU separates motor feedback from finger input and follows hardware banks',()=>{
 const frames:number[][]=[],writes:[string,number][]=[],selection:number[]=[];
 const surface=new McuSurface(data=>frames.push(data),(a,v)=>writes.push([a,v]),ch=>selection.push(ch));
 const desk={channels:12,selected:1,meters:[-6],values:{'/ch/01/mix/fader':.75,'/ch/01/mix/on':1,'/ch/01/config/name':'Entrée','/ch/09/mix/fader':.5}};
 const input=(...data:number[])=>surface.receive(Uint8Array.from(data),desk);
 surface.initialize();surface.refresh(desk);
 assert.ok(frames.some(b=>String(b)===String(mcuMotor(0,.75))));
 assert.ok(frames.some(b=>String(b)===String(mcuLabel(0,'Entree'))));
 assert.ok(frames.some(b=>String(b)==='208,9'));
 input(...mcuMotor(0,.75));assert.deepEqual(writes,[]);
 input(0x90,0x68,127);input(0xe0,0,64);input(0x90,0x2f,127);
 assert.equal(surface.bank,0);assert.deepEqual(writes,[['/ch/01/mix/fader',8192/16383]]);
 input(0x80,0x68,0);input(0x80,0x2f,0);input(0x90,0x10,127);input(0x90,0x10,127);
 assert.equal(writes.length,2);assert.deepEqual(writes[1],['/ch/01/mix/on',0]);
 input(0x90,0x2f,127);input(0x90,0x18,127);assert.deepEqual(selection,[9]);
 surface.refresh(desk);assert.ok(frames.some(b=>String(b)===String(mcuMotor(0,.5))));
 input(0x90,0x6e,127);input(0xe6,0,60);assert.equal(writes.length,2);
});
test('wireless telemetry decodes fragmented Shure TCP and Sennheiser SSCv1 UDP on localhost',async()=>{
 const shure=net.createServer(socket=>socket.once('data',request=>{
  assert.equal(request.toString(),'< GET 2 BATT_BARS >< GET 2 RX_RF_LVL >');
  socket.write('< REP 1 BATT_BARS 005 >< REP 2 BATT_B');
  setImmediate(()=>socket.end('ARS 003 >< REP 2 RX_RF_LVL 060 >'));
 }));
 const senn=dgram.createSocket('udp4');
 try{
  await Promise.all([new Promise<void>((r,j)=>shure.once('error',j).listen(0,'127.0.0.1',r)),new Promise<void>((r,j)=>senn.once('error',j).bind(0,'127.0.0.1',r))]);
  senn.on('message',(packet,peer)=>{
   assert.deepEqual(JSON.parse(packet.toString()),{m:{rx2:{rssi:null}},mates:{tx2:{battery:{gauge:null}}}});
   senn.send('{"m":{"rx2":{"rssi":-67.5}}}',peer.port,peer.address);
   senn.send('{"mates":{"tx2":{"battery":{"gauge":81}}}}',peer.port,peer.address);
  });
  const b={host:'127.0.0.1',slot:2,channel:3};
  assert.deepEqual(await pollRadio({...b,kind:'ulxd'},(shure.address() as AddressInfo).port),{battery:3,batteryMax:5,rssi:-68});
  assert.deepEqual(await pollRadio({...b,kind:'ewdx'},senn.address().port),{battery:81,batteryMax:100,rssi:-67.5});
 }finally{shure.close();senn.close();}
});
test('RF assignments survive reopening, scope to the console and can be removed without mixer writes',async()=>{
 const f=fixture('MR12'),writes:string[]=[];f.xr.on('parameter',data=>writes.push(data.address));
 try{
  const poll=async()=>({battery:null,batteryMax:5 as const,rssi:null});
  const monitor=new WirelessMonitor(f.xr,f.library,poll),{scope}=await monitor.snapshot();
  const binding={kind:'ulxd',slot:1,channel:12,host:'192.168.1.42'};
  monitor.configure({scope,channel:12,binding});
  assert.throws(()=>monitor.configure({scope,channel:13,binding}));
  const reopened=new WirelessMonitor(f.xr,f.library,poll);
  assert.deepEqual((await reopened.snapshot()).strips,[{...binding,...await poll()}]);
  monitor.configure({scope,channel:12,binding:null});assert.deepEqual((await monitor.snapshot()).strips,[]);
  await f.xr.reconnect({mode:'simulation',model:'XR18',enableWrites:false,host:'127.0.0.1',port:10024});
  assert.throws(()=>monitor.configure({scope,channel:12,binding}),/Connexion modifiée/);
  assert.deepEqual(writes,[]);
 }finally{f.close();}
});

test('fine processing follows a saved instrument, stays local until confirmation, and agrees with a preset kit', async()=>{
 const f=fixture('MR12');
 try{
  const coach=new SoundCoach(f.xr,f.control,f.library);
  const old={version:1,inputs:[{channel:2,source:'keys',name:'Piano'}],completed:[],musicians:[]};
  const initial=f.xr.parameterState();
  coach.saveProfile(old);assert.deepEqual(coach.profile(),old);
  assert.deepEqual(new Set(SOURCES.map(s=>s.preset)),new Set(PROCESSING_PRESETS.map(p=>p.id)));
  const base=factoryStripPreset('harp','natural');
  const fine={hpfHz:81,eq:structuredClone(base.eq),compressor:{...base.compressor,enabled:true,thresholdDb:-24},gate:{...base.gate,thresholdDb:-52}};
  fine.eq[1]!.q=3.25;
  const input={channel:2,source:'harp',name:'Harp',voicing:'natural',fine};
  coach.saveProfile({...old,inputs:[input]});
  assert.deepEqual(new SoundCoach(f.xr,f.control,f.library).profile().inputs,[input]);
  const plan=await coach.prepare(2);
  assert.deepEqual(initial,f.xr.parameterState());
  const recipe=prepareKit({version:1,model:'MR12',rows:[{name:'Harp',channel:2,sections:['eq','hpf','compressor','gate'],source:{kind:'factory',instrument:'harp',sound:'natural',fine}}]},'MR12').rows[0]!.source;
  assert.ok(recipe.kind==='preset');
  await coach.apply(plan.token,true);
  for(const param of ['eq/2/q','preamp/hpf','dyn/thr','gate/thr'])assert.equal(await f.xr.readParameter('/ch/02/'+param),recipe.preset.values[param]);
  coach.saveProfile({...old,inputs:[input],calibration:{'2':{gainDb:(await coach.calibrationStatus())[0]!.gainDb,peakDb:-6,at:new Date().toISOString()}}},true);
  const measured=await coach.calibrationStatus();
  assert.equal(measured[0]!.thresholds?.compThrDb,-24);
  coach.saveProfile(old);assert.deepEqual(coach.profile().inputs,old.inputs);
 }finally{f.close();}
});

test('global gain can compensate only named sections and skip a shared channel',async()=>{
 const f=fixture('XR18');
 try{
  const live=new LiveGain(f.xr,f.control);
  for(const id of ['01','02']){await f.xr.writeParameter('/ch/'+id+'/config/insrc',0);await f.xr.writeParameter('/ch/'+id+'/mix/fader',.75);await f.xr.writeParameter('/ch/'+id+'/dyn/on',1);}
  const gain='/headamp/01/gain',before=Number(fromWire(gain,await f.xr.readParameter(gain)));
  const {token}=live.arm('A','XR18',{targets:['main'],excluded:[2]});
  const plan=await live.prepare('A',token,gain,before+2,false);
  assert.deepEqual(plan.changes.map(c=>c.address).sort(),[gain,'/ch/01/mix/fader'].sort());
  assert.deepEqual(plan.affectedChannels,[1,2]);
  assert.throws(()=>live.arm('A','XR18',{targets:['main'],excluded:[17]}));
 }finally{f.close();}
});

test('MCU F-keys, solo, relative send encoders and motor feedback address the selected mix',()=>{
 const writes:[string,number][]=[],frames:number[][]=[];
 const desk={channels:12,buses:4,selected:3,meters:[],values:{'/ch/01/mix/04/level':.6,'/bus/4/mix/fader':.8,'/ch/03/mix/02/level':.5,'/-stat/solosw/01':0}};
 const surface=new McuSurface(b=>frames.push(b),(a,v)=>writes.push([a,v]),()=>{});
 const msg=(...b:number[])=>surface.receive(Uint8Array.from(b),desk);
 msg(0x90,0x3d,127);assert.equal(surface.mix,0);
 msg(0x90,0x39,127);assert.equal(surface.mix,4);surface.refresh(desk);
 assert.ok(frames.some(f=>String(f)===String(mcuMotor(0,.6))));assert.ok(frames.some(f=>String(f)===String(mcuMotor(8,.8))));
 msg(0x90,0x08,127);msg(0x90,0x29,127);msg(0xb0,0x11,0x43);
 assert.deepEqual(writes,[['/-stat/solosw/01',1],['/ch/03/mix/02/level',.5-3/127]]);
 msg(0x80,0x39,0);msg(0x90,0x39,127);assert.equal(surface.mix,0);
});

test('v2 dynamics and FX recall on M32R and restore independently; v1 remains readable',async()=>{
 const air=fixture('XR18'),target=fixture('M32R');
 try{
  await air.xr.writeParameter('/ch/02/dyn/thr',.35);
  await air.xr.writeParameter('/ch/02/gate/range',.4);
  const fx=await air.xr.readPortableFx(1);fx.parameters[0]!.value=.625;await air.xr.applyPortableFx(fx);
  const scene=await capturePortable(air.xr,air.control,'XR18');
  assert.equal(scene.version,2);assert.equal(scene.fx?.length,4);
  const v1=validatePortableScene({format:scene.format,version:1,source:'XR18',tracks:[{channel:2,linked:false,name:'Old'}]});
  assert.equal(v1.version,1);assert.equal(v1.fx,undefined);
  const entry=target.library.save('portable-scene','Scene',scene);
  const d=await previewPortable(target.xr,target.control,target.library,entry,{model:'M32R',mapping:[{source:2,target:25}],sections:['compressor','gate']});
  assert.ok(d.changes.every(c=>/^\/ch\/25\/(gate|dyn)\//.test(c.address)));await target.control.apply(d.token);
  assert.equal(await target.xr.readParameter('/ch/25/dyn/thr'),.35);
  const recall=new OutputSceneRecall(target.xr,target.control,target.library),before=await target.xr.readPortableFx(1);
  const plan=await recall.preview(entry.id,{targets:[],sections:[],fxSlots:[1]});assert.deepEqual(await target.xr.readPortableFx(1),before);
  const {backupId}=await recall.apply(entry.id,plan.token);assert.deepEqual(await target.xr.readPortableFx(1),fx);
  const undo=await recall.backup(backupId);await recall.apply(backupId,undo.token);assert.deepEqual(await target.xr.readPortableFx(1),before);
 }finally{air.close();target.close();}
});

test('QLX-D and SLX-D use device-specific units and global warnings ignore unknown batteries',async()=>{
 for(const kind of ['qlxd','slxd'] as const){
  const server=net.createServer(socket=>socket.once('data',req=>{
   const request=req.toString();
   if(kind==='qlxd'){assert.match(request,/METER_RATE 00250/);socket.write('< REP 1 BATT_BARS 001 >< SAMPLE 1 ALL AX 063');setImmediate(()=>socket.write(' 023 >'));}
   else{assert.match(request,/TX_BATT_BARS.*RSSI 0/);socket.end('< REP 2 TX_BATT_BARS 003 >< REP 2 RSSI 1 041 >< REP 2 RSSI 2 059 >');}
  }));
  try{
   await new Promise<void>((ok,fail)=>server.once('error',fail).listen(0,'127.0.0.1',ok));
   const reading=await pollRadio({kind,host:'127.0.0.1',slot:kind==='qlxd'?1:2,channel:4},(server.address() as AddressInfo).port);
   assert.deepEqual(reading,kind==='qlxd'?{battery:1,batteryMax:5,rfScale:63,rssi:null}:{battery:3,batteryMax:5,rssi:-61});
   assert.equal(lowRadioBattery(reading),kind==='qlxd');
  }finally{server.close();}
 }
 assert.equal(lowRadioBattery({battery:null,batteryMax:100,rssi:null}),false);
});

test('SSC discovery verifies the advertised product before exposing a receiver',async()=>{
 const socket=dgram.createSocket('udp4');let product='EW-DX EM 2';
 try{
  await new Promise<void>(r=>socket.bind(0,'127.0.0.1',r));
  socket.on('message',(buf,peer)=>{assert.deepEqual(JSON.parse(buf.toString()),{device:{identity:{product:null}}});socket.send(JSON.stringify({device:{identity:{product}}}),peer.port,peer.address);});
  assert.equal(await identifyReceiver('127.0.0.1',socket.address().port),true);
  product='Other SSC device';assert.equal(await identifyReceiver('127.0.0.1',socket.address().port),false);
 }finally{socket.close();}
});
