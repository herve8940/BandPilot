import {tx, getLocale} from "./i18n";
import {useMixerModel} from './MixerModel';
import {useEffect,useState} from 'react';
async function api(path:string,data?:unknown){const r=await fetch(path,{method:data?'POST':'GET',headers:{'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined});const d=await r.json();if(!r.ok)throw Error(d.error);return d;}
export function MonitorPanel(){
 const [buses,setBuses]=useState<number[]>([]),[bus,setBus]=useState(1),[levels,setLevels]=useState<number[]>([]),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),[profiles,setProfiles]=useState<{id:string;musician:string}[]>([]),[name,setName]=useState('');
 const {monitorOutputs}=useMixerModel();
 useEffect(()=>{
  let active=true;
  void api('/api/auth').then(a=>{
   if(!active)return;
   const outputs=Array.from({length:Math.min(6,monitorOutputs)},(_,i)=>i+1);
   const assigned=outputs.filter(n=>a.user?.role==='admin'||a.user?.buses?.includes(n));
   setBuses(assigned);setBus(current=>assigned.includes(current)?current:assigned[0]??1);
  });
  return ()=>{active=false;};
 },[monitorOutputs]);
 const read=async()=>{setBusy(true);try{setLevels((await api('/api/monitor/'+bus)).levels);setProfiles(await api(`/api/monitor/${bus}/profiles`));}catch(e){setMessage((e as Error).message);}finally{setBusy(false);}};
 useEffect(()=>{if(buses.includes(bus))void read();else setLevels([]);},[bus,buses.join(',')]);
 return <section className="studio-panel pad studio-control"><h2>{tx("Mon retour in-ear")}</h2><p>{tx("Seuls les bus attribués à ta session sont modifiables. Plafond 0,75 ; les musiciens ajustent par pas de 0,10 maximum.")}</p>{buses.length?<><label>{tx("Mon bus")}<select value={bus} onChange={e=>setBus(Number(e.target.value))}>{buses.map(b=><option key={b} value={b}>{tx("Bus ")}{tx(b)}</option>)}</select></label><button disabled={busy} onClick={()=>void read()}>{tx("Relire mon mix")}</button><fieldset disabled={busy}><label>{tx("Nom du profil")}<input value={name} onChange={e=>setName(e.target.value)}/></label><button onClick={async()=>{setBusy(true);try{await api(`/api/monitor/${bus}/profiles`,{name});setProfiles(await api(`/api/monitor/${bus}/profiles`));setMessage('Profil sauvegardé.');}catch(e){setMessage((e as Error).message);}finally{setBusy(false);}}}>{tx("Sauvegarder mon mix")}</button></fieldset>{profiles.map(p=><p key={p.id}>{tx(p.musician)} <button disabled={busy} onClick={async()=>{if(!confirm(tx('Rappeler ce mix progressivement sur ton retour ?')))return;setBusy(true);try{await api(`/api/monitor/${bus}/profiles/${p.id}/apply`,{confirm:true});setLevels((await api('/api/monitor/'+bus)).levels);}catch(e){setMessage((e as Error).message);}finally{setBusy(false);}}}>{tx("Rappeler progressivement")}</button></p>)}<div className="parameter-grid">{levels.map((value,i)=><div className="parameter-card" key={i}><b>{tx("Canal ")}{tx(i+1)}</b><p>{tx(Math.round(value*100))} %</p>{[-.05,.05].map(delta=><button key={delta} disabled={busy||value+delta<0||value+delta>.75} onClick={async()=>{setBusy(true);try{await api(`/api/monitor/${bus}/channels/${i+1}`,{value:Math.round((value+delta)*1000)/1000});setLevels((await api('/api/monitor/'+bus)).levels);}catch(e){setMessage((e as Error).message);}finally{setBusy(false);}}}>{tx(delta>0?'+':'−')} 5 %</button>)}</div>)}</div></>:<p>{tx("Aucun bus attribué. L’administrateur peut configurer les droits dans Configuration.")}</p>}<p role="status">{tx(message)}</p></section>;
}
