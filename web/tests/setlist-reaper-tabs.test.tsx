import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import type {RehearsalStatus} from '../../shared/rehearsal-desk';
const {JSDOM}=createRequire(import.meta.url)('jsdom');

test('active setlist distinguishes same-title versions and tracks closing, offline bridge and reopening',async()=>{
 const dom=new JSDOM('<div id="root"></div>',{url:'http://127.0.0.1:3819'});
 const saved=new Map<string,PropertyDescriptor|undefined>();
 function global(key:string,value:unknown){saved.set(key,Object.getOwnPropertyDescriptor(globalThis,key));Object.defineProperty(globalThis,key,{configurable:true,value,writable:true});}
 for(const k of ['window','document','navigator','localStorage'] as const)global(k,k==='window'?dom.window:dom.window[k]);
 const React=await import('react');global('React',React);global('IS_REACT_ACT_ENVIRONMENT',true);
 const {createRoot}=await import('react-dom/client'),{ActiveSetlist}=await import('../src/ActiveSetlist');
 const root=createRoot(document.getElementById('root')!);
 const entries=[
  {index:0,song:{id:'original',title:'Final',artist:'',bpm:null,projectId:'oldA',fileKey:'pathA',projectFolder:'Live'}},
  {index:1,song:{id:'other',title:'Final',artist:'',bpm:null,projectId:'oldB',fileKey:'pathB',projectFolder:'Démo'}},
  {index:2,song:{id:'manual',title:'Final',artist:'',bpm:123}},
 ];
 const live={id:'newA',title:'Final',number:1,current:true,saved:true,projectFolder:'Live',fileKey:'pathA'};
 const demo={...live,id:'oldB',number:2,current:false,fileKey:'pathB',projectFolder:'Démo'};
 let state:RehearsalStatus={bridge:'ready',transport:'idle',tabs:[live,demo]};
 const calls:string[][]=[];
 global('fetch',async(path:unknown,init?:RequestInit)=>{
  assert.equal(path,'/api/rehearsal-desk/state?files=1');assert.equal(init?.method,'GET');
  return new Response(JSON.stringify(state),{status:200});
 });
 const labels=()=>Array.from(document.querySelectorAll('.setlist-row')).map(row=>row.textContent!);
 const launch=()=>document.querySelector<HTMLButtonElement>('.setlist-rehearse')!;
 const choose=(i:number)=>React.act(async()=>document.querySelectorAll<HTMLButtonElement>('.setlist-pick')[i]!.click());
 const mount=(checkProjects=true)=>React.act(async()=>root.render(<ActiveSetlist entries={entries} move={()=>{}} remove={()=>{}}
  checkProjects={checkProjects} rehearse={(name,id)=>calls.push(id?[name,id]:[name])}/>));
 const waitPoll=()=>React.act(async()=>{await new Promise(r=>setTimeout(r,1600));});
 try{
  await mount();
  assert.match(labels()[0]!,/FinalLive/);assert.match(labels()[1]!,/FinalDémo/);assert.match(labels()[2]!,/FinalVersion 3/);
  launch().click();assert.deepEqual(calls.pop(),['Final','newA'],'saved file matches despite new live project id');
  state={bridge:'ready',transport:'idle',tabs:[demo]};
  await waitPoll();assert.match(labels()[0]!,/FinalLiveOnglet fermé/);assert.equal(launch().disabled,true);
  await choose(1);launch().click();assert.deepEqual(calls.pop(),['Final','oldB']);
  state={bridge:'offline',transport:'idle',tabs:[]};
  await waitPoll();assert.match(labels()[0]!,/Statut REAPER indisponible/);assert.doesNotMatch(labels()[0]!,/Onglet fermé/);assert.equal(launch().disabled,true);
  await choose(2);launch().click();assert.deepEqual(calls.pop(),['Final'],'manual songs still work');
  state={bridge:'ready',transport:'idle',tabs:[{...live,id:'reopened'},demo]};
  await waitPoll();await choose(0);assert.doesNotMatch(labels()[0]!,/Onglet fermé|indisponible/);launch().click();assert.deepEqual(calls.pop(),['Final','reopened']);
 }finally{
  await React.act(async()=>root.unmount());
  dom.window.close();
  for(const [key,descriptor] of saved){if(descriptor)Object.defineProperty(globalThis,key,descriptor);else Reflect.deleteProperty(globalThis,key);}
 }
});
