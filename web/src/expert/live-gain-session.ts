import {useSyncExternalStore} from 'react';
import {presetApi} from '../preset-controls';

import {defaultGainScope,type GainScope} from '../../../shared/gain-scope';
let token='',generation=0;
let sessionScope=defaultGainScope();
export const liveGainScope=()=>sessionScope;
const listeners=new Set<()=>void>();
const notify=()=>listeners.forEach(listener=>listener());
const subscribe=(listener:()=>void)=>{listeners.add(listener);return ()=>{listeners.delete(listener);};};
export const useLiveGain=()=>useSyncExternalStore(subscribe,()=>Boolean(token));
const isInputGain=(address:string)=>/^\/headamp\/\d{2}\/gain$|\/preamp\/rtntrim$/.test(address);
export function gainPreviewContext(values:Record<string,unknown>){
 return token&&Object.keys(values).some(isInputGain)?{gainSession:token}:{};
}
const pending=new Map<string,{value:number|string;onError:(message:string)=>void}>();
let running=false;
export function stopLiveGain(){
 generation++;
 const previous=token;
 token='';pending.clear();notify();
 if(previous)void presetApi('/api/live-gain/stop',{token:previous}).catch(()=>{});
}
export async function armLiveGain(model:string,scope:GainScope=defaultGainScope()){
 const current=++generation;
 const session=await presetApi<{token:string}>('/api/live-gain/arm',{model,scope});
 if(current!==generation){void presetApi('/api/live-gain/stop',session).catch(()=>{});return;}
 sessionScope=scope;token=session.token;notify();
}
if(typeof window!=='undefined'){
 window.addEventListener('bandpilot-console-reset',stopLiveGain);
 window.addEventListener('pagehide',stopLiveGain);
}
export function sendCompensatedGain(address:string,value:number|string,onError:(message:string)=>void){
 if(!token||!isInputGain(address))return false;
 pending.set(address,{value,onError});
 if(!running)void drain();
 return true;
}
async function drain(){
 running=true;
 try{
  while(token&&pending.size){
   const [address,command]=pending.entries().next().value!;
   const session=token;
   pending.delete(address);
   try{await presetApi('/api/live-gain/set',{token:session,address,value:command.value});}
   catch(error){if(session===token){pending.clear();command.onError((error as Error).message);if((error as Error).message==='Réactive la compensation globale.')stopLiveGain();}}
  }
 }finally{running=false;}
}
