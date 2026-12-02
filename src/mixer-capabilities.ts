import {x32ConfirmedRoute} from '../shared/x32-routing.js';
import {AIR_PARAMETER_ADDRESSES,PARAMETERS} from './parameters.js';
import type {MixerProfile} from '../shared/mixer-models.js';
/** Read-only topology used to guard portable scene recalls. */
export function x32Topology(address:string){
 return /^\/config\/chlink\/(\d+)-(\d+)$|^\/config\/linkcfg\/(preamp|eq|dyn|fdrmute)$|^\/ch\/\d{2}\/(?:config\/source|(?:dyn|gate)\/keysrc)$/.test(address);
}
/** Explicit surface for each protocol. No X-Air routing/FX vector is sent to an X32. */
export function supportsMixerAddress(p:MixerProfile,a:string):boolean {
 const ch=/^\/ch\/(\d\d)\/(.+)$/.exec(a),bus=/^\/bus\/(\d+)\/(.+)$/.exec(a),head=/^\/headamp\/(\d+)\//.exec(a),dca=/^\/dca\/(\d+)\/(.+)$/.exec(a);
 if(ch&&(Number(ch[1])<1||Number(ch[1])>p.channels))return false;
 if(bus&&(Number(bus[1])<1||Number(bus[1])>p.buses))return false;
 if(dca&&(Number(dca[1])<1||Number(dca[1])>p.dca))return false;
 const solo=/^\/-stat\/solosw\/(\d\d)$/.exec(a);
 if(solo)return Number(solo[1])>=1&&Number(solo[1])<=p.channels;
 if(p.family==='xair'){
  if(head&&Number(head[1])>p.micPreamps)return false;
  const aux=/^\/routing\/aux\/(\d+)\//.exec(a);
  if(aux&&Number(aux[1])>p.monitorOutputs)return false;
  if(p.usbRecorder==='stereo'){
   if(/^\/routing\/(usb|p16)\//.test(a))return false;
   if(a.endsWith('/preamp/rtnsw')||a.endsWith('/config/rtnsrc'))return false;
   if(ch&&ch[2]==='preamp/rtntrim')return false;
  }
  return AIR_PARAMETER_ADDRESSES.has(a)||/^\/-stat\/rta\/(source|pos)$/.test(a)||/^\/fx\/[1-4]\/par$/.test(a)||a.startsWith('/-prefs/');
 }
 if(x32ConfirmedRoute(a))return Object.hasOwn(PARAMETERS,a);
 if(x32Topology(a))return Object.hasOwn(PARAMETERS,a);
 if(head||a.startsWith('/routing/')||a.startsWith('/config/')||a.startsWith('/fx/')||a.startsWith('/rtn/')||a.startsWith('/fxsend/')||a.startsWith('/-stat/'))return false;
 const config=/^config\/(name|color)$/;
 const mix=/^mix\/(fader|on|pan|lr)$/;
 const eq=/^eq\/(on|[1-6]\/(type|f|g|q))$/;
 const gate=/^gate\/(on|mode|thr|range|attack|hold|release)$/;
 const comp=/^dyn\/(on|mode|det|env|thr|ratio|knee|mgain|attack|hold|release|mix|auto)$/;
 if(ch)return config.test(ch[2]!)||mix.test(ch[2]!)||/^mix\/(0[1-9]|1[0-6])\/(level|on|pan)$/.test(ch[2]!)||eq.test(ch[2]!)||gate.test(ch[2]!)||comp.test(ch[2]!)||/^preamp\/(hpon|hpf)$/.test(ch[2]!);
 if(bus)return config.test(bus[2]!)||mix.test(bus[2]!)||eq.test(bus[2]!)||comp.test(bus[2]!);
 if(dca)return /^(fader|on|config\/(name|color))$/.test(dca[2]!);
 if(a.startsWith('/lr/'))return (/^mix\/(fader|on|pan)$/.test(a.slice(4)))||eq.test(a.slice(4))||comp.test(a.slice(4));
 return /^\/(mtx\/0[1-6]|main\/m)\/mix\/(fader|on)$/.test(a);
}
export function toMixerAddress(p:MixerProfile,a:string){
 if(p.family!=='x32')return a;
 if(a==='/config/linkcfg/preamp')return '/config/linkcfg/hadly';
 return a.replace(/^\/lr\//,'/main/st/').replace(/^\/bus\/(\d+)\//,(_,n)=>`/bus/${String(n).padStart(2,'0')}/`).replace(/^(\/(?:ch|bus)\/\d\d\/mix)\/lr$/,'$1/st');
}
export function fromMixerAddress(p:MixerProfile,a:string){
 if(p.family!=='x32')return a;
 if(a==='/config/linkcfg/hadly')return '/config/linkcfg/preamp';
 return a.replace(/^\/main\/st\//,'/lr/').replace(/^(\/(?:ch|bus)\/\d\d\/mix)\/st$/,'$1/lr').replace(/^\/bus\/0?(\d+)\//,(_,n)=>`/bus/${Number(n)}/`);
}
