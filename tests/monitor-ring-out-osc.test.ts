import {test} from 'node:test';
import assert from 'node:assert/strict';
import dgram from 'node:dgram';
import {randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {EqRta} from '../src/eq-rta.js';
import {XR18} from '../src/xr18.js';
import {encodeOsc,decodeOsc,oscFloat} from '../src/osc.js';
import {PARAMETERS,defaultWire} from '../src/parameters.js';
import {ConsoleControl} from '../src/console-control.js';
import {LibraryStore} from '../src/library-store.js';
import {MonitorRingOut} from '../src/monitor-ring-out.js';
import {previewMixPreparationBackup} from '../src/mix-preparation.js';

test('loopback XR18: mic 7 stays the RTA source, three cuts reach only linked buses 3/4, one undo restores both sides',async()=>{
 const peer=dgram.createSocket('udp4');await new Promise<void>(r=>peer.bind(0,'127.0.0.1',r));
 const values:Record<string,number>={'/-stat/rta/source':32,'/-stat/rta/pos':0,'/config/buslink/3-4':1,'/bus/3/eq/mode':1,'/bus/4/eq/mode':1};
 const before={...values},writes:string[]=[];
 peer.on('message',(packet,from)=>{
  const {address,args}=decodeOsc(packet);
  if(address==='/meters'&&args[0]==='/meters/4'){
   const buffer=Buffer.alloc(204);buffer.writeInt32LE(100);
   for(let i=0;i<100;i++)buffer.writeInt16LE((values['/-stat/rta/source']===6&&[44,56,71].includes(i)?-22:-75)*256,4+2*i);
   peer.send(encodeOsc('/meters/4',[buffer]),from.port,from.address);return;
  }
  const parameter=PARAMETERS[address];if(!parameter&&!Object.hasOwn(values,address))return;
  if(args.length){if(!address.startsWith('/-stat/'))writes.push(address);values[address]=Number(args[0]);}
  const value=values[address]??defaultWire(parameter!);
  peer.send(encodeOsc(address,[parameter?.type==='f'?oscFloat(Number(value)):value]),from.port,from.address);
 });
 const xr=new XR18({mode:'real',host:'127.0.0.1',port:(peer.address() as {port:number}).port,enableWrites:true});
 const rta=new EqRta(xr,()=>false),lib=new LibraryStore(':memory:'),control=new ConsoleControl(xr,lib);
 const pass=new MonitorRingOut(xr,control,lib,rta),id=randomUUID();
 try{
  const connected=new Promise<void>(r=>xr.once('connection',()=>r()));await xr.start();await connected;
  const {token}=await rta.start({kind:'ch',n:7},false);
  await delay(400);await rta.read(token);await delay(70);
  await pass.arm(token,'admin',id,7,4,true);assert.deepEqual(writes,[]);
  const until=Date.now()+10000;
  while(writes.length<6&&Date.now()<until){await delay(260);await pass.pulse(token,'admin',id);}
  const result=await pass.stop(token,'admin',id);
  assert.equal(result.cuts.length,3);assert.ok(result.backupId);assert.equal(lib.list('mix-preparation-backup').length,1);
  assert.equal(values['/-stat/rta/source'],6);assert.equal(new Set(writes).size,6);
  assert.ok(writes.every(a=>/^\/bus\/[34]\/geq\//.test(a)));assert.ok(result.cuts.every(c=>Math.abs(c.afterDb-c.beforeDb+2)<.001));
  await rta.stop(token);
  const restarted=new ConsoleControl(xr,lib),undo=await previewMixPreparationBackup(xr,restarted,lib,result.backupId);
  await restarted.apply(undo.token);assert.equal(writes.length,12);
  for(const address of Object.keys(values))assert.equal(values[address],before[address]??defaultWire(PARAMETERS[address]!));
 }finally{await rta.close();xr.close();lib.close();peer.close();}
});
