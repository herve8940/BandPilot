import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';

test('X32 routing UI requests confirmation for known addresses and never writes missing or read-only values',async()=>{
 const {JSDOM}=createRequire(import.meta.url)('jsdom');
 const dom=new JSDOM('<div id="root"></div>',{url:'http://localhost/',pretendToBeVisual:true});
 const React=await import('react');
 const originals=new Map<string,PropertyDescriptor|undefined>();
 for(const [key,value] of Object.entries({window:dom.window,document:dom.window.document,navigator:dom.window.navigator,localStorage:dom.window.localStorage,React,IS_REACT_ACT_ENVIRONMENT:true})){
  originals.set(key,Object.getOwnPropertyDescriptor(globalThis,key));
  Object.defineProperty(globalThis,key,{configurable:true,value});
 }
 const {createRoot}=await import('react-dom/client');
 const {X32Routes}=await import('../src/X32Routes');
 const root=createRoot(document.getElementById('root')!);
 const calls:{values:Record<string,number>;question:string}[]=[];
 const confirmed=async(values:Record<string,number>,question:string)=>{calls.push({values,question});return false;};
 const vals={'/bus/16/mix/lr':0,'/bus/16/mix/06/on':0};
 const render=(writable:boolean)=>root.render(<X32Routes prefix="/bus/16" source="Bus 16" values={vals} writable={writable} confirmed={confirmed}/>);
 const pick=(target:string)=>document.querySelector<HTMLButtonElement>(`[aria-label="${target} · Envoi activé"]`)!;
 try{
  await React.act(async()=>render(true));
  assert.equal(document.querySelectorAll('.x32-matrix-row').length,8);
  assert.equal(pick('Matrice 5').disabled,true);
  await React.act(async()=>pick('Matrice 6').click());
  assert.deepEqual(calls.map(c=>c.values),[{'/bus/16/mix/06/on':1}]);
  assert.match(calls[0]!.question,/Bus 16 → Matrice 6/);
  assert.equal(pick('Matrice 6').getAttribute('aria-pressed'),'false','dismissing the confirmation keeps the readback');
  await React.act(async()=>render(false));
  assert.equal(pick('Main stéréo').disabled,true);
  await React.act(async()=>pick('Main stéréo').click());
  assert.equal(calls.length,1);
 }finally{
  await React.act(async()=>root.unmount());
  dom.window.close();
  for(const [key,descriptor] of originals){if(descriptor)Object.defineProperty(globalThis,key,descriptor);else Reflect.deleteProperty(globalThis,key);}
 }
});
