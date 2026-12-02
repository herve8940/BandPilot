import test from 'node:test';
import assert from 'node:assert/strict';
import dgram from 'node:dgram';
import {once} from 'node:events';
import {MIXER_MODELS,identifyMixer} from '../shared/mixer-models.js';
import {X32_ASSIGN_SOURCES,X32_MATRIX_SOURCES} from '../shared/x32-routing.js';
import {supportsMixerAddress,toMixerAddress,fromMixerAddress} from '../src/mixer-capabilities.js';
import {PARAMETERS,toWire} from '../src/parameters.js';
import {XR18} from '../src/xr18.js';
import {ConsoleControl} from '../src/console-control.js';
import {LibraryStore} from '../src/library-store.js';
import {encodeOsc,decodeOsc,oscFloat} from '../src/osc.js';

test('X32 and M32 share an exactly bounded routing catalogue, isolated from XR18',()=>{
 assert.equal(identifyMixer('M32R')?.family,'x32');
 const addresses=X32_MATRIX_SOURCES.flatMap(prefix=>Array.from({length:6},(_,i)=>['on','level'].map(leaf=>`${prefix}/mix/0${i+1}/${leaf}`)).flat());
 for(const model of Object.values(MIXER_MODELS).filter(m=>m.family==='x32')){
  for(const a of addresses){
   assert.equal(supportsMixerAddress(model,a),true,a);
   assert.equal(supportsMixerAddress(MIXER_MODELS.XR18,a),false,a);
   assert.equal(fromMixerAddress(model,toMixerAddress(model,a)),a);
   assert.equal(PARAMETERS[a]!.type,a.endsWith('/on')?'i':'f');
  }
  for(const prefix of X32_ASSIGN_SOURCES)for(const leaf of ['lr','mono','mlevel']){
   const a=`${prefix}/mix/${leaf}`;
   assert.equal(supportsMixerAddress(model,a),true,a);
   assert.equal(fromMixerAddress(model,toMixerAddress(model,a)),a);
  }
  for(const address of ['/bus/0/mix/01/on','/bus/17/mix/01/on','/bus/1/mix/07/level','/mtx/01/mix/01/level','/main/m/mix/lr','/lr/mix/lr','/headamp/01/phantom','/routing/usb/01/src'])assert.equal(supportsMixerAddress(model,address),false,address);
 }
 assert.equal(toMixerAddress(MIXER_MODELS.M32,'/bus/1/mix/lr'),'/bus/01/mix/st');
 assert.equal(toMixerAddress(MIXER_MODELS.XR18,'/bus/1/mix/lr'),'/bus/1/mix/lr');
 assert.equal(toWire('/lr/mix/06/level',-90),0);
 assert.equal(toWire('/main/m/mix/06/level',0),.75);
 assert.throws(()=>toWire('/main/m/mix/06/level',11),/hors plage/);
});

for(const model of ['X32','M32'] as const)test(model+' strict UDP: exact native addresses, preview, scoped apply, readback and stale rejection',async()=>{
 const peer=dgram.createSocket('udp4');
 await new Promise<void>(resolve=>peer.bind(0,'127.0.0.1',resolve));
 const state=new Map<string,number>([
  ['/main/st/mix/fader',.5],['/bus/01/mix/st',0],['/bus/01/mix/06/on',0],
  ['/bus/01/mix/06/level',.25],['/main/st/mix/06/level',.25],['/main/m/mix/06/on',0],['/ch/32/mix/mono',0],['/ch/32/mix/mlevel',.125],
 ]);
 const sent:string[]=[],writes:string[]=[];
 peer.on('message',(packet,remote)=>{
  const m=decodeOsc(packet);sent.push(m.address);
  if(!state.has(m.address))return;
  if(m.args.length){
   writes.push(m.address);
   if(typeof m.args[0]==='number')state.set(m.address,m.args[0]);
   return; // Realistic: write has no required acknowledgement; the request below is separate.
  }
  const value=state.get(m.address)!;
  peer.send(encodeOsc(m.address,[/\/(st|on|mono)$/.test(m.address)?value:oscFloat(value)]),remote.port,remote.address);
 });
 const mixer=new XR18({mode:'real',host:'127.0.0.1',port:peer.address().port,enableWrites:true,autoSync:false,model});
 const library=new LibraryStore(':memory:');
 try{
  const connected=once(mixer,"connection",{signal:AbortSignal.timeout(3000)});
  await mixer.start();
  await connected;
  await mixer.readParameter('/lr/mix/fader');
  assert.equal(mixer.status().connected,true);
  assert.throws(()=>mixer.liveSet('/bus/1/mix/lr',1),/contrôle direct/);
  assert.throws(()=>mixer.liveSet('/bus/1/mix/06/level',.5),/contrôle direct/);
  const control=new ConsoleControl(mixer,library);
  const stale=await control.preview({'/bus/1/mix/lr':1});
  state.set('/bus/01/mix/st',1);
  await assert.rejects(control.apply(stale.token),/État modifié/);
  assert.deepEqual(writes,[]);
  state.set('/bus/01/mix/st',0);
  const p=await control.preview({'/bus/1/mix/lr':1,'/bus/1/mix/06/on':1,'/bus/1/mix/06/level':0,'/lr/mix/06/level':-10,'/main/m/mix/06/on':1,'/ch/32/mix/mono':1,'/ch/32/mix/mlevel':-10});
  assert.deepEqual(writes,[]);
  const result=await control.apply(p.token);
  assert.ok(result.backupId);
  assert.deepEqual(writes,['/bus/01/mix/st','/bus/01/mix/06/on','/bus/01/mix/06/level','/main/st/mix/06/level','/main/m/mix/06/on','/ch/32/mix/mono','/ch/32/mix/mlevel']);
  assert.equal(state.get('/bus/01/mix/06/level'),.75);
  assert.equal(await mixer.readParameter('/main/m/mix/06/on'),1);
  assert.equal(await mixer.readParameter('/lr/mix/fader'),.5);
  assert.ok(!sent.includes('/bus/01/mix/lr'));
 }finally{mixer.close();library.close();peer.close();}
});
