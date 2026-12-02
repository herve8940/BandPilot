import {test} from 'node:test';
import assert from 'node:assert/strict';
import dgram from 'node:dgram';
import {setTimeout as delay} from 'node:timers/promises';
import {EqRta} from '../src/eq-rta.js';
import {XR18} from '../src/xr18.js';
import {encodeOsc,decodeOsc,oscFloat} from '../src/osc.js';
import {PARAMETERS,defaultWire} from '../src/parameters.js';
import {ConsoleControl} from '../src/console-control.js';
import {LibraryStore} from '../src/library-store.js';
import {previewMixPreparationBackup} from '../src/mix-preparation.js';
import {previewMeasuredChannelNotch} from '../src/channel-notch.js';

test('OSC loopback: after the tone stops, confirm a notch on input 7, restore it, and reject a retargeted analyser',async()=>{
 const peer=dgram.createSocket('udp4');await new Promise<void>(r=>peer.bind(0,'127.0.0.1',r));
 const values:Record<string,number>={'/-stat/rta/source':32,'/-stat/rta/pos':0,'/ch/07/eq/2/type':2,'/ch/07/eq/2/f':.5,'/ch/07/eq/2/q':.5,'/ch/07/eq/2/g':.5};
 const baseline={...values},writes:string[]=[];let tone=true;
 peer.on('message',(packet,from)=>{
  const {address,args}=decodeOsc(packet);
  if(address==='/meters'&&args[0]==='/meters/4'){
   const b=Buffer.alloc(204);b.writeInt32LE(100);
   for(let i=0;i<100;i++)b.writeInt16LE((tone&&i===55?-26:-75)*256,4+2*i);
   peer.send(encodeOsc('/meters/4',[b]),from.port,from.address);return;
  }
  const p=PARAMETERS[address];
  if(!p&&!Object.hasOwn(values,address))return;
  if(args.length){if(!address.startsWith('/-stat/'))writes.push(address);values[address]=Number(args[0]);}
  const value=values[address]??defaultWire(p!);
  peer.send(encodeOsc(address,[p?.type==='f'?oscFloat(Number(value)):value]),from.port,from.address);
 });
 const xr=new XR18({mode:'real',host:'127.0.0.1',port:(peer.address() as {port:number}).port,enableWrites:true});
 const rta=new EqRta(xr,()=>false),lib=new LibraryStore(':memory:'),control=new ConsoleControl(xr,lib);
 try{
  const connected=new Promise<void>(resolve=>xr.once('connection',()=>resolve()));
  await xr.start();await connected;await xr.query('/lr/mix/fader');
  const {token}=await rta.start({kind:'ch',n:7},false);
  const until=Date.now()+9000;
  while(!(await rta.read(token)).channelPeaks?.length&&Date.now()<until)await delay(250);
  tone=false;
  await assert.rejects(previewMeasuredChannelNotch(xr,control,rta,token,6,55));
  const plan=await previewMeasuredChannelNotch(xr,control,rta,token,7,55);
  assert.equal(plan.band,2);assert.deepEqual(writes,[]);
  const applied=await control.apply(plan.token);
  assert.equal(applied.readbackCompared,true);
  assert.deepEqual(writes.sort(),['/ch/07/eq/2/f','/ch/07/eq/2/g','/ch/07/eq/2/q']);
  assert.ok(values['/ch/07/eq/2/g']!<.5);
  const undo=await previewMixPreparationBackup(xr,control,lib,applied.backupId);await control.apply(undo.token);
  for(const address of writes)assert.equal(values[address],baseline[address]);
  const raced=await previewMeasuredChannelNotch(xr,control,rta,token,7,55),count=writes.length;
  values['/-stat/rta/source']=2;
  await assert.rejects(control.apply(raced.token),/source RTA/);assert.equal(writes.length,count);
 }finally{await rta.close();xr.close();lib.close();peer.close();}
});
