import type {XR18} from './xr18.js';
import type {ConsoleControl} from './console-control.js';
import type {LibraryStore} from './library-store.js';
import {channelLink,channelPrefix,channelReader} from './channel-operations.js';
import {busLinkAddress,busPairStart} from '../shared/monitor-pairs.js';
import {GEQ_KEYS,roomCorrections,roomAnalysis,type RoomEstimate} from '../shared/room-eq.js';
import {descriptor,fromWire,toWire,type Value} from './parameters.js';

const sourceError='Le gain compensé exige une entrée dédiée et un trajet sans liaison stéréo, Automix ni effet inséré.';
const chainError='Ce canal utilise une clé externe ou sert de clé à un autre traitement. Vérifie le trajet avant de changer le gain.';
const formatBus=(n:number)=>String(n).padStart(2,'0');
function available(xr:XR18,model:unknown){
 if(xr.model().family!=='xair'||model!==xr.model().id)throw Error('Connexion modifiée');
 const status=xr.status();
 if(status.mode==='real'&&(!status.connected||!status.writesEnabled))throw Error('Connecte la console et active son contrôle avant de préparer un rappel.');
}
const isGain=(address:string)=>/^\/headamp\/\d{2}\/gain$/.test(address)||/^\/ch\/\d{2}\/preamp\/rtntrim$/.test(address);

function orderedGain(values:Record<string,Value>,before:Record<string,Value>){
 const entries=Object.entries(values),gain=entries.find(([a])=>isGain(a));
 if(!gain){
  // Restore a boosted input bell only once its original frequency, type and Q are back.
  const eqGain=entries.find(([a])=>/^\/ch\/\d{2}\/eq\/[1-4]\/g$/.test(a));
  if(eqGain&&Number(eqGain[1])>Number(before[eqGain[0]])&&entries.every(([a])=>a.startsWith(eqGain[0].slice(0,-1))))
   return Object.fromEntries([...entries.filter(([a])=>a!==eqGain[0]),eqGain]);
  return values;
 }
 const others=entries.filter(([address])=>address!==gain[0]);
 return Object.fromEntries(Number(gain[1])<Number(before[gain[0]])?[gain,...others]:[...others,gain]);
}
import {defaultGainScope,type GainScope} from '../shared/gain-scope.js';
export class UnchangedGain extends Error {
 constructor(){super('Le gain est déjà à cette valeur.');}
}
export async function previewGainCompensation(xr:XR18,control:ConsoleControl,input:unknown,absolute?:{address:string;db:number;scope?:GainScope}){
 const {model,channel,delta:requestedDelta,includeShared=false}=input as {model:string;channel:number;delta:number;includeShared?:boolean};
 const scope=absolute?.scope??defaultGainScope();
 let delta=requestedDelta;
 if(typeof includeShared!=='boolean')throw Error('Option de sources partagées invalide.');
 available(xr,model);
 if(!Number.isInteger(channel)||channel<1||channel>xr.model().channels||!absolute&&(!Number.isFinite(delta)||delta===0||Math.abs(delta)>6||!Number.isInteger(delta*2)))throw Error('Choisis une variation de gain de −6 à +6 dB par demi-décibel.');
 const reader=channelReader(xr,control),guards:Record<string,Value>={},before:Record<string,Value>={},values:Record<string,Value>={};
 const guard=async(a:string)=>guards[a]??(guards[a]=await reader.read(a));
 const shift=async(address:string,db:number,silence=false)=>{
  const current=before[address]??await reader.read(address);
  if(silence&&current===0){guards[address]=current;return;}
  const desired=Number(fromWire(address,current))+db;
  const {min,max}=descriptor(address);
  if(desired<min!-1e-8||desired>max!+1e-8||silence&&desired<=-90)throw Error('Un réglage atteindrait sa limite. Réduis la variation de gain.');
  before[address]=current;
  values[address]=toWire(address,Math.max(min!,Math.min(max!,desired)));
 };
 const prefix=channelPrefix(channel);
 const affected=new Set([channel]);
 const usb=xr.supports(prefix+'preamp/rtnsw')&&await guard(prefix+'preamp/rtnsw')===1;
 const source=Number(await guard(prefix+'config/insrc'));
 const gain=usb?prefix+'preamp/rtntrim':`/headamp/${formatBus(source+1)}/gain`;
 if(absolute){
  if(absolute.address!==gain)throw Error('Connexion modifiée');
  const step=usb ? 0.25 : 0.5;
  const current=before[gain]=await reader.read(gain);
  const target=Math.round(absolute.db/step)*step;
  toWire(gain,target);
  delta=target-Number(fromWire(gain,current));
  if(Math.abs(delta)<0.001)throw new UnchangedGain();
 }
 if(!usb&&(source<0||source>=xr.model().micPreamps||!xr.supports(gain)))throw Error(sourceError);
 if(usb&&xr.supports(prefix+'config/rtnsrc'))await guard(prefix+'config/rtnsrc');
 // A shared analogue preamp changes every channel routed to that socket.
 // Opt in explicitly, gather all consumers, then compensate each exactly once.
 for(let i=1;i<=xr.model().channels;i++){
  const input=channelPrefix(i);
  const otherSource=await guard(input+'config/insrc');
  const otherUSB=xr.supports(input+'preamp/rtnsw')&&await guard(input+'preamp/rtnsw')===1;
  if(i!==channel&&!usb&&otherSource===source&&!otherUSB){
   if(!includeShared)throw Error(sourceError);
   affected.add(i);
  }
 }
 const compensated=new Set([...affected].filter(ch=>!scope.excluded.includes(ch)));
 for(const ch of compensated){
  const p=channelPrefix(ch);
  if(await guard(channelLink(ch))===1||await guard(p+'automix/group')!==0||await guard(p+'insert/on')===1&&await guard(p+'insert/sel')!==0)throw Error(sourceError);
 }
 for(let i=1;i<=xr.model().channels;i++){
  const input=channelPrefix(i);
  for(const processor of ['gate','dyn']){
   if(!scope.targets.includes(processor==='gate'?'gate':'compressor')||!compensated.size)continue;
   const on=await guard(input+processor+'/on'),key=input+processor+'/keysrc';
   if(!on)continue;
   const keyIndex=Number(await guard(key)),keyName=descriptor(key).options?.[keyIndex];
   if(compensated.has(i)&&keyIndex!==0||!affected.has(i)&&[...compensated].some(ch=>keyName===`Ch${formatBus(ch)}`))throw Error(chainError);
   if(compensated.has(i))await shift(input+processor+'/thr',delta);
  }
 }
 // Bus compressors can also take an input channel as their detector.
 for(const output of ['/lr',...Array.from({length:xr.model().buses},(_,i)=>'/bus/'+(i+1))]){
  const on=output+'/dyn/on',key=output+'/dyn/keysrc';
  if(scope.targets.includes('compressor')&&compensated.size&&xr.supports(on)&&xr.supports(key)&&await guard(on)&&[...compensated].map(ch=>`Ch${formatBus(ch)}`).includes(descriptor(key).options?.[Number(await guard(key))]??''))throw Error(chainError);
 }
 for(const ch of compensated){
 const prefix=channelPrefix(ch);
 if(scope.targets.includes('main'))await shift(prefix+'mix/fader',-delta,true);
 if(!scope.targets.includes('sends'))continue;
 const taps=new Map<number,Value>();
 for(let bus=1;bus<=10;bus++){
  const send=prefix+`mix/${formatBus(bus)}/`;
  if(!xr.supports(send+'tap')||!xr.supports(send+'level'))continue;
  if(bus<=xr.model().buses)await guard(busLinkAddress(bus));
  const tap=await guard(send+'tap');
  taps.set(bus,tap);
  if(tap===5&&await guard(send+'grpon')===1)throw Error(sourceError);
  if(Number(tap)<4)await shift(send+'level',-delta,true);
 }
 for(let bus=1;bus<=xr.model().buses;bus+=2)if(guards[busLinkAddress(bus)]===1){
  const first=prefix+`mix/${formatBus(busPairStart(bus))}/level`;
  const second=prefix+`mix/${formatBus(busPairStart(bus)+1)}/level`;
  if(taps.get(bus)!==taps.get(bus+1)||values[first]!==values[second])throw Error(sourceError);
 }
 }
 await shift(gain,delta);
 reader.check();
 return {...await control.preview(orderedGain(values,before),true,guards,'mix-preparation-backup',before),affectedChannels:[...affected].sort((a,b)=>a-b)};
}

/** Read the topology the operator is about to correct, including both sides of a linked monitor. */
export async function roomEqTarget(xr:XR18,control:ConsoleControl,target:string){
 available(xr,xr.model().id);
 const bus=/^\/bus\/([1-6])$/.exec(target),number=Number(bus?.[1]);
 if(target!=='/lr'&&(!bus||number>xr.model().monitorOutputs))throw Error('Sortie de mesure invalide.');
 const reader=channelReader(xr,control),guards:Record<string,Value>={};
 let targets=[target];
 if(bus){
  const link=busLinkAddress(number),linked=guards[link]=await reader.read(link);
  if(linked!==0&&linked!==1)throw Error('Sortie de mesure invalide.');
  if(linked===1){const first=busPairStart(number);targets=[`/bus/${first}`,`/bus/${first+1}`];}
 }
 for(const output of targets){
  const mode=output+'/eq/mode',enabled=output+'/eq/on';
  guards[mode]=await reader.read(mode);guards[enabled]=await reader.read(enabled);
  if(![1,2].includes(Number(guards[mode]))||guards[enabled]!==1)throw Error('Active un GEQ ou True EQ sur cette sortie avant de préparer une correction.');
 }
 if(targets.length===2&&guards[targets[0]+'/eq/mode']!==guards[targets[1]+'/eq/mode'])throw Error('Les deux côtés du retour stéréo ont des égaliseurs différents.');
 return {targets,guards};
}
export async function previewRoomEq(xr:XR18,control:ConsoleControl,input:unknown,expectedGuards?:Record<string,Value>){
 const {model,target,curve,peak,maxCut,targetCurve}=input as {model:string;target:string;curve:unknown;peak:unknown;maxCut:number;targetCurve?:unknown};
 available(xr,model);
 const cuts=roomCorrections(curve,peak,maxCut,targetCurve);
 const reader=channelReader(xr,control),before:Record<string,Value>={},values:Record<string,Value>={};
 const {targets,guards}=await roomEqTarget(xr,control,target);
 if(expectedGuards&&Object.entries(expectedGuards).some(([a,v])=>guards[a]!==v))throw Error('Les liaisons ou les sources ont changé. Prépare un nouvel aperçu.');
 for(const output of targets){
  for(const {index,db} of cuts){
   const address=output+'/geq/'+GEQ_KEYS[index];
   const previous=before[address]=await reader.read(address);
   const desired=Math.max(-15,Math.ceil((Number(fromWire(address,previous))+db-1e-8)*2)/2);
   if(Number(fromWire(address,previous))>desired+1e-6)values[address]=toWire(address,desired);
  }
 }
 if(targets.length===2){
  const [left,right]=targets;
  for(const key of GEQ_KEYS)if(before[left+'/geq/'+key]!==before[right+'/geq/'+key])throw Error('Les deux côtés du retour stéréo ont des égaliseurs différents.');
 }
 reader.check();
 let roomEstimate:RoomEstimate|undefined;
 if(peak===undefined){
  const analysis=roomAnalysis(curve,targetCurve);
  roomEstimate=analysis.centres.map(({hz,index,db,target:desired})=>{
   const a=targets[0]+'/geq/'+GEQ_KEYS[index],delta=values[a]===undefined?0:Number(fromWire(a,values[a]!))-Number(fromWire(a,before[a]!));
   return {hz,measured:db-analysis.baseline,target:desired,estimated:db-analysis.baseline+delta};
  });
 }
 if(!Object.keys(values).length)return {token:null,changes:[],roomEstimate};
 return {...await control.preview(values,true,guards,'mix-preparation-backup',before),roomEstimate};
}
export async function previewMixPreparationBackup(xr:XR18,control:ConsoleControl,library:LibraryStore,id:string){
 const entry=library.get(id);
 const backup=entry.data as {version:number;model:string;values:Record<string,Value>;guards:Record<string,Value>;after?:Record<string,Value>;device?:string};
 if(entry.kind!=='mix-preparation-backup'||backup.version!==1||!backup.values||!backup.guards)throw Error('Sauvegarde incompatible avec cette console.');
 available(xr,backup.model);
 const reader=channelReader(xr,control),before:Record<string,Value>={};
 for(const address of Object.keys(backup.values))before[address]=await reader.read(address);
 if(backup.after){
  const {mode,host,port}=xr.status();
  if(backup.device!==JSON.stringify([mode,host,port]))throw Error('Sauvegarde incompatible avec cette console.');
  for(const [address,current] of Object.entries(before)){
   const matches=(v:Value|undefined)=>typeof current==='number'&&typeof v==='number'&&Math.abs(current-v)<.003;
   if(!matches(backup.after[address])&&!matches(backup.values[address]))throw Error('Une bande corrigée a été modifiée depuis la passe. Vérifie le GEQ du retour.');
  }
 }
 return control.preview(orderedGain(backup.values,before),true,backup.guards,'mix-preparation-backup',before);
}
