import {createContext,useContext,useEffect,useState,type ReactNode} from 'react';
import type {RadioBinding,RadioSnapshot,ReceiverKind} from '../../../shared/wireless';
import {radioSlots,lowRadioBattery,type FoundRadio} from '../../../shared/wireless';
import {tx} from '../i18n';
import {presetApi} from '../preset-controls';

const RadioContext=createContext<{snapshot:RadioSnapshot|null;refresh:()=>void}>({snapshot:null,refresh:()=>{}});
export function RadioProvider({children}:{children:ReactNode}){
 const [snapshot,setSnapshot]=useState<RadioSnapshot|null>(null),[revision,setRevision]=useState(0);
 useEffect(()=>{
  let active=true,timer:ReturnType<typeof setTimeout>;
  const poll=async()=>{
   let delay=10000;
   try{const data=await presetApi<RadioSnapshot>('/api/rf');if(active)setSnapshot(data);if(data.strips.length)delay=2000;}
   catch{if(active)setSnapshot(null);}
   if(active)timer=setTimeout(poll,delay);
  };
  const reset=()=>{setSnapshot(null);setRevision(v=>v+1);};
  window.addEventListener('bandpilot-console-reset',reset);void poll();
  return()=>{active=false;clearTimeout(timer);window.removeEventListener('bandpilot-console-reset',reset);};
 },[revision]);
 return <RadioContext.Provider value={{snapshot,refresh:()=>setRevision(v=>v+1)}}>{children}</RadioContext.Provider>;
}
export function RadioBatteryAlert(){
 const {snapshot}=useContext(RadioContext);
 const low=snapshot?.strips?.filter(lowRadioBattery)??[];
 return low.length?<span role="alert" className="rf-low-battery">{tx('Pile faible')} · {low.map(r=>tx('Canal')+' '+r.channel).join(', ')}</span>:null;
}
export function RadioLevel({channel}:{channel:number}){
 const {snapshot}=useContext(RadioContext),r=snapshot?.strips.find(b=>b.channel===channel);
 if(!r)return null;
 if(r.battery===null&&r.rssi===null&&r.rfScale===undefined)return <small>{tx('Récepteur sans données')}</small>;
 const battery=r.battery===null?'—':r.batteryMax===5?r.battery+'/5':r.battery+'%';
 return <small aria-label={tx('Micro sans fil')}>{tx('Pile')} {battery} · HF {r.rfScale!==undefined?r.rfScale+'/115':r.rssi===null?'—':r.rssi+' dBm'}</small>;
}
export function RadioSettings({channel}:{channel:number}){
 const {snapshot,refresh}=useContext(RadioContext),binding=snapshot?.strips.find(b=>b.channel===channel);
 const [found,setFound]=useState<FoundRadio[]>([]),[service,setService]=useState<Pick<FoundRadio,'service'|'port'>>();
 const [kind,setKind]=useState<ReceiverKind>('ulxd'),[host,setHost]=useState(''),[slot,setSlot]=useState(1),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 useEffect(()=>{setService(binding?.service?{service:binding.service,port:binding.port??45}:undefined);setFound([]);setHost(binding?.host??'');setKind(binding?.kind??'ulxd');setSlot(binding?.slot??1);setError('');},[channel,snapshot?.scope,binding?.host,binding?.slot,binding?.kind]);
 async function save(binding:RadioBinding|null){
  if(!snapshot)return;
  setBusy(true);setError('');
  try{await presetApi('/api/rf',{scope:snapshot.scope,channel,binding});refresh();}
  catch(e){setError((e as Error).message);}finally{setBusy(false);}
 }
 return <details className="mix-preparation"><summary>{tx('Micro sans fil')} · {channel}</summary>
  <RadioLevel channel={channel}/>
  <fieldset disabled={!snapshot||busy}><button type="button" onClick={async()=>{setBusy(true);setError('');try{const results=await presetApi<FoundRadio[]>('/api/rf/discover',{});setFound(results);if(!results.length)setError('Aucun récepteur SSCv1 détecté.');}catch(e){setError((e as Error).message);}finally{setBusy(false);}}}>{tx('Détecter les récepteurs EW-DX')}</button>
  {found.map(f=><button type="button" key={f.service} onClick={()=>{setKind(f.kind);setHost(f.host);setSlot(1);setService({service:f.service,port:f.port});}}>{f.name} · {f.host}</button>)}
  <label>{tx('Récepteur HF')} <select value={kind} onChange={e=>{setKind(e.target.value as ReceiverKind);setService(undefined);setSlot(1);}}><option value="ulxd">Shure ULX-D</option><option value="qlxd">Shure QLX-D</option><option value="slxd">Shure SLX-D</option><option value="ewdx">Sennheiser EW-DX EM 2 (SSCv1)</option></select></label>
  <label>{tx('Adresse IPv4')} <input value={host} onChange={e=>{setService(undefined);setHost(e.target.value);}} /></label>
  <label>{tx('Canal du récepteur')} <select value={slot} onChange={e=>setSlot(Number(e.target.value))}>{Array.from({length:radioSlots(kind)},(_,i)=><option key={i}>{i+1}</option>)}</select></label>
  <button type="button" disabled={!host.trim()} onClick={()=>void save({kind,host:host.trim(),slot,channel,...service})}>{tx('Affecter à la tranche')}</button>
  {binding&&<button type="button" onClick={()=>void save(null)}>{tx('Retirer')}</button>}</fieldset>
  {error&&<p role="alert">{tx(error)}</p>}</details>;
}
