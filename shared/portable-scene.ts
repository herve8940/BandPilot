import {MIXER_MODELS,type MixerModelId} from './mixer-models.js';

import {canEditFx,type FxVector} from './fx-parameters.js';
export const PORTABLE_PROCESSORS={compressor:['on','mode','det','env','thr','ratio','knee','mgain','attack','hold','release','mix','auto'],gate:['on','mode','thr','range','attack','hold','release']} as const;
export const PORTABLE_FORMAT='bandpilot-portable-scene';
export const PORTABLE_SECTIONS=['labels','levels','eq','compressor','gate'] as const;
export type PortableSection=typeof PORTABLE_SECTIONS[number];
export const PORTABLE_LABELS:Record<PortableSection,string>={labels:'Noms et couleurs',levels:'Faders, mutes et panoramas',eq:'EQ et coupe-bas',compressor:'Compresseur',gate:'Gate / expandeur'};
export const PORTABLE_INVALID='Scène portable invalide ou format non reconnu.';
export const PORTABLE_MODEL='Scènes portables entre X-Air, M-Air, X32 et M32.';
export const PORTABLE_LINKED='Le rappel portable exige une paire stéréo complète vers une paire déjà liée, ou des pistes mono indépendantes.';
export const PORTABLE_CHANGED='Les liaisons ou les sources ont changé. Prépare à nouveau le rappel ou la restauration.';
export const PORTABLE_SCOPE='Choisis des familles de réglages et des destinations distinctes.';
export type PortableEqBand={type:typeof FILTER_TYPES[number];hz:number;db:number;q:number};
export type PortableTrack={
 channel:number;linked:boolean;name?:string;color?:number;levelDb?:number;muted?:boolean;pan?:number;
 compressor?:Record<string,number>;gate?:Record<string,number>;
 highPass?:{enabled:boolean;hz:number};eq?:{enabled:boolean;bands:PortableEqBand[]};
};
export type PortableScene={format:typeof PORTABLE_FORMAT;version:1|2;source:MixerModelId;tracks:PortableTrack[];fx?:FxVector[]};
const FILTER_TYPES=['low-cut','low-shelf','bell','vintage-bell','high-shelf','high-cut'] as const;
export const PORTABLE_FILTERS=FILTER_TYPES;
type Plain=Record<string,unknown>;
const object=(v:unknown,fields:readonly string[]):v is Plain=>!!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).every(k=>fields.includes(k));
const between=(v:unknown,min:number,max:number):v is number=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max;
const optional=(v:unknown,check:(x:unknown)=>boolean)=>v===undefined||check(v);

function validProcessor(group:'compressor'|'gate',value:unknown){
 if(value===undefined)return true;
 if(!object(value,PORTABLE_PROCESSORS[group]))return false;
 const fields=Object.entries(value);
 return fields.length>0&&fields.every(([key,v])=>{
  const max=key==='ratio'?11:key==='mode'&&group==='gate'?4:1;
  return between(v,0,max)&&(!['ratio','mode','on','det','env','auto'].includes(key)||Number.isInteger(v));
 });
}

export function portableModel(input:unknown){
 const model=typeof input==='string'&&Object.hasOwn(MIXER_MODELS,input)?MIXER_MODELS[input as MixerModelId]:undefined;
 if(!model)throw Error(PORTABLE_MODEL);
 return model;
}

export function validatePortableScene(input:unknown):PortableScene{
 if(!object(input,['format','version','source','tracks','fx'])||input.format!==PORTABLE_FORMAT||!(input.version===1||input.version===2)||!Array.isArray(input.tracks))throw Error(PORTABLE_INVALID);
 const source=portableModel(input.source);
 if(!input.tracks.length||input.tracks.length>source.channels)throw Error(PORTABLE_INVALID);
 if(input.fx!==undefined&&(!Array.isArray(input.fx)||input.fx.length>4||new Set(input.fx.map(f=>f?.slot)).size!==input.fx.length||input.fx.some(f=>!f||!Number.isInteger(f.slot)||f.slot<1||f.slot>4||!Array.isArray(f.parameters)||!canEditFx(f))))throw Error(PORTABLE_INVALID);
 const tracks:PortableTrack[]=input.tracks.map((row:unknown)=>{
  if(!object(row,['channel','linked','name','color','levelDb','muted','pan','highPass','eq','compressor','gate'])||
    !between(row.channel,1,source.channels)||!Number.isInteger(row.channel)||typeof row.linked!=='boolean'||
    !optional(row.name,n=>typeof n==='string'&&new TextEncoder().encode(n).length<=12&&!/[\x00-\x1f\x7f]/.test(n))||
    !optional(row.color,n=>between(n,0,15)&&Number.isInteger(n))||
    !optional(row.levelDb,n=>between(n,-90,10))||!optional(row.pan,n=>between(n,-100,100))||
    !optional(row.muted,n=>typeof n==='boolean')||
    !optional(row.highPass,n=>object(n,['enabled','hz'])&&typeof n.enabled==='boolean'&&between(n.hz,20,400))||
    !optional(row.eq,n=>object(n,['enabled','bands'])&&typeof n.enabled==='boolean'&&Array.isArray(n.bands)&&n.bands.length===4&&n.bands.every(b=>
     object(b,['type','hz','db','q'])&&FILTER_TYPES.includes(b.type as PortableEqBand['type'])&&between(b.hz,20,20000)&&between(b.db,-15,15)&&between(b.q,.3,10)))||
    (!validProcessor('compressor',row.compressor)||!validProcessor('gate',row.gate))||
    !['name','color','levelDb','muted','pan','highPass','eq','compressor','gate'].some(key=>row[key]!==undefined))throw Error(PORTABLE_INVALID);
   return structuredClone(row) as PortableTrack;
 });
 if(new Set(tracks.map(track=>track.channel)).size!==tracks.length)throw Error(PORTABLE_INVALID);
 return {format:PORTABLE_FORMAT,version:input.version,...(input.fx?{fx:structuredClone(input.fx) as FxVector[]}:{}),source:source.id,tracks:tracks.sort((a,b)=>a.channel-b.channel)};
}
