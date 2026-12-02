import test from 'node:test';
import assert from 'node:assert/strict';
import {concertCheck} from '../src/concert-check.js';
import {XR18} from '../src/xr18.js';

const qr={running:true,port:8018,addresses:['192.168.10.11'],clients:2,shares:[{token:'private',name:'Private name'}]};
const tab={id:'a',title:'Song',number:1,saved:true,current:true,fileKey:'file-key',filePath:'/local/private.rpp'};
const desk={state:async (...args:unknown[])=>{
 assert.deepEqual(args,[undefined,false,undefined,true]);
 return {bridge:'ready' as const,transport:'idle' as const,tabs:[tab]};
}};

test('simulation is explicitly labelled, checks REAPER and shares only safe metadata',async()=>{
 const mixer=new XR18({mode:'simulation',model:'XR18',host:'127.0.0.1',port:10024,enableWrites:false});
 const read=await concertCheck(mixer,desk,()=>qr,true);
 assert.deepEqual(read.console,{mode:'simulation',model:'XR18',connected:true,main:'on',rehearsal:false});
 assert.deepEqual(read.reaper,{status:'ready',transport:'idle',tabs:[{id:'a',title:'Song',number:1,saved:true,current:true,fileKey:'file-key'}]});
 assert.deepEqual(read.returns,{status:'active',prepared:1,connected:2,localAddress:true});
 assert.doesNotMatch(JSON.stringify(read),/private|192\.168/);
 mixer.setMainOn(false);
 mixer.setRehearsal(true);
 const stopped=await concertCheck(mixer,desk,()=>({...qr,running:false}),false);
 assert.deepEqual(stopped.console,{mode:'simulation',model:'XR18',connected:true,main:'off',rehearsal:true});
 assert.deepEqual(stopped.returns,{status:'stopped',prepared:1,connected:0,localAddress:false});
 assert.deepEqual(stopped.reaper,{status:'unavailable',tabs:[]});
});

test('fresh readback verifies Main, disconnected or changed destinations do not trust a cached state',async()=>{
 const x32=new XR18({mode:'real',model:'X32',host:'127.0.0.1',port:10023,enableWrites:false});
 let live=true,generation=0;let nestedRead=false;let value=0;
 const mixer={status:()=>({...x32.status(),connected:live}),supports:(s:string)=>x32.supports(s),isRehearsal:()=>false,connectionId:()=>generation,
  readParameter:async(address:string)=>{assert.equal(address,'/lr/mix/on');if(nestedRead)generation++;return value;}};
 const unavailable=()=>{throw Error('Do not inspect QR sharing for unsupported console');};
 const offline={state:async()=>({bridge:'offline' as const,tabs:[],transport:'idle' as const})};
 const snap=await concertCheck(mixer,offline,unavailable,true);
 assert.equal(snap.console.main,'off');
 assert.equal(snap.reaper.status,'offline');
 assert.equal(snap.returns.status,'unavailable');
 nestedRead=true;value=1;
 assert.equal((await concertCheck(mixer,offline,unavailable,true)).console.main,'unknown');
 live=false;nestedRead=false;
 assert.equal((await concertCheck(mixer,offline,unavailable,true)).console.main,'unknown');
});
