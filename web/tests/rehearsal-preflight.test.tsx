import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';

test('desktop verifies all listed tabs and shows old-bridge instructions; monitor view has no preflight control',async()=>{
 const {JSDOM}=createRequire(import.meta.url)('jsdom');
 const dom=new JSDOM('<div id="root"></div>',{url:'http://localhost/',pretendToBeVisual:true});
 const checks=[
  {id:'a',title:'Identique',number:1,saved:true,click:true,announcements:false,lyrics:'ready'},
  {id:'b',title:'Identique',number:2,saved:false,click:false,announcements:true,lyrics:'unsaved'},
 ];
 const state={bridge:'ready',transport:'idle',tabs:[]};
 let preflight:unknown={bridge:'ready',tabs:checks};
 const requests:string[]=[];
 const fetch=async(path:string,options:RequestInit)=>{
  requests.push(path);
  if(path.endsWith('/preflight'))return Response.json(preflight);
  if(path.endsWith('/configured-inputs'))return Response.json([]);
  if(path.endsWith('/install')){assert.equal(options.method,'POST');return Response.json({installed:true,restartNeeded:true});}
  return Response.json(state);
 };
 const React=await import('react');
 const originals=new Map();
 for(const [key,value] of Object.entries({window:dom.window,document:dom.window.document,navigator:dom.window.navigator,localStorage:dom.window.localStorage,React,fetch,IS_REACT_ACT_ENVIRONMENT:true})){
  originals.set(key,Object.getOwnPropertyDescriptor(globalThis,key));
  Object.defineProperty(globalThis,key,{configurable:true,value});
 }
 const {createRoot}=await import('react-dom/client');
 const {RehearsalDesk}=await import('../src/show/RehearsalDesk');
 const root=createRoot(document.getElementById('root')!);
 try{
  await React.act(async()=>root.render(<RehearsalDesk/>));
  const panel=document.querySelector<HTMLElement>('.bp-preflight')!;
  assert.ok(panel);
  const check=panel.querySelector('button')!;
  assert.match(check.textContent??'',/Vérifier la répète/);
  assert.equal(requests.includes('/api/rehearsal-desk/preflight'),false);
  await React.act(async()=>check.click());
  const rows=[...panel.querySelectorAll('.bp-preflight-list>li')].map(e=>e.textContent);
  assert.equal(rows.length,2);
  assert.match(rows[0]!,/1 · Identique.*Clic disponible.*Annonces manquantes.*Paroles disponibles/);
  assert.match(rows[1]!,/2 · Identique.*Clic manquant.*Annonces disponibles.*Enregistre le projet/);
  preflight={bridge:'update',tabs:[]};
  await React.act(async()=>check.click());
  assert.match(panel.textContent??'',/redémarre REAPER/);
  await React.act(async()=>panel.querySelectorAll('button')[1]!.click());
  assert.ok(requests.includes('/api/show/install'));
  assert.match(panel.textContent??'',/Pont installé/);
  await React.act(async()=>root.render(<RehearsalDesk token="manager"/>));
  assert.equal(document.querySelector('.bp-preflight'),null);
 }finally{
  await React.act(async()=>root.unmount());
  dom.window.close();
  for(const [key,descriptor] of originals){if(descriptor)Object.defineProperty(globalThis,key,descriptor);else Reflect.deleteProperty(globalThis,key);}
 }
});
