import test from 'node:test';
import assert from 'node:assert/strict';
import {exportNativeChannel,importNativeChannel} from '../src/native-channel.js';
import {channelPresetValues,validateChannelPreset} from '../src/channel-presets.js';
import {prepareKit,previewKit} from '../src/preset-recipes.js';
import {DRUM_MIC_PRESETS,PICKUP_NOTES,type ChannelKit} from '../shared/preset-recipe.js';
import {PROCESSING_PRESETS} from '../src/coach-presets.js';
import {PRESET_SECTIONS} from '../shared/channel-preset.js';
import {XR18} from '../src/xr18.js';
import {LibraryStore} from '../src/library-store.js';
import {ConsoleControl} from '../src/console-control.js';
import {previewChannelBackup} from '../src/channel-operations.js';
import {parseLibraryFile} from '../web/src/library-files.js';
import {fromWire} from '../src/parameters.js';

const native=[
 '/config/name "Fixture"', '/config/color 2', '/preamp +1.0 ON OFF ON 120',
 '/gate ON EXP2 -42 12 2 60 140 SELF', '/gate/filter OFF 3.0 850',
 '/eq ON', '/eq/1 PEQ 1k20 -2.50 1.4',
 '/dyn OFF COMP RMS LOG -18 3.0 2 0 15 10 120 100 SELF OFF',
 '/mix ON -12 ON +0','/mix/01 -9 OFF PRE +0'
].join('\r\n');

test('native mono processing file uses relative X-Air nodes, real units and independent blocks',()=>{
 const data=parseLibraryFile('Fixture.CHN','\uFEFF'+native);
 assert.equal(data.kind,'native-channel');
 for(const model of ['XR18','X18','XR16','MR12'] as const){
  const p=importNativeChannel(data.data,model);
  assert.deepEqual(p.sections,[...PRESET_SECTIONS]);
  assert.ok(Object.keys(p.values).every(k=>!/^(config|mix)\/|rtnsw|rtntrim|invert/.test(k)));
  assert.ok(Math.abs(Number(fromWire('/ch/01/eq/1/f',p.values['eq/1/f']!))-1200)<1e-6);
  const out=exportNativeChannel(p);
  assert.match(out,/\/preamp\/hpf 120/);assert.doesNotMatch(out,/^\/preamp |\/mix|\/config|\/headamp/m);
  const round=importNativeChannel(out,model);
  for(const key of Object.keys(p.values))assert.ok(Math.abs(Number(p.values[key])-Number(round.values[key]))<1e-6,key);
 }
 assert.throws(()=>importNativeChannel(native,'X32'));
 for(const malformed of ['/eq ON\n/eq OFF','/eq/1 PEQ NaN 0 1','/eq/1 PEQ 10 0 1','/ch/01/eq ON','/config/name "Fixture"'])assert.throws(()=>importNativeChannel(malformed,'XR18'));
 const omitted:string[]=[];
 const keyed=importNativeChannel(native.replace('140 SELF','140 Ch07'),'XR18',omitted);
 assert.deepEqual(omitted,['gate']);assert.ok(!keyed.sections.includes('gate'));
});

test('channel files accept binary switches in grouped nodes and individual fields',()=>{
 const numeric=native.replace('/gate ON','/gate 1').replace('/dyn OFF','/dyn 0')+'\n/dyn/filter/on 1';
 const named=native+'\n/dyn/filter/on ON';
 const preset=importNativeChannel(numeric,'XR18');
 assert.deepEqual(preset,importNativeChannel(named,'XR18'));
 assert.match(exportNativeChannel(preset),/^\/gate ON /m);
 assert.match(exportNativeChannel(preset),/^\/dyn OFF /m);
 for(const value of ['2','-1','1.0','true']){
  assert.throws(()=>importNativeChannel('/gate/on '+value,'XR18'),/Interrupteur invalide/);
 }
});

test('legacy mono and stereo JSON retain saved HPF values by default and expose separate recalls',()=>{
 const xr=new XR18({mode:'simulation',host:'127.0.0.1',enableWrites:false,port:10024,model:'X18'});
 try{
  const old={format:'bandpilot-channel-preset',model:'X18',sourceChannel:1,sections:['eq'],values:{'eq/on':1,'preamp/hpon':1,'preamp/hpf':.4}};
  for(const data of [{...old,version:1},{...old,version:2,stereo:true,linked:false,rightValues:{...old.values,'preamp/hpf':.7}}]){
   const p=validateChannelPreset(data);
   assert.deepEqual(p.sections,['eq','hpf']);assert.deepEqual(validateChannelPreset(JSON.parse(JSON.stringify(p))),p);
   const eq=channelPresetValues(xr,p,3,['eq']),hp=channelPresetValues(xr,p,3,['hpf']);
   assert.ok(Object.keys(eq).every(k=>k.includes('/eq/')));assert.ok(Object.keys(hp).every(k=>k.includes('/preamp/hp')));
   assert.deepEqual(channelPresetValues(xr,data,3),{...eq,...hp});
  }
 }finally{xr.close();}
});

test('factory cards, room variants and nine-mic kit preview, apply and undo in simulation',async()=>{
 const xr=new XR18({mode:'simulation',host:'127.0.0.1',port:10024,enableWrites:false,model:'XR18'});
 const lib=new LibraryStore(':memory:'),control=new ConsoleControl(xr,lib);
 try{
  for(const p of PROCESSING_PRESETS){
   assert.ok(PICKUP_NOTES[p.id]?.every(Boolean));
   for(const sound of ['live-rock','natural'] as const){
    const r=prepareKit({version:1,model:'XR18',rows:[{name:p.name,channel:2,sections:['eq'],source:{kind:'factory',instrument:p.id,sound,room:{band:3,frequency:1000,gain:-2}}}]},'XR18').rows[0]!;
    assert.ok(r.source.kind==='preset'&&r.source.preset.notes?.reason);
    if(r.source.kind==='preset')assert.equal(fromWire('/ch/01/eq/3/g',r.source.preset.values['eq/3/g']!),-2);
   }
  }
  const kit:ChannelKit={version:1,model:'XR18',rows:DRUM_MIC_PRESETS.map((id,i)=>({name:id,channel:i+1,sections:[...PRESET_SECTIONS],source:{kind:'factory',instrument:id,sound:'natural'}}))};
  const before=await control.capture();
  const stored=lib.save('channel-kit','Nine',prepareKit(kit,'XR18'));const saved=lib.get(stored.id).data as ChannelKit;
  const full=await previewKit(xr,control,saved);
  assert.equal(new Set(full.changes.map(c=>c.address.split('/')[2])).size,9);
  const partial={...saved,rows:saved.rows.slice(2,5).map(r=>({...r,channel:r.channel+7,sections:['hpf']}))};
  const plan=await previewKit(xr,control,partial);
  assert.ok(plan.changes.every(c=>/^\/ch\/(10|11|12)\/preamp\/hp/.test(c.address)));
  assert.deepEqual(await control.capture(),before);
  const applied=await control.apply(plan.token);
  assert.equal(applied.ok,true);
  const undo=await previewChannelBackup(xr,control,lib,applied.backupId);
  await control.apply(undo.token);assert.deepEqual(await control.capture(),before);
  assert.throws(()=>prepareKit({...kit,rows:[kit.rows[0],kit.rows[0]]},'XR18'));
 }finally{xr.close();lib.close();}
});

test('factory kits and instrument-specific styles resolve on X-Air and M-Air without gain, routing or threshold recalls',async()=>{
 const {FACTORY_KITS}=await import('../shared/preset-recipe.js');
 const {STRIP_STYLES,factoryStripPreset}=await import('../src/factory-strips.js');
 const ids=PROCESSING_PRESETS.map(p=>p.id);
 assert.equal(ids.length,new Set(ids).size);
 for(const model of ['XR12','MR12','XR16','MR18','X18','XR18'] as const){
  for(const k of FACTORY_KITS){
   const rows=k.instruments.map((instrument,i)=>({name:instrument,channel:i+1,sections:['hpf','eq'],source:{kind:'factory',instrument,sound:'natural'}}));
   assert.equal(prepareKit({version:1,model,rows},model).rows.length,rows.length);
  }
  for(const style of STRIP_STYLES){
   const source={kind:'factory',instrument:style.instrument,sound:'live-rock',variant:style.id};
   const row=prepareKit({version:1,model,rows:[{name:style.label,channel:1,sections:[...PRESET_SECTIONS],source}]},model).rows[0]!;
   assert.equal(row.source.kind,'preset');if(row.source.kind!=='preset')continue;
   assert.equal(row.source.preset.notes?.reason,style.reason);
   assert.ok(Object.keys(row.source.preset.values).every(k=>/^(preamp\/hp|eq\/|gate\/|dyn\/)/.test(k)&&!k.endsWith('/thr')));
   assert.notDeepEqual(factoryStripPreset(style.instrument,'live-rock').eq,factoryStripPreset(style.instrument,'live-rock',style.id).eq);
   assert.throws(()=>factoryStripPreset('cajon','live-rock',style.id));
  }
 }
});
