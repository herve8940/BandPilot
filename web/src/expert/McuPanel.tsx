import {createContext,useEffect,useRef,useState} from 'react';
import {McuSurface} from '../../../shared/mcu';
import {tx} from '../i18n';
import {meterStore,type Values,type SetFn} from '../xair/controls';

export const McuMode=createContext(false);
type Props={values:Values;set:SetFn;selected:number;select:(ch:number)=>void;channels:number;buses?:number;rehearsal?:boolean;onMix?:(bus:number)=>void;writable:boolean};
export function McuPanel(props:Props){
 const [access,setAccess]=useState<MIDIAccess|null>(null),[input,setInput]=useState(''),[output,setOutput]=useState(''),[active,activate]=useState(false),[error,setError]=useState(''),[,portsChanged]=useState(0);
 const [bus,setBus]=useState(0);
 const current=useRef(props);current.current=props;
 const live=useRef(false);
 const stop=()=>{live.current=false;activate(false);};
 useEffect(()=>{
  if(!access)return;
  const change=()=>{if(access.inputs.get(input)?.state!=='connected'||access.outputs.get(output)?.state!=='connected')stop();portsChanged(n=>n+1);};
  access.addEventListener('statechange',change);return()=>access.removeEventListener('statechange',change);
 },[access,input,output]);
 useEffect(()=>{
  const hidden=()=>{if(document.hidden)stop();};
  window.addEventListener('bandpilot-console-reset',stop);document.addEventListener('visibilitychange',hidden);
  return()=>{window.removeEventListener('bandpilot-console-reset',stop);document.removeEventListener('visibilitychange',hidden);};
 },[]);
 useEffect(()=>{if(!props.writable)stop();},[props.writable]);
 useEffect(()=>{
  const source=access?.inputs.get(input),target=access?.outputs.get(output);
  if(!source||!target||!active)return;
  let cancelled=false,timer:ReturnType<typeof setInterval>|undefined;
  const desk=()=>({...current.current,meters:meterStore.fresh()?meterStore.get():[]});
  const surface=new McuSurface(bytes=>target.send(bytes),(address,value)=>current.current.set(address,value),ch=>current.current.select(ch),bus=>{setBus(bus);current.current.onMix?.(bus);});
  const fail=(err:unknown)=>{if(!cancelled){setError((err as Error).message);stop();}};
  const receive=(ev:MIDIMessageEvent)=>{if(live.current&&current.current.writable&&ev.data)surface.receive(ev.data,desk());};
  async function start(){
   await Promise.all([source!.open(),target!.open()]);
   if(cancelled||!current.current.writable)return;
   setBus(0);live.current=true;surface.initialize();surface.refresh(desk());source!.addEventListener('midimessage',receive);
   timer=setInterval(()=>{try{if(live.current&&current.current.writable)surface.refresh(desk());}catch(err){fail(err);}},100);
  }
  void start().catch(fail);
  return()=>{cancelled=true;live.current=false;clearInterval(timer);source.removeEventListener('midimessage',receive);void source.close().catch(()=>{});void target.close().catch(()=>{});};
 },[access,input,output,active]);
 async function find(){
  setError('');
  try{
   if(!navigator.requestMIDIAccess)throw Error('MIDI indisponible dans ce navigateur.');
   const a=await navigator.requestMIDIAccess({sysex:true});setAccess(a);
  }catch(err){setError((err as Error).message);}
 }
 return <fieldset className="mix-preparation"><legend>X-Touch · Mackie Control</legend>
  <button type="button" disabled={active} onClick={()=>void find()}>{tx('Choisir les ports MIDI')}</button>
  <label>{tx('Entrée MIDI')} <select disabled={active} value={input} onChange={e=>setInput(e.target.value)}><option value="">—</option>{Array.from(access?.inputs.values()??[]).map(p=><option key={p.id} value={p.id}>{p.name??p.id}</option>)}</select></label>
  <label>{tx('Sortie MIDI')} <select disabled={active} value={output} onChange={e=>setOutput(e.target.value)}><option value="">—</option>{Array.from(access?.outputs.values()??[]).map(p=><option key={p.id} value={p.id}>{p.name??p.id}</option>)}</select></label>
  <button type="button" aria-pressed={active} disabled={!active&&(!input||!output||!props.writable)} onClick={()=>{if(active)stop();else{setError('');activate(true);}}}>{tx(active?'Désactiver la surface':'Activer la surface')}</button>
  {active&&<p role="status">{tx(bus?'Bus':'Façade')} {bus||''} · {tx('F1–F8 : retours disponibles. SEND : envois du canal sélectionné. PAN : panoramiques.')}</p>}
  {error&&<p role="alert">{tx(error)}</p>}</fieldset>;
}
