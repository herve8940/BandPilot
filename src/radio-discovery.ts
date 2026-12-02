import dgram from 'node:dgram';
import {isIPv4} from 'node:net';
import {Browser} from 'bonjour-service';
import multicastDNS from 'multicast-dns';
import type {FoundRadio} from '../shared/wireless.js';

export function identifyReceiver(host:string,port:number):Promise<boolean>{
 return new Promise(resolve=>{
  const socket=dgram.createSocket('udp4');
  let done=false;
  const finish=(match:boolean)=>{if(done)return;done=true;clearTimeout(timer);socket.close();resolve(match);};
  const timer=setTimeout(()=>finish(false),750);
  socket.on('error',()=>finish(false));
  socket.on('message',buf=>{
   if(buf.length>4096)return;
   try{const product=JSON.parse(buf.toString()).device?.identity?.product;
    finish(typeof product==='string'&&/^EW[- ]?DX EM ?2(?:$|[ -])/i.test(product));
   }catch{/* Wait for the identity response. */}
  });
  socket.connect(port,host,()=>{if(!done)socket.send('{"device":{"identity":{"product":null}}}');});
 });
}

/** Browse the receiver's advertised SSC service, then verify its actual product. */
let discovery:Promise<FoundRadio[]>|undefined;
export function discoverRadios():Promise<FoundRadio[]>{
 if(discovery)return discovery;
 discovery=(async()=>{
  const found:FoundRadio[]=[],queries=new Map<string,Promise<void>>();
  const mdns=multicastDNS();
  const unavailable=new Promise<void>(resolve=>mdns.on('error',()=>resolve()));
  const browser=new Browser(mdns,{type:'ssc',protocol:'udp'},service=>{
   const host=service.addresses?.find(isIPv4),id=service.fqdn;
   if(!host||!id||queries.has(id)||queries.size>=32||!Number.isInteger(service.port)||service.port<1||service.port>65535)return;
   queries.set(id,identifyReceiver(host,service.port).then(matches=>{
    if(matches)found.push({kind:'ewdx',host,port:service.port,service:id,name:service.name});
   }));
  });
  try{await Promise.race([unavailable,new Promise(r=>setTimeout(r,1600))]);browser.stop();await Promise.all(queries.values());return found;}
  finally{mdns.destroy();}
 })().finally(()=>{discovery=undefined;});
 return discovery;
}
