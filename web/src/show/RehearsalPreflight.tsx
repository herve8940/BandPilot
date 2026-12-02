import {useEffect,useRef,useState} from 'react';
import {ListChecks} from 'lucide-react';
import type {RehearsalPreflight,RehearsalPreflightTab} from '../../../shared/rehearsal-desk';
import {tx} from '../i18n';
import {call} from './api';
import {deskApi} from './rehearsal-api';

const lyricsLabels:Record<RehearsalPreflightTab['lyrics'],string>={
 ready:'Paroles disponibles',missing:'Paroles manquantes',source:'Calage des paroles à valider sur GSM',
 unsaved:'Enregistre le projet pour vérifier les paroles',unavailable:'Impossible de vérifier les paroles',
};

export function RehearsalPreflightPanel(){
 const [result,setResult]=useState<RehearsalPreflight|null>(null);
 const [message,setMessage]=useState(''),[error,setError]=useState(''),[working,setWorking]=useState(false);
 const pending=useRef<AbortController|null>(null);
 useEffect(()=>()=>{pending.current?.abort();},[]);
 async function run(install=false){
  if(pending.current)return;
  const abort=new AbortController();pending.current=abort;
  setWorking(true);setError('');setMessage('');
  if(!install)setResult(null);
  try{
   if(install){
    await call('/api/show/install',{confirm:true});
    if(!abort.signal.aborted)setMessage('Pont installé. Redémarre REAPER pour activer les onglets.');
   }else{
    const next=await deskApi<RehearsalPreflight>('preflight',undefined,undefined,abort.signal);
    if(!abort.signal.aborted)setResult(next);
   }
  }catch{
   if(!abort.signal.aborted)setError(install?'Impossible d’installer le pont REAPER.':'Impossible de vérifier les onglets REAPER.');
  }finally{pending.current=null;if(!abort.signal.aborted)setWorking(false);}
 }
 return <section className="xs2-card bp-preflight" aria-label={tx('Vérification avant répétition')}>
  <div className="bp-preflight-heading">
   <h3>{tx('Vérification avant répétition')}</h3>
   <button type="button" className="xs2-btn" disabled={working} onClick={()=>void run()}><ListChecks size={17} aria-hidden="true"/>{tx('Vérifier la répète')}</button>
  </div>
  {working&&<p role="status">{tx('Vérification en cours…')}</p>}
  {message&&<p role="status">{tx(message)}</p>}
  {error&&<p className="xs2-msg error" role="alert">{tx(error)}</p>}
  {result?.bridge==='offline'&&<p role="status">{tx('Le pont BandPilot ne répond pas dans REAPER.')}</p>}
  {result?.bridge==='update'&&<div>
   <p role="status">{tx('Mets à jour le pont BandPilot et redémarre REAPER pour vérifier les onglets.')}</p>
   <button type="button" className="xs2-btn" disabled={working} onClick={()=>void run(true)}>{tx('Mettre à jour le pont Reaper')}</button>
  </div>}
  {result?.bridge==='ready'&&(result.tabs.length?<div>
   <p className="muted">{tx('Les pistes et les paroles sont vérifiées. Le routage vers les retours ne l’est pas.')}</p>
   <ul className="bp-preflight-list">{result.tabs.map(tab=><li key={tab.id}>
    <strong>{tab.number} · {tab.title||tx('Sans titre')}</strong>
    <ul className="bp-preflight-checks">
     <li data-ready={tab.click}>{tx(tab.click?'Clic disponible':'Clic manquant ou inutilisable')}</li>
     <li data-ready={tab.announcements}>{tx(tab.announcements?'Annonces disponibles':'Annonces manquantes ou inutilisables')}</li>
     <li data-ready={tab.lyrics==='ready'}>{tx(lyricsLabels[tab.lyrics])}</li>
    </ul>
   </li>)}</ul>
  </div>:<p role="status">{tx('Ouvre un projet par morceau dans REAPER.')}</p>)}
 </section>;
}
