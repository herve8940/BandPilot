import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,rm,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {RehearsalDesk} from '../src/rehearsal-desk.js';
import type {ReaperBridge} from '../src/reaper-bridge.js';

test('preflight checks each open tab independently, never reveals local paths, and distinguishes missing from unpublished or unsaved lyrics',async()=>{
 const root=await mkdtemp(join(tmpdir(),'bandpilot-preflight-'));
 try{
  const path=async(label:string,lyrics:boolean,source=false)=>{
   const folder=join(root,label+'.bandstudio','Exports','demo');
   await mkdir(folder,{recursive:true});
   const file=join(folder,'Song.rpp');
   const lines=[{start:1,end:3,text:'Song lyric'}];
   await writeFile(file,'REAPER');
   await writeFile(join(folder,'bandstudio-project.json'),JSON.stringify({exportPreroll:1,lyrics:lyrics?lines:[]}));
   if(source)await writeFile(join(root,label+'.bandstudio','project.json'),JSON.stringify({lyrics:lines}));
   return file;
  };
  const tracks=await Promise.all([path('first',true),path('second',false,true),path('third',false)]);
  const tabs=[...tracks,''].map((path,i)=>({id:String(i),path,title:'Same',number:i+1,saved:!!path,click:i%2===0,announcements:i===0}));
  const calls:string[]=[];
  let running=false,supported=true;
  const bridge={alive:()=>running,supportsRehearsal:()=>true,supportsPreflight:()=>supported,call:async(name:string)=>{
   calls.push(name);return {tabs};
  }} as Pick<ReaperBridge,'alive'|'supportsRehearsal'|'supportsPreflight'|'call'>;
  const desk=new RehearsalDesk(bridge,()=>false);
  assert.deepEqual(await desk.preflight(),{bridge:'offline',tabs:[]});
  running=true;supported=false;
  assert.deepEqual(await desk.preflight(),{bridge:'update',tabs:[]});
  assert.deepEqual(calls,[]);
  supported=true;
  const res=await desk.preflight();
  assert.equal(res.bridge,'ready');
  assert.deepEqual(res.tabs.map(x=>[x.title,x.number,x.click,x.announcements,x.lyrics]),[
   ['Same',1,true,true,'ready'],['Same',2,false,false,'source'],['Same',3,true,false,'missing'],['Same',4,false,false,'unsaved'],
  ]);
  assert.equal(JSON.stringify(res).includes(root),false);
  assert.deepEqual(calls,['rehearsal_preflight']);
  assert.equal((await desk.preflight(()=>true)).tabs[1]?.lyrics,'ready');
  tabs.length=0;
  assert.deepEqual(await desk.preflight(),{bridge:'ready',tabs:[]});
 }finally{await rm(root,{recursive:true,force:true});}
});
