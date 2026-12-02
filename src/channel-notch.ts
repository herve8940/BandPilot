import {CHANNEL_NOTCH} from '../shared/channel-peaks.js';
import {channelLink,channelPrefix,channelReader} from './channel-operations.js';
import type {ConsoleControl} from './console-control.js';
import {fromWire,toWire,type Value} from './parameters.js';
import type {EqRta} from './eq-rta.js';
import type {XR18} from './xr18.js';

export async function previewChannelNotch(xr:XR18,control:ConsoleControl,channel:number,hz:number,selectedBand?:unknown){
 if(xr.model().family!=='xair'||!Number.isInteger(channel)||channel<1||channel>xr.model().channels||
    !Number.isFinite(hz)||hz<40||hz>12500)throw Error('Source d’analyse invalide');
 if(selectedBand!==undefined&&(typeof selectedBand!=='number'||!Number.isInteger(selectedBand)||selectedBand<1||selectedBand>4))throw Error('Choisis une bande EQ de 1 à 4.');
 const status=xr.status();
 if(status.mode==='real'&&(!status.connected||!status.writesEnabled))throw Error('Connecte la console et active son contrôle avant de préparer un rappel.');
 const reader=channelReader(xr,control),prefix=channelPrefix(channel);
 const guards:Record<string,Value>={};
 const guard=async(address:string)=>guards[address]=await reader.read(address);
 if(await guard(prefix+'eq/on')!==1)throw Error('L’EQ de cette tranche est désactivé.');
 if(await guard(channelLink(channel))===1&&await guard('/config/linkcfg/eq')!==0)
  throw Error('Cette paire stéréo partage son EQ. La correction individuelle est indisponible.');
 for(const leaf of ['config/insrc','config/rtnsrc','preamp/rtnsw'])if(xr.supports(prefix+leaf))await guard(prefix+leaf);

 const eligible=[];
 for(let band=1;band<=4;band++){
  const base=prefix+'eq/'+band+'/',type=await reader.read(base+'type'),gain=await reader.read(base+'g');
  if(![1,2,3,4].includes(Number(type)))continue;
  const freq=await reader.read(base+'f'),distance=Math.abs(Math.log2(Number(fromWire(base+'f',freq))/hz));
  const gainDb=Number(fromWire(base+'g',gain));
  if((type===2||type===3)&&gainDb<=-.5&&distance<=1/6)
   throw Error('Cette fréquence est déjà atténuée sur la tranche. Vérifie à l’écoute.');
  const flat=Math.abs(gainDb)<.01;
  if(selectedBand===undefined?flat:band===selectedBand&&(flat||gainDb>0&&(type===2||type===3)))
   eligible.push({base,band,type,gain,freq,distance,flat});
 }
 // Prefer an unused bell, then the nearest flat filter. A low/high cut is
 // active even with its gain at zero and must never be replaced.
 const best=eligible.sort((a,b)=>Number(b.type===2)-Number(a.type===2)||a.distance-b.distance)[0];
 if(!best)throw Error(selectedBand===undefined?'Les quatre bandes sont utilisées. Choisis une bande en cloche avec un gain positif pour la remplacer.':'Choisis une bande à gain nul ou une bande en cloche avec un gain positif.');
 const {base,band}=best;
 const before:Record<string,Value>={[base+'type']:best.type,[base+'f']:best.freq,[base+'q']:await reader.read(base+'q'),[base+'g']:best.gain};
 const desired:Record<string,Value>={[base+'type']:toWire(base+'type','PEQ'),[base+'f']:toWire(base+'f',hz),
  [base+'q']:toWire(base+'q',CHANNEL_NOTCH.q),[base+'g']:toWire(base+'g',CHANNEL_NOTCH.gainDb)};
 const changes:Record<string,Value>={};
 for(const [address,value] of Object.entries(desired)){
  if(value===before[address])guards[address]=value;
  else changes[address]=value;
 }
 // Lower a previously boosted bell before moving its centre onto a ringing frequency.
 const ordered=best.flat?changes:{[base+'g']:changes[base+'g']!,...changes};
 const plan=await control.preview(ordered,true,guards,'mix-preparation-backup',before);
 reader.check();
 return {...plan,band,hz,replacesBoost:!best.flat};
}

export async function previewMeasuredChannelNotch(xr:XR18,control:ConsoleControl,rta:EqRta,token:unknown,channel:unknown,anchor:unknown,selectedBand?:unknown){
 const observation=await rta.channelPeak(token,channel,anchor);
 const plan=await previewChannelNotch(xr,control,observation.channel,observation.hz,selectedBand);
 observation.check();
 control.onApplied(plan.token,{check:observation.check,verify:async()=>{await rta.read(token);observation.check();}});
 return plan;
}
