import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import type {ConcertCheck} from '../../shared/concert-check';

test('concert check matches saved projects by file, reports ambiguity and does not send changes',async()=>{
 const {JSDOM}=createRequire(import.meta.url)('jsdom');
 const dom=new JSDOM('<div id="root"></div>',{url:'http://localhost/',pretendToBeVisual:true});
 const songs=[
  {id:'a',title:'Save As',artist:'',bpm:null,projectId:'old',fileKey:'old-file'},
  {id:'b',title:'Reopened',artist:'',bpm:null,projectId:'before-reopen',fileKey:'same-file'},
  {id:'c',title:'Ambiguous',artist:'',bpm:null,fileKey:'duplicate'},
  {id:'d',title:'Manual',artist:'',bpm:null},
 ];
 const state:ConcertCheck={
  console:{model:'M32',mode:'real',connected:true,main:'off',rehearsal:true},
  reaper:{status:'ready',transport:'playing',tabs:[
   {id:'old',number:1,title:'New destination',saved:true,current:true,fileKey:'new-file'},
   {id:'after-reopen',number:2,title:'Reopened',saved:true,current:false,fileKey:'same-file'},
   {id:'copy1',number:3,title:'Copy 1',saved:true,current:false,fileKey:'duplicate'},
   {id:'copy2',number:4,title:'Copy 2',saved:true,current:false,fileKey:'duplicate'},
  ]},
  returns:{status:'unavailable',connected:0,prepared:0,localAddress:false},
 };
 const requests:unknown[]=[];
 const fetch=async (url:string,options:RequestInit)=>{requests.push([url,options.method]);return Response.json(state);};
 const React=await import('react');const originals=new Map();
 for(const [key,value] of Object.entries({window:dom.window,document:dom.window.document,navigator:dom.window.navigator,localStorage:dom.window.localStorage,React,fetch,IS_REACT_ACT_ENVIRONMENT:true})){
  originals.set(key,Object.getOwnPropertyDescriptor(globalThis,key));
  Object.defineProperty(globalThis,key,{configurable:true,value});
 }
 const {createRoot}=await import('react-dom/client');
 const {ConcertCheckPanel}=await import('../src/show/ConcertCheck');
 const root=createRoot(document.getElementById('root')!);
 try{
  await React.act(async()=>root.render(<ConcertCheckPanel entries={songs.map(song=>({song}))}/>));
  assert.deepEqual(requests,[]);
  await React.act(async()=>document.querySelector<HTMLButtonElement>('.concert-check button')!.click());
  const text=document.querySelector('.concert-check')!.textContent!;
  assert.match(text,/M32.*Console connectée.*Main stéréo coupé.*Mode Répétition actif/);
  assert.match(text,/Pont REAPER actif.*Onglets ouverts : 4.*Projet actif : 1 · New destination.*Un transport est déjà actif/);
  assert.match(text,/Save As · Onglet fermé/);
  assert.match(text,/Ambiguous · Plusieurs onglets correspondent au projet/);
  assert.doesNotMatch(text,/Reopened/);
  assert.match(text,/Morceaux sans projet REAPER lié : 1/);
  assert.match(text,/Partage QR non disponible/);
  assert.deepEqual(requests,[['/api/concert/check','GET']]);
  await React.act(async()=>root.render(<ConcertCheckPanel desktop={false} entries={songs.map(song=>({song}))}/>));
  const tablet=document.querySelector('.concert-check')!.textContent!;
  assert.match(tablet,/REAPER disponible sur ordinateur uniquement/);
  assert.match(tablet,/Main stéréo coupé/);
  assert.match(tablet,/Morceaux dans la setlist : 4/);
  assert.match(tablet,/Partage QR non disponible/);
  assert.doesNotMatch(tablet,/Onglets ouverts|Onglet fermé|Le pont|transport est déjà|Morceaux sans projet REAPER lié/);
  assert.deepEqual(requests,[['/api/concert/check','GET']]);

 }finally{
  await React.act(async()=>root.unmount());
  dom.window.close();
  for(const [k,d] of originals){if(d)Object.defineProperty(globalThis,k,d);else Reflect.deleteProperty(globalThis,k);}
 }
});
