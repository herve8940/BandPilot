/** Device identity and physical capabilities; never infer a model from an IP address. */
export type MixerModelId='XR12'|'MR12'|'XR16'|'XR18'|'MR18'|'X18'|'X32'|'X32RACK'|'X32C'|'X32P'|'X32CORE'|'M32'|'M32R'|'M32C';
export type MixerProfile={id:MixerModelId;brand:'Behringer'|'Midas';family:'xair'|'x32';label:string;port:number;channels:number;micPreamps:number;monitorOutputs:number;buses:number;dca:number;fxSlots:number;usbChannels:number;usbRecorder:'stereo'|'multitrack-card'|'interface';validation:'hardware-xr18'|'protocol-tests'};
type AirHardware = Pick<MixerProfile,'channels'|'micPreamps'|'monitorOutputs'|'usbChannels'>;
const air18:AirHardware={channels:16,micPreamps:16,monitorOutputs:6,usbChannels:18};
const air12:AirHardware={channels:12,micPreamps:4,monitorOutputs:2,usbChannels:0};
const air16:AirHardware={channels:16,micPreamps:8,monitorOutputs:4,usbChannels:0};
const air=(id:MixerModelId,hardware=air18):MixerProfile=>({
 id,brand:id.startsWith('MR')?'Midas':'Behringer',family:'xair',label:id,port:10024,
 ...hardware,buses:6,dca:4,fxSlots:4,usbRecorder:hardware.usbChannels?'interface':'stereo',
 validation:id==='XR18'?'hardware-xr18':'protocol-tests',
});
const x32=(id:MixerModelId,physical=32):MixerProfile=>({id,brand:id.startsWith('M32')?'Midas':'Behringer',family:'x32',label:({X32RACK:'X32 Rack',X32C:'X32 Compact',X32P:'X32 Producer',X32CORE:'X32 Core'} as Record<string,string>)[id]??id,port:10023,channels:32,micPreamps:physical,monitorOutputs:16,buses:16,dca:8,fxSlots:8,usbChannels:32,usbRecorder:'multitrack-card',validation:'protocol-tests'});
export const MIXER_MODELS:Record<MixerModelId,MixerProfile>={XR12:air('XR12',air12),MR12:air('MR12',air12),XR16:air('XR16',air16),XR18:air('XR18'),MR18:air('MR18'),X18:air('X18'),X32:x32('X32'),X32RACK:x32('X32RACK',16),X32C:x32('X32C',16),X32P:x32('X32P',16),X32CORE:x32('X32CORE',0),M32:x32('M32'),M32R:x32('M32R',16),M32C:x32('M32C',0)};
export function identifyMixer(raw:string):MixerProfile|null {
 const id=raw.trim().toUpperCase().replace(/[ _-]/g,'').replace(/V2$/,'');
 const alias:Record<string,MixerModelId>={M32LIVE:'M32',M32RLIVE:'M32R',X32COMPACT:'X32C',X32PRODUCER:'X32P'};
 return MIXER_MODELS[(alias[id]??id) as MixerModelId]??null;
}
export const DEFAULT_MIXER=MIXER_MODELS.XR18;
export const APP_NAME='BandPilot';
