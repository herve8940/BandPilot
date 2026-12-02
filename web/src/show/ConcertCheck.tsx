import {useEffect,useRef,useState} from 'react';
import {ListChecks} from 'lucide-react';
import {CONCERT_CHECK_ROUTE,type ConcertCheck} from '../../../shared/concert-check';
import {tx} from '../i18n';
import {call} from './api';
import type {ConcertSong} from './Concert';

const reaperMessage:Record<ConcertCheck['reaper']['status'],string>={
 unavailable:'REAPER disponible sur ordinateur uniquement.',
 offline:'Le pont BandPilot ne répond pas dans REAPER.',
 update:'Mettre à jour le pont Reaper',
 unknown:'État de REAPER non vérifié',
 ready:'Pont REAPER actif',
};
const returnsMessage:Record<ConcertCheck['returns']['status'],string>={
 unavailable:'Partage QR non disponible sur cette console',
 stopped:'Partage QR arrêté',
 active:'Partage QR actif',
};
function linked(song:ConcertSong,tabs:ConcertCheck['reaper']['tabs']){
 if(tabs.some(tab=>tab.id===song.projectId&&(!song.fileKey||tab.fileKey===song.fileKey)))return 'open';
 const files=song.fileKey?tabs.filter(tab=>tab.fileKey===song.fileKey).length:0;
 return files===1?'open':files>1?'ambiguous':'closed';
}

export function ConcertCheckPanel({entries,hidden=false,desktop=true}:{entries:readonly {song:ConcertSong}[];hidden?:boolean;desktop?:boolean}){
 const [result,setResult]=useState<ConcertCheck|null>(null);
 const [busy,setBusy]=useState(false),[error,setError]=useState(false);
 const pending=useRef<AbortController|null>(null);
 useEffect(()=>()=>{pending.current?.abort();},[]);
 async function verify(){
  if(pending.current)return;
  const controller=new AbortController();pending.current=controller;setBusy(true);setError(false);setResult(null);
  try{
   const next=await call<ConcertCheck>(CONCERT_CHECK_ROUTE,undefined,controller.signal);
   if(!controller.signal.aborted)setResult(next);
  }catch{if(!controller.signal.aborted)setError(true);}
  finally{pending.current=null;if(!controller.signal.aborted)setBusy(false);}
 }
 if(hidden)return null;
 const tab=result?.reaper.tabs.find(t=>t.current);
 const ready=desktop&&result?.reaper.status==='ready';
 const issues=result&&ready?entries.flatMap(({song},index)=>{
  if(!song.projectId&&!song.fileKey)return [];
  const status=linked(song,result.reaper.tabs);
  return status==='open'?[]:[{title:song.title,index,status}];
 }):[];
 const manual=entries.filter(({song})=>!song.projectId&&!song.fileKey).length;
 return <section className="xs2-card concert-check" aria-label={tx('Vérification avant concert')}>
  <div className="concert-check-head">
   <h2>{tx('Vérification avant concert')}</h2>
   <button type="button" className="xs2-btn" disabled={busy} onClick={()=>void verify()}><ListChecks size={17} aria-hidden="true"/>{tx('Vérifier le concert')}</button>
  </div>
  {busy&&<p role="status">{tx('Vérification en cours…')}</p>}
  {error&&<p role="alert">{tx('Impossible de vérifier le concert.')}</p>}
  {result&&<div aria-live="polite">
   <dl className="concert-check-results">
    <div><dt>{tx('Console')}</dt><dd><strong>{result.console.model}</strong> · {tx(result.console.mode==='simulation'?'Simulation : aucune console physique vérifiée':result.console.connected?'Console connectée':'Console déconnectée')}</dd>
     <dd>{tx(result.console.main==='unknown'?'Main stéréo : état non vérifié':result.console.main==='on'?'Main stéréo ouvert':'Main stéréo coupé')}{result.console.main!=='unknown'&&result.console.mode==='simulation'?' · '+tx('Simulation'):''}</dd>
     {result.console.rehearsal&&<dd>{tx('Mode Répétition actif')}</dd>}
    </div>
    <div><dt>{tx('REAPER')}</dt><dd>{tx(reaperMessage[desktop?result.reaper.status:'unavailable'])}</dd>
     {ready&&<><dd>{tx('Onglets ouverts')} : {result.reaper.tabs.length}</dd><dd>{tab?<>{tx('Projet actif')} : <strong>{tab.number} · {tab.title||tx('Sans titre')}</strong>{!tab.saved?' · '+tx('Projet non enregistré'):''}</>:tx('Aucun onglet actif')}</dd></>}
     {ready&&result.reaper.transport&&result.reaper.transport!=='idle'&&<dd>{tx('Un transport est déjà actif dans REAPER.')}</dd>}
    </div>
    <div><dt>{tx('Setlist active')}</dt><dd>{entries.length?tx('Morceaux dans la setlist')+' : '+entries.length:tx('La setlist active est vide.')}</dd>
     {issues.length>0&&<dd>{tx('Onglets à vérifier dans REAPER')} : <ul>{issues.map(({title,index,status})=><li key={index}>{title} · {tx(status==='closed'?'Onglet fermé':'Plusieurs onglets correspondent au projet')}</li>)}</ul></dd>}
     {desktop&&manual>0&&<dd>{tx('Morceaux sans projet REAPER lié')} : {manual}</dd>}
    </div>
    <div><dt>{tx('Retours et QR')}</dt><dd>{tx(returnsMessage[result.returns.status])}</dd>
     {result.returns.status!=='unavailable'&&<dd>{tx('Retours préparés')} : {result.returns.prepared}</dd>}
     {result.returns.status==='active'&&<><dd>{tx('Connexions GSM')} : {result.returns.connected}</dd>{!result.returns.localAddress&&<dd>{tx('Aucune adresse réseau locale détectée pour les QR.')}</dd>}</>}
    </div>
   </dl>
   <p className="muted">{tx('Ce contrôle ne change rien. Vérifie le son et le routage des retours sur place.')}</p>
  </div>}
 </section>;
}
