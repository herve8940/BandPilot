import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';

test('Android guides manual concert, offers no live mic, and exposes MIDI only if Web MIDI exists',async()=>{
 const {JSDOM}=createRequire(import.meta.url)('jsdom');
 const dom=new JSDOM('<div></div>',{url:'http://localhost'});
 (dom.window as any).BandPilotAndroid={};
 const React=await import('react');
 const originals=new Map();
 for(const [key,value] of Object.entries({window:dom.window,document:dom.window.document,navigator:dom.window.navigator,localStorage:dom.window.localStorage,sessionStorage:dom.window.sessionStorage,React})){
  originals.set(key,Object.getOwnPropertyDescriptor(globalThis,key));
  Object.defineProperty(globalThis,key,{configurable:true,value});
 }
 try{
  const {renderToStaticMarkup}=await import('react-dom/server');
  const {isAndroid,showMidiControls}=await import('../src/platform');
  const {Concert}=await import('../src/show/Concert');
  const {AcousticMeasurement}=await import('../src/expert/AcousticMeasurement');
  const {MidiControls}=await import('../src/expert/MidiControls');
  assert.equal(isAndroid,true);
  assert.equal(showMidiControls(),false);
  assert.equal(renderToStaticMarkup(<MidiControls values={{}} set={()=>{}} canWrite={false}/>),'');
  Object.defineProperty(dom.window.navigator,'requestMIDIAccess',{value:()=>{}});
  assert.equal(showMidiControls(),true);
  const empty=renderToStaticMarkup(<Concert entries={[]} onSetlist={()=>{}} onSheet={()=>{}}/>);
  assert.match(empty,/Dans Répertoire, ajoute manuellement/);
  assert.match(empty,/REAPER et l’Atelier du son nécessitent BandPilot sur ordinateur/);
  assert.doesNotMatch(empty,/morceaux ouverts dans Répéter/);
  const active=renderToStaticMarkup(<Concert entries={[{index:0,song:{id:'song',title:'Fixture',artist:'Test',bpm:120,hasPdf:true}}]} onSetlist={()=>{}} onSheet={()=>{}}/>);
  assert.match(active,/Ouvrir la fiche PDF/);
  assert.match(active,/Commencer le concert/);
  assert.match(active,/sans piloter le son/);
  assert.doesNotMatch(active,/Ouvrir dans REAPER/);
  const room=renderToStaticMarkup(<AcousticMeasurement curve={null} onCurve={()=>{}}/>);
  assert.match(room,/importe un fichier de mesure/);
  assert.doesNotMatch(room,/Mesurer le bruit de fond|Calibration du micro/);
 }finally{
  dom.window.close();
  for(const [key,descriptor] of originals){if(descriptor)Object.defineProperty(globalThis,key,descriptor);else Reflect.deleteProperty(globalThis,key);}
 }
});
