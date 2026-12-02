import {useState} from 'react';
import type {MonitorReport} from '../../shared/monitor-ring-out';
import type {LibraryEntry} from './preset-controls';
import {getLocale,tx} from './i18n';

export function MonitorReportNotes({entries,onRemove}:{entries:LibraryEntry[];onRemove:(entry:LibraryEntry)=>void}){
 const [id,setId]=useState('');
 const reports=entries.filter(e=>e.kind==='monitor-report').sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
 if(!reports.length)return null;
 const entry=reports.find(e=>e.id===id),report=entry?.data as MonitorReport|undefined;
 return <details><summary>{tx('Relevés de retours')} ({reports.length})</summary>
  <label>{tx('Salle')} <select value={entry?.id??''} onChange={e=>setId(e.target.value)}>
   <option value="">{tx('Choisir un relevé')}</option>{reports.map(e=>{
    const r=e.data as MonitorReport;
    return <option key={e.id} value={e.id}>{e.name} · {new Date(r.measuredAt).toLocaleString(getLocale())} · CH {r.channel} / Bus {r.buses.join('–')}</option>;
   })}
  </select></label>
  {entry&&report&&<><p>{report.model} · CH {report.channel} → Bus {report.buses.join('–')}{report.position&&' · '+report.position}</p>
   <p>{tx('Pics observés pendant la correction de ce retour. Vérifie leur présence avant de modifier la tranche.')}</p>
   {report.peaks.length?<ul>{report.peaks.map(p=><li key={p.bandHz}>≈ {Math.round(p.hz)} Hz · GEQ {p.bandHz} Hz · {tx('Écart avec les bandes voisines')} +{Math.round(p.prominenceDb)} dB</li>)}</ul>:<p>{tx('Aucune bande corrigée pendant cette passe.')}</p>}
   {report.partial&&<p>{tx('Passe partielle. Seules les bandes confirmées figurent dans ce relevé.')}</p>}
   <button type="button" onClick={()=>onRemove(entry)}>{tx('Supprimer')}</button>
  </>}
 </details>;
}
