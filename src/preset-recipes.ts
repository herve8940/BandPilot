import {PRESET_SECTIONS,type ChannelPreset} from '../shared/channel-preset.js';
import {MIXER_MODELS,type MixerModelId} from '../shared/mixer-models.js';
import {isCoachSound} from '../shared/coach-sound.js';
import {PICKUP_NOTES,type ChannelKit,type RecipeRow,type StripSource} from '../shared/preset-recipe.js';
import {ROOM_FREQUENCIES} from '../shared/room-eq.js';
import {factoryStripPreset} from './factory-strips.js';
import {validateProcessing} from './processing.js';
import {processingCommands} from './processing-osc.js';
import {channelPresetValues,validateChannelPreset,validateSections} from './channel-presets.js';
import {channelLink,previewChannelOperation} from './channel-operations.js';
import type {Value} from './parameters.js';
import type {ConsoleControl} from './console-control.js';
import type {XR18} from './xr18.js';

function materialize(source:StripSource,model:MixerModelId):ChannelPreset {
 if(source?.kind==='preset')return validateChannelPreset(source.preset);
 if(source?.kind!=='factory'||!isCoachSound(source.sound))throw Error('Sélection de tranche invalide.');
 const p=factoryStripPreset(source.instrument,source.sound,source.variant);
 if(source.fine!==undefined)Object.assign(p,validateProcessing(source.fine));
 const notes=PICKUP_NOTES[p.id]!;
 if(source.room!==undefined){
  const r=source.room;
  if(!r||!ROOM_FREQUENCIES.includes(r.frequency)||r.frequency<40||r.frequency>12500||!Number.isInteger(r.band)||r.band<1||r.band>4||!Number.isFinite(r.gain)||r.gain>-.5||r.gain< -3)throw Error('Correction de salle invalide.');
  p.eq[r.band-1]={frequencyHz:r.frequency,gainDb:r.gain,q:3,type:'peak'};
 }
 const {values}=processingCommands(1,{hpfHz:p.hpfHz,eq:p.eq,compressor:p.compressor,gate:p.gate});
 const relative=Object.fromEntries(Object.entries(values).map(([address,v])=>[address.slice('/ch/01/'.length),v]));
 return validateChannelPreset({format:'bandpilot-channel-preset',version:1,model,sourceChannel:1,sections:[...PRESET_SECTIONS],values:relative,
  notes:{microphone:notes[0],placement:notes[1],reason:p.description}});
}

export function prepareKit(input:unknown, model:MixerModelId):ChannelKit {
 const kit=input as ChannelKit,profile=MIXER_MODELS[model];
 if(!profile||profile.family!=='xair'||kit?.version!==1||kit.model!==model||!Array.isArray(kit.rows)||!kit.rows.length||kit.rows.length>profile.channels)throw Error('Kit incompatible avec ce modèle.');
 const used=new Set<number>();
 const rows=kit.rows.map((row):RecipeRow=>{
  if(!row||typeof row.name!=='string'||!row.name.trim()||row.name.length>120)throw Error('Nom de tranche invalide.');
  const preset=materialize(row.source,model),sections=validateSections(row.sections);
  if(preset.model!==model||sections.some(s=>!preset.sections.includes(s)))throw Error('Traitement ou modèle incompatible.');
  const ch=row.channel,stereo=preset.version===2;
  if(!Number.isInteger(ch)||ch<1||ch>profile.channels||(stereo&&(ch%2!==1||ch+1>profile.channels)))throw Error('Canal absent sur ce modèle.');
  for(const n of stereo?[ch,ch+1]:[ch]){
   if(used.has(n))throw Error('Deux tranches ciblent la même entrée.');
   used.add(n);
  }
  return {name:row.name.trim(),channel:ch,sections,source:{kind:'preset',preset}};
 });
 return {version:1,model,rows};
}

export function previewKit(xr:XR18,control:ConsoleControl,input:unknown){
 const kit=prepareKit(input,xr.model().id);
 const values:Record<string,Value>={},guards:Record<string,Value>={};
 for(const row of kit.rows){
  if(row.source.kind!=='preset')throw Error('Sélection de tranche invalide.');
  const preset=row.source.preset;
  Object.assign(values,channelPresetValues(xr,preset,row.channel,row.sections));
  guards[channelLink(row.channel)]=preset.version===2&&preset.linked?1:0;
 }
 return previewChannelOperation(xr,control,values,guards);
}
