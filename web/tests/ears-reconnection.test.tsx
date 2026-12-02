import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';

test('phone QR page distinguishes Wi-Fi loss, BandPilot error and unavailable REAPER',async()=>{
 const {JSDOM}=createRequire(import.meta.url)('jsdom');
 const dom=new JSDOM('<div id="root"></div>',{url:'http://localhost/ears/test-token',pretendToBeVisual:true});
 const sockets:TestSocket[]=[];
 class TestSocket{
  static OPEN=1;
  readyState=1;
  onmessage?:(event:{data:string})=>void;
  onclose?:(event:{code:number})=>void;
  constructor(){sockets.push(this);}
  close(){this.readyState=3;}
  send(){}
  receive(message:object){this.onmessage?.({data:JSON.stringify(message)});}
 }
 let mode='waiting',online=true;
 const fetch=async(path:string)=>{
  if(path.endsWith('/profiles'))return Response.json([]);
  if(mode==='network')throw TypeError('Failed to fetch');
  if(mode==='server')return new Response('',{status:500});
  return Response.json(null,mode==='reaper'?{headers:{'X-BandPilot-REAPER':'unavailable'}}:undefined);
 };
 Object.defineProperty(dom.window.navigator,'onLine',{get:()=>online});
 Object.defineProperty(dom.window.navigator,'wakeLock',{value:{request:async()=>({released:false,release:async()=>{},addEventListener:()=>{}})}});
 const React=await import('react');
 const originals=new Map();
 for(const [key,value] of Object.entries({window:dom.window,document:dom.window.document,navigator:dom.window.navigator,location:dom.window.location,localStorage:dom.window.localStorage,React,fetch,WebSocket:TestSocket,IS_REACT_ACT_ENVIRONMENT:true})){
  originals.set(key,Object.getOwnPropertyDescriptor(globalThis,key));
  Object.defineProperty(globalThis,key,{configurable:true,value});
 }
 const {createRoot}=await import('react-dom/client');
 const {EarsApp}=await import('../src/ears/EarsApp');
 const root=createRoot(document.getElementById('root')!);
 const read=()=>document.body.textContent??'';
 const tick=()=>React.act(async()=>{await new Promise(r=>setTimeout(r,300));});
 const logIn=()=>sockets.at(-1)?.receive({type:'snapshot',share:{name:'Retour test',bus:1},sources:[],values:{},cap:.75,control:true});
 try{
  await React.act(async()=>root.render(<EarsApp/>));
  await React.act(async()=>logIn());
  assert.match(read(),/En direct/);
  const mute=()=>document.querySelector<HTMLButtonElement>('.ea-mute')!;
  assert.equal(mute().disabled,false);
  const choose=async(text:string)=>await React.act(async()=>[...document.querySelectorAll<HTMLButtonElement>('nav button')].find(x=>x.textContent===text)!.click());
  await choose('Mon morceau');
  assert.match(read(),/En attente du morceau dans REAPER/);
  mode='network';
  await tick();
  assert.match(document.querySelector('.ea-song-sheet [role=status]')!.textContent!,/Reconnexion au Wi-Fi/);
  assert.doesNotMatch(read(),/REAPER indisponible/);
  online=false;
  await React.act(async()=>window.dispatchEvent(new dom.window.Event('offline')));
  assert.equal(mute().disabled,true);
  assert.doesNotMatch(read(),/Lecture seule/);
  mode='reaper';
  online=true;
  await React.act(async()=>window.dispatchEvent(new dom.window.Event('online')));
  assert.equal(sockets.length,2);
  assert.equal(mute().disabled,true);
  await React.act(async()=>logIn());
  assert.equal(mute().disabled,false);
  assert.match(read(),/REAPER indisponible sur l’ordinateur du groupe/);
  assert.doesNotMatch(read(),/Reconnexion au Wi-Fi/);
  mode='server';
  await tick();
  assert.match(read(),/Impossible de lire la fiche dans BandPilot/);
  assert.doesNotMatch(read(),/REAPER indisponible|Reconnexion au Wi-Fi/);
  mode='waiting';
  await tick();
  assert.match(read(),/En attente du morceau dans REAPER/);
 }finally{
  await React.act(async()=>root.unmount());
  dom.window.close();
  for(const [key,descriptor] of originals){if(descriptor)Object.defineProperty(globalThis,key,descriptor);else Reflect.deleteProperty(globalThis,key);}
 }
});
