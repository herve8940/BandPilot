/** Portable channel processing only; routing, preamp gain and monitor mixes are separate. */
export const PRESET_SECTIONS = ['eq', 'compressor', 'gate', 'hpf'] as const;
export type PresetSection = typeof PRESET_SECTIONS[number];
export const CLASSIFICATION_FIELDS=['instrument','element','style'] as const;
export type PresetClassification=Record<typeof CLASSIFICATION_FIELDS[number],string>;
export function presetClassification(input:unknown):PresetClassification {
  const c=input as PresetClassification;
  if(!c||typeof c!=='object'||Array.isArray(c)||Object.keys(c).length!==3||
    CLASSIFICATION_FIELDS.some(k=>typeof c[k]!=='string'||!c[k].trim()||c[k].length>80))throw Error('Renseigne l’instrument, l’élément et le style (80 caractères maximum chacun).');
  return {instrument:c.instrument.trim(),element:c.element.trim(),style:c.style.trim()};
}
type PresetBase = {
  format: 'bandpilot-channel-preset';
  model: string;
  sourceChannel: number;
  classification?:PresetClassification;
  notes?: {microphone:string;placement:string;reason:string};
  sections: PresetSection[];
  values: Record<string, string | number>;
};
export type ChannelPreset = PresetBase & ({version:1}|{version:2;stereo:true;linked:boolean;rightValues:Record<string,string|number>});
export function presetSection(path: string): PresetSection | null {
  if (/^preamp\/(hpon|hpf)$/.test(path)) return 'hpf';
  if (/^eq\/(on|[1-4]\/(type|f|g|q))$/.test(path)) return 'eq';
  if (/^dyn\/(on|mode|det|env|thr|ratio|knee|mgain|attack|hold|release|mix|auto|keysrc|filter\/(on|type|f))$/.test(path)) return 'compressor';
  if (/^gate\/(on|mode|thr|range|attack|hold|release|keysrc|filter\/(on|type|f))$/.test(path)) return 'gate';
  return null;
}
