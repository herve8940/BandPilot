import {randomUUID} from 'node:crypto';
import {channelPrefix,channelReader} from './channel-operations.js';
import {previewGainCompensation} from './mix-preparation.js';
import {fromWire,validateWire} from './parameters.js';
import type {ConsoleControl} from './console-control.js';
import type {XR18} from './xr18.js';

import {validateGainScope,type GainScope} from '../shared/gain-scope.js';

export class LiveGain {
 private sessions=new Map<string,{token:string;identity:string;epoch:number;scope:GainScope}>();
 constructor(private xr:XR18, private control:ConsoleControl){
  xr.on('transport-closed',()=>this.sessions.clear());
  xr.on('connection',()=>{if(!xr.status().connected)this.sessions.clear();});
 }
 arm(user:string,model:unknown,options?:unknown){
  const status=this.xr.status();
  if(model!==status.model||this.xr.model().family!=='xair'||!status.connected||status.mode==='real'&&!status.writesEnabled)throw Error('Connexion modifiée');
  const token=randomUUID();
  this.sessions.set(user,{token,identity:this.control.identity(),epoch:this.xr.operationId(),scope:validateGainScope(options,this.xr.model().channels)});
  return {token};
 }
 stop(user:string,token:unknown){if(this.sessions.get(user)?.token===token)this.sessions.delete(user);}
 check(user:string,token:unknown){
  const session=this.sessions.get(user);
  if(!session||session.token!==token||session.identity!==this.control.identity()||session.epoch!==this.xr.operationId()||!this.xr.status().connected)throw Error('Réactive la compensation globale.');
  return session;
 }
 async prepare(user:string,token:unknown,address:unknown,target:unknown,wire:boolean){
  const {scope}=this.check(user,token);
  if(typeof address!=='string'||!this.xr.supports(address)||typeof target!=='number')throw Error('Gain non disponible');
  const analog=/^\/headamp\/(\d{2})\/gain$/.exec(address),usb=/^\/ch\/(\d{2})\/preamp\/rtntrim$/.exec(address);
  const reader=channelReader(this.xr,this.control);
  let channel=Number(usb?.[1]);
  if(analog){
   for(let ch=1;ch<=this.xr.model().channels;ch++){
    const p=channelPrefix(ch);
    if(await reader.read(p+'config/insrc')===Number(analog[1])-1&&(!this.xr.supports(p+'preamp/rtnsw')||await reader.read(p+'preamp/rtnsw')===0)){channel=ch;break;}
   }
  }
  if(!channel)throw Error('Gain non disponible');
  const db=wire?Number(fromWire(address,validateWire(address,target))):target;
  const result=await previewGainCompensation(this.xr,this.control,{model:this.xr.model().id,channel,includeShared:true}, {address,db,scope});
  this.check(user,token);
  this.control.onApplied(result.token,{check:()=>this.check(user,token)});
  return result;
 }
}
