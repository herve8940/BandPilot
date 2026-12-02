import {MIXER_MODELS, type MixerModelId} from '../shared/mixer-models.js';
import {PRESET_SECTIONS, presetSection} from '../shared/channel-preset.js';
import {validateChannelPreset} from './channel-presets.js';
import {compileNativeScene, encodeNativeField} from './native-scene.js';
import {SCENE_SCHEMA} from './scene-schema.js';
import {fromWire, type Value} from './parameters.js';

const prefix = '/ch/01/';
const error = 'Fichier .chn de tranche X-Air invalide.';
const nodes = ['preamp','gate','gate/filter','eq','eq/1','eq/2','eq/3','eq/4','dyn','dyn/filter'];
const nonProcessing = /^\/(?:config(?:\/(?:name|color|insrc|rtnsrc))?|insert|mix(?:\/(?:0[1-9]|10))?|grp|automix|headamp)(?:\s|$)/;

export function importNativeChannel(text:unknown, model:MixerModelId, omitted:string[] = []) {
  if (MIXER_MODELS[model]?.family !== 'xair') throw Error('Choisis un modèle X-Air ou M-Air pour ce fichier .chn.');
  if (typeof text !== 'string' || text.length > 900000 || /[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(text)) throw Error(error);
  const values:Record<string,Value> = {};
  function add(path:string, value:Value) {
    if (!presetSection(path)) return;
    if (Object.hasOwn(values,path)) throw Error(error);
    values[path] = value;
  }
  for (const raw of text.replace(/^\uFEFF/,'').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#') || nonProcessing.test(line)) continue;
    const match = /^\/([\w/]+)\s+(.+)$/.exec(line);
    if (!match) throw Error(error);
    const [,path,tokens] = match;
    if (nodes.includes(path!)) {
      const {commands} = compileNativeScene(prefix + line.slice(1));
      for (const command of commands) add(command.address.slice(prefix.length), command.value);
    } else {
      if (!presetSection(path!)) throw Error(error);
      const last = path!.lastIndexOf('/');
      const field = SCENE_SCHEMA[prefix + path!.slice(0,last)]?.find(f => f.leaf === path!.slice(last+1));
      if (!field) throw Error(error);
      add(path!,encodeNativeField(field,tokens!).value);
    }
  }
  for (const node of ['gate','dyn']) {
    if (values[node+'/keysrc'] !== undefined && values[node+'/keysrc'] !== 0) {
      omitted.push(node==='gate'?'gate':'compressor');
      for (const path of Object.keys(values)) if (path.startsWith(node+'/')) delete values[path];
    }
  }
  const sections = PRESET_SECTIONS.filter(section => Object.keys(values).some(path => presetSection(path) === section));
  if (!sections.length) throw Error('Aucun traitement de tranche dans ce fichier .chn.');
  return validateChannelPreset({format:'bandpilot-channel-preset',version:1,model,sourceChannel:1,sections,values});
}

export function exportNativeChannel(input:unknown, side:'left'|'right'='left') {
  const preset = validateChannelPreset(input);
  if (MIXER_MODELS[preset.model as MixerModelId]?.family !== 'xair' || (side==='right' && preset.version!==2)) throw Error(error);
  const values = side==='right' && preset.version===2 ? preset.rightValues : preset.values;
  const lines:string[] = [];
  for (const node of nodes) {
    const fields = SCENE_SCHEMA[prefix+node]!;
    const entries = fields.flatMap(field => {
      const path = node+'/'+field.leaf;
      if (!Object.hasOwn(values,path)) return [];
      const value = Number(values[path]);
      let token:string;
      if (field.kind==='OnOffC') token = value ? 'ON' : 'OFF';
      else if (field.options) token = field.options[value]!;
      else token = String(Number(Number(fromWire(prefix+path,value)).toFixed(7)));
      return [{path,token}];
    });
    // Keep trim, polarity and USB source out of an HPF-only export.
    if (entries.length===fields.length) lines.push('/'+node+' '+entries.map(e=>e.token).join(' '));
    else for (const entry of entries) lines.push('/'+entry.path+' '+entry.token);
  }
  return lines.join('\n')+'\n';
}
