import {useEffect,useRef,useState} from 'react';
import {busPairStart} from '../../../shared/monitor-pairs';
import type {MonitorPassState} from '../../../shared/monitor-ring-out';
import {tx} from '../i18n';
import {presetApi} from '../preset-controls';
import {CommandUndo} from './CommandActivation';
import type {Values} from '../xair/controls';

const api='/api/eq-rta/monitor-pass/';
type Run={token:string;id:string;timer?:ReturnType<typeof setTimeout>};
const busLabel=(bus:number,linked:boolean)=>linked?'Bus '+busPairStart(bus)+'–'+(busPairStart(bus)+1):'Bus '+bus;
export function MicMonitorPass({channel,name,outputs,values,token,fresh,canWrite}:{channel:number;name:string;outputs:number;values:Values;token:string|null;fresh:boolean;canWrite:boolean}){
 const [bus,setBus]=useState(0),[target,setTarget]=useState<{bus:number;linked:boolean}|null>(null);
 const [running,setRunning]=useState(false),[stopping,setStopping]=useState(false),[error,setError]=useState(''),[restored,setRestored]=useState(false);
 const [result,setResult]=useState<MonitorPassState>({active:false,cuts:[]}),[label,setLabel]=useState('');
 const [roomName,setRoomName]=useState(''),[position,setPosition]=useState('');
 const [reportState,setReportState]=useState<'ready'|'saving'|'saved'|null>(null);
 const run=useRef<Run|null>(null),latest=useRef<Run|null>(null),mounted=useRef(false);
 const sendStop=(p:Run)=>presetApi<MonitorPassState>(api+'stop',{token:p.token,id:p.id},true);
 const stop=()=>{
  const p=run.current;if(!p)return;
  run.current=null;clearTimeout(p.timer);setRunning(false);setStopping(true);
  void sendStop(p).then(s=>{if(mounted.current&&latest.current===p){setResult(s);setReportState('ready');}})
   .catch(e=>{if(mounted.current&&latest.current===p)setError(old=>old||e.message);})
   .finally(()=>{if(mounted.current&&latest.current===p)setStopping(false);});
 };
 useEffect(()=>{
  mounted.current=true;
  const hide=()=>{if(document.hidden)stop();};
  document.addEventListener('visibilitychange',hide);window.addEventListener('pagehide',stop);
  return ()=>{mounted.current=false;stop();document.removeEventListener('visibilitychange',hide);window.removeEventListener('pagehide',stop);};
 },[]);
 useEffect(()=>{if(!token||!canWrite)stop();},[token,canWrite]);
 useEffect(()=>{
  let current=true;setTarget(null);setError('');
  if(bus&&token&&canWrite)void presetApi<{linked:boolean}>(api+'target',{bus}).then(r=>{if(current)setTarget({bus,linked:r.linked});})
   .catch(e=>{if(current)setError(e.message);});
  return ()=>{current=false;};
 },[bus,token,canWrite]);
 const arm=async()=>{
  if(!token||!fresh||!canWrite||!target||target.bus!==bus||run.current||stopping||document.hidden)return;
  const p:Run={token,id:crypto.randomUUID()};run.current=p;latest.current=p;setRunning(true);setError('');setRestored(false);
  setReportState(null);setLabel(busLabel(bus,target.linked));setResult({active:true,cuts:[]});
  const fail=(e:Error&{backupId?:string})=>{
   if(mounted.current&&latest.current===p){
    if(e.backupId)setResult(prev=>({...prev,backupId:e.backupId}));
    setError(e.message);
   }
   if(run.current===p)stop();
  };
  const pulse=async()=>{
   if(run.current!==p||document.hidden){if(run.current===p)stop();return;}
   try{
    const s=await presetApi<MonitorPassState>(api+'pulse',{token:p.token,id:p.id});
    if(run.current!==p)return;
    setResult(s);
    if(s.active)p.timer=setTimeout(()=>void pulse(),450);
    else{run.current=null;setRunning(false);setReportState('ready');}
   }catch(e){if(run.current===p)fail(e as Error);}
  };
  try{
   await presetApi(api+'arm',{token,id:p.id,channel,bus,linked:target.linked,confirm:true});
   if(run.current!==p){void sendStop(p).catch(()=>{});return;}
   await pulse();
  }catch(e){fail(e as Error);}
 };
 return <details className="resonance-guide" onToggle={e=>{if(!e.currentTarget.open)stop();}}>
  <summary>{tx('Corriger le GEQ d’un retour depuis ce micro')}</summary>
  <p>{tx('Pendant la balance, sans musique. Pendant 60 s, chaque pic persistant peut atténuer une bande du retour de 2 dB maximum, une fois par bande, jusqu’à six bandes.')}</p>
  <p>{tx('Micro mesuré')} · CH {channel} · {name}</p>
  <div className="measurement-actions"><label>{tx('Retour à corriger')}<select value={bus} disabled={running||stopping||!token||!canWrite}
    onChange={e=>setBus(Number(e.target.value))}><option value={0}>{tx('Choisir un retour')}</option>
    {Array.from({length:outputs},(_,i)=>i+1).map(n=><option key={n} value={n}>Bus {n}{values['/bus/'+n+'/config/name']?' · '+values['/bus/'+n+'/config/name']:''}</option>)}
   </select></label>
   {running?<button type="button" onClick={stop}>{tx('Arrêter la correction')} · {label}</button>:
    <button type="button" disabled={!fresh||!token||!canWrite||!target||target.bus!==bus||stopping||reportState==='saving'} onClick={()=>void arm()}>{tx('Armer la correction')}{target&&' · '+busLabel(target.bus,target.linked)}</button>}
  </div>
  {label&&<p role="status">{label} · {tx(restored?'Passe annulée':running?'Correction armée':stopping?'Patiente…':'Correction arrêtée.')} · {tx('Bandes corrigées')} {result.cuts.length}/6</p>}
  {result.cuts.length>0&&<ul>{result.cuts.map(c=><li key={c.bandHz}>≈ {Math.round(c.hz)} Hz → <strong>{c.bandHz} Hz</strong> · {Number(c.beforeDb.toFixed(1))} → {Number(c.afterDb.toFixed(1))} dB</li>)}</ul>}
  {result.partial&&!restored&&<p role="alert">{tx('La dernière bande a pu être corrigée partiellement. Vérifie le GEQ ou annule toute la passe.')}</p>}
  {result.backupId&&!restored&&<p>{tx('La sauvegarde est dans l’historique des scènes.')}</p>}
  {!running&&!stopping&&reportState&&<fieldset className="measurement-actions" disabled={reportState!=='ready'}>
   <label>{tx('Salle')}<input maxLength={120} value={roomName} onChange={e=>setRoomName(e.target.value)}/></label>
   <label>{tx('Position du micro')}<input maxLength={120} value={position} onChange={e=>setPosition(e.target.value)}/></label>
   <button type="button" disabled={!roomName.trim()} onClick={async()=>{
    const pass=latest.current;if(!pass)return;
    setReportState('saving');setError('');
    try{await presetApi(api+'report',{id:pass.id,token:pass.token,name:roomName.trim(),position});if(mounted.current&&latest.current===pass)setReportState('saved');}
    catch(e){if(mounted.current&&latest.current===pass){setReportState('ready');setError((e as Error).message);}}
   }}>{tx(reportState==='saved'?'Relevé enregistré':'Enregistrer le relevé de retour')}</button>
  </fieldset>}
  {error&&<p role="alert">{tx(error)}</p>}
  {!running&&!stopping&&!restored&&<CommandUndo backup={result.backupId??''} canWrite={canWrite} label="Annuler toute la passe" beforeUndo={()=>{}} onRestored={()=>setRestored(true)}/>}
 </details>;
}
