import {discoverRadios} from './radio-discovery.js';
import {radioSlots,type FoundRadio} from '../shared/wireless.js';
import net from 'node:net';
import dgram from 'node:dgram';
import type {LibraryStore} from './library-store.js';
import type {XR18} from './xr18.js';
import type {RadioBinding,RadioReading,RadioSnapshot} from '../shared/wireless.js';

const empty=(b:RadioBinding):RadioReading=>({battery:null,batteryMax:b.kind==='ewdx'?100:5,rssi:null});
export function radioBinding(input:RadioBinding,channels:number){
 const {kind,host,slot,channel}=input;
 if(!['ulxd','ewdx','qlxd','slxd'].includes(kind)||net.isIP(host)!==4||Number(host.split('.')[0])>=224||host.startsWith('0.')||
    !Number.isInteger(slot)||slot<1||slot>radioSlots(kind)||!Number.isInteger(channel)||channel<1||channel>channels)throw Error('Affectation du micro HF invalide.');
 if(input.service!==undefined&&(kind!=='ewdx'||typeof input.service!=='string'||input.service.length>255||!input.service.toLowerCase().endsWith('._ssc._udp.local')))throw Error('Affectation du micro HF invalide.');
 if(input.port!==undefined&&(kind!=='ewdx'||!Number.isInteger(input.port)||input.port<1||input.port>65535))throw Error('Affectation du micro HF invalide.');
 return {kind,host,slot,channel,...(input.service?{service:input.service,port:input.port}: {})};
}

/** Each poll owns its socket so late or unsolicited replies cannot populate a later sample. */
export function pollRadio(binding:RadioBinding,port=binding.port??(binding.kind==='ewdx'?45:2202)):Promise<RadioReading>{
 const result=empty(binding),{host,slot}=binding;
 return new Promise(resolve=>{
  let close=()=>{},done=false;
  const finish=()=>{if(done)return;done=true;clearTimeout(timer);close();resolve(result);};
  const timer=setTimeout(finish,1200);
  if(binding.kind!=='ewdx'){
   const socket=net.createConnection({host,port});
   close=()=>socket.destroy();
   socket.on('error',finish).on('close',finish);
   const slx=binding.kind==='slxd',qlx=binding.kind==='qlxd';
   const battery=slx?'TX_BATT_BARS':'BATT_BARS';
   socket.on('connect',()=>socket.write('< GET '+slot+' '+battery+' >'+(slx?'< GET '+slot+' RSSI 0 >':qlx?'< SET 1 METER_RATE 00250 >':'< GET '+slot+' RX_RF_LVL >')));
   if(qlx)close=()=>{if(socket.writable)socket.end('< SET 1 METER_RATE 00000 >',()=>socket.destroy());else socket.destroy();};
   let buffer='',received=new Set<string>();
   socket.setEncoding('ascii').on('data',(part:string)=>{
    buffer+=part;
    if(buffer.length>8192){finish();return;}
    let end:number;
    while((end=buffer.indexOf('>'))>=0){
     const frame=buffer.slice(0,end+1);buffer=buffer.slice(end+1);
     if(qlx){
      const sample=/<\s*SAMPLE\s+1\s+ALL\s+(AX|XB|XX)\s+(\d{3})\s+\d{3}\s*>/.exec(frame);
      if(sample){received.add('rf');const v=Number(sample[2]);if(sample[1]!=='XX'&&v<=115)result.rfScale=v;continue;}
     }
     if(slx){
      const antenna=/<\s*REP\s+(\d+)\s+RSSI\s+([12])\s+(\d{3})\s*>/.exec(frame);
      if(antenna&&Number(antenna[1])===slot){received.add('rf'+antenna[2]);const v=Number(antenna[3]);if(v<=120)result.rssi=Math.max(result.rssi??-120,v-120);continue;}
     }
     const m=/<\s*REP\s+(\d+)\s+(BATT_BARS|TX_BATT_BARS|RX_RF_LVL)\s+(\d{1,3})\s*>$/.exec(frame);
     if(!m||Number(m[1])!==slot||!(m[2]===battery||binding.kind==='ulxd'&&m[2]==='RX_RF_LVL'))continue;
     const v=Number(m[3]);received.add(m[2]!);
     if(m[2]===battery)result.battery=v<=5?v:null;
     else result.rssi=v<=255?v-128:null;
    }
    if(received.size>=(slx?3:2))finish();
   });
  }else{
   const socket=dgram.createSocket('udp4');
   close=()=>socket.close();
   const rx='rx'+slot,tx='tx'+slot;
   socket.on('error',finish);
   socket.on('message',bytes=>{
    if(bytes.length>8192)return;
    try{
     const data=JSON.parse(bytes.toString('utf8'));
     const rf=data?.m?.[rx]?.rssi,battery=data?.mates?.[tx]?.battery?.gauge;
     if(typeof rf==='number'&&rf>=-107&&rf<=0)result.rssi=rf;
     if(Number.isInteger(battery)&&battery>=0&&battery<=100)result.battery=battery;
     if(result.rssi!==null&&result.battery!==null)finish();
    }catch{/* Ignore unrelated or malformed datagrams until timeout. */}
   });
   socket.connect(port,host,()=>{if(!done)socket.send(JSON.stringify({m:{[rx]:{rssi:null}},mates:{[tx]:{battery:{gauge:null}}}}),err=>{if(err)finish();});});
  }
 });
}

export class WirelessMonitor {
 private cache?:{key:string;expires:number;value:Promise<RadioSnapshot>};
 constructor(private xr:XR18,private library:LibraryStore,private poll=pollRadio){}
 private discovered:FoundRadio[]=[];
 private lastDiscovery=0;
 async discover(){this.discovered=await discoverRadios();this.lastDiscovery=Date.now();return this.discovered;}
 private scope(){const {model,mode,host,port}=this.xr.status();return JSON.stringify([model,mode,host,port]);}
 private settings(scope:string){
  const entry=this.library.list('rf-settings').find(row=>row.name===scope);
  return {entry,bindings:(entry?.data??[]) as RadioBinding[]};
 }
 configure(input:Record<string,unknown>){
  const scope=this.scope();
  if(input.scope!==scope)throw Error('Connexion modifiée');
  if(typeof input.channel!=='number'||!Number.isInteger(input.channel)||input.channel<1||input.channel>this.xr.model().channels)throw Error('Affectation du micro HF invalide.');
  const {entry,bindings}=this.settings(scope);
  const next=bindings.filter(b=>b.channel!==input.channel);
  if(input.binding!==null){
   if(!input.binding||typeof input.binding!=='object')throw Error('Affectation du micro HF invalide.');
   next.push(radioBinding({...input.binding as RadioBinding,channel:input.channel},this.xr.model().channels));
  }
  if(entry)this.library.update(entry.id,next);
  else if(next.length)this.library.save('rf-settings',scope,next);
  this.cache=undefined;
 }
 async snapshot():Promise<RadioSnapshot>{
  const scope=this.scope(),{bindings}=this.settings(scope);
  if(this.cache?.key===scope&&Date.now()<this.cache.expires)return this.cache.value;
  if(bindings.some(b=>b.service)&&Date.now()-this.lastDiscovery>30000)await this.discover();
  const samples=new Map<string,Promise<RadioReading>>();
  const value=Promise.all(bindings.map(async b=>{
   const found=b.service?this.discovered.find(r=>r.service===b.service):undefined;
   if(b.service&&!found)return {...b,...empty(b)};
   const current=found?{...b,host:found.host,port:found.port}:b;
   const key=JSON.stringify([current.kind,current.host,current.port,current.slot]);
   if(!samples.has(key))samples.set(key,this.poll(current));
   return {...current,...await samples.get(key)!};
  })).then(strips=>({scope,strips}));
  this.cache={key:scope,expires:Date.now()+2000,value};
  return value;
 }
}
