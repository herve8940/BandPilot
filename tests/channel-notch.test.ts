import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ChannelPeaks} from '../shared/channel-peaks.js';
import {XR18} from '../src/xr18.js';
import {ConsoleControl} from '../src/console-control.js';
import {previewChannelNotch} from '../src/channel-notch.js';
import {LibraryStore} from '../src/library-store.js';
import {previewMixPreparationBackup} from '../src/mix-preparation.js';
import {fromWire,toWire} from '../src/parameters.js';

test('two stationary peaks survive silence while transients, slopes, plateaus, repeated packets and sweeping tones are rejected',()=>{
 const history=new ChannelPeaks();
 const frames=(at:number)=>{
  const bands=Array<number>(100).fill(-70);
  bands.fill(-25,12,28);bands[37]=-25;bands[75]=-30;bands[85]=-57;bands[50+Math.floor(at/400)]=-20;
  return {at,bands};
 };
 for(let at=0;at<=1600;at+=400){history.update(frames(at),at);history.update(frames(at),at);}
 assert.deepEqual(history.recent(1600),[]);
 history.update(frames(2000),2000);
 assert.deepEqual(history.recent(2000).map(p=>p.anchor),[37,75]);
 history.update({at:2400,bands:Array(100).fill(-80)},2400);
 assert.equal(history.recent(31000).length,2);assert.equal(history.recent(32000).length,0);
 const gap=new ChannelPeaks();for(const at of [0,400,800,2000,2400,2800])gap.update(frames(at),at);
 assert.deepEqual(gap.recent(2800),[]);
});

test('one free bell is used; preview is silent, undo restores the complete scene across X-Air models',async()=>{
 for(const model of ['XR18','X18','MR12','XR16'] as const){
  const xr=new XR18({mode:'simulation',host:'127.0.0.1',port:10024,enableWrites:false,model});
  const lib=new LibraryStore(':memory:'),control=new ConsoleControl(xr,lib);
  try{
   const ch=7,p='/ch/07/eq/';await xr.writeParameter(p+'3/type',2);await xr.writeParameter(p+'3/g',.5);
   await xr.writeParameter(p+'2/type',4);await xr.writeParameter(p+'2/g',.7);
   const before=await control.capture();
   const plan=await previewChannelNotch(xr,control,ch,1010);
   assert.equal(plan.band,3);assert.deepEqual(await control.capture(),before);
   assert.ok(plan.changes.every(c=>/^\/ch\/07\/eq\/3\/(q|f|g)$/.test(c.address)));
   const result=await control.apply(plan.token);assert.ok(result.ok);
   assert.equal(Math.round(Number(fromWire(p+'3/g',await xr.readParameter(p+'3/g')))),-2);
   const after=await control.capture();
   for(const c of plan.changes)after.values[c.address]=before.values[c.address]!;
   assert.deepEqual(after,before);
   await assert.rejects(previewChannelNotch(xr,control,ch,1030),/déjà atténuée/);
   const undo=await previewMixPreparationBackup(xr,control,lib,result.backupId);await control.apply(undo.token);
   assert.deepEqual(await control.capture(),before);
  }finally{xr.close();lib.close();}
 }
});

test('existing filters, shared stereo EQ, bypassed channels and a change after preview are protected',async()=>{
 const xr=new XR18({mode:'simulation',host:'127.0.0.1',port:10024,enableWrites:false});
 const lib=new LibraryStore(':memory:'),control=new ConsoleControl(xr,lib);
 const p='/ch/01/eq/',prepare=()=>previewChannelNotch(xr,control,1,900);
 try{
  for(let n=1;n<=4;n++){await xr.writeParameter(p+n+'/type',n===1?0:2);await xr.writeParameter(p+n+'/g',toWire(p+n+'/g',4));}
  await assert.rejects(prepare(),/quatre bandes/);
  await assert.rejects(previewChannelNotch(xr,control,1,900,1),/gain positif/);
  const replace=await previewChannelNotch(xr,control,1,900,3);assert.equal(replace.replacesBoost,true);
  assert.equal(replace.changes[0]!.address,p+'3/g');
  const original=await control.capture(),replaced=await control.apply(replace.token);
  const undo=await previewMixPreparationBackup(xr,control,lib,replaced.backupId);assert.equal(undo.changes.at(-1)!.address,p+'3/g');
  await control.apply(undo.token);assert.deepEqual(await control.capture(),original);
  await xr.writeParameter(p+'2/g',.5);
  await xr.writeParameter('/config/chlink/1-2',1);await xr.writeParameter('/config/linkcfg/eq',1);
  await assert.rejects(prepare(),/paire stéréo/);
  await xr.writeParameter('/config/linkcfg/eq',0);const split=await prepare();assert.ok(split.changes.every(c=>c.address.startsWith(p+'2/')));
  await xr.writeParameter('/config/linkcfg/eq',1);await assert.rejects(control.apply(split.token),/modifié/);
  await xr.writeParameter('/config/chlink/1-2',0);const plan=await prepare();
  await xr.writeParameter(p+'on',0);await assert.rejects(control.apply(plan.token),/modifié/);await assert.rejects(prepare(),/désactivé/);
  await xr.writeParameter(p+'on',1);const edited=await prepare();await xr.writeParameter(p+'2/type',0);
  await assert.rejects(control.apply(edited.token),/modifié/);
  assert.equal(await xr.readParameter(p+'2/g'),.5);
 }finally{xr.close();lib.close();}
});
