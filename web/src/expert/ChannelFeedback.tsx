import {useRef,useState} from 'react';
import {CHANNEL_NOTCH,type ChannelPeak} from '../../../shared/channel-peaks';
import {tx} from '../i18n';
import {presetApi} from '../preset-controls';
import {PlanDialog,type Plan} from '../SoundCoach';
import {CommandUndo} from './CommandActivation';

type Props={channel:number;name:string;token:string|null;peaks:ChannelPeak[];canWrite:boolean};
export function ChannelFeedback({channel,name,token,peaks,canWrite}:Props){
 const [plan,setPlan]=useState<(Plan&{session:string})|null>(null),[backup,setBackup]=useState('');
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[applied,setApplied]=useState(false);
 const [band,setBand]=useState('');
 const locked=useRef(false);
 const run=async(fn:()=>Promise<void>)=>{
  if(locked.current)return;
  locked.current=true;setBusy(true);setError('');
  try{await fn();}catch(cause){
   const problem=cause as Error&{backupId?:string};
   setError(problem.message);if(problem.backupId)setBackup(problem.backupId);
  }finally{locked.current=false;setBusy(false);}
 };
 const prepare=(peak:ChannelPeak)=>run(async()=>{
  if(!token)return;
  setApplied(false);
  const result=await presetApi<Plan&{band:number;hz:number;replacesBoost:boolean}>('/api/eq-rta/channel/preview',{token,channel,anchor:peak.anchor,...(band?{band:Number(band)}:{})});
  setPlan({...result,session:token,title:tx('Atténuer le pic sur cette tranche'),
   explanation:(result.replacesBoost?tx('La bande choisie perd son accentuation actuelle.')+' ':'')+tx('Une correction sur cette entrée agit aussi sur les mix qui reprennent son signal après EQ.'),
   inputs:[tx('Canal')+' '+channel+' · '+name,tx('EQ bande '+result.band+' · ')+Math.round(result.hz)+' Hz · '+CHANNEL_NOTCH.gainDb+' dB · Q '+CHANNEL_NOTCH.q]});
 });
 const visiblePlan=plan&&token===plan.session?plan:null;
 return <div className="channel-feedback resonance-guide">
  <strong>{tx('Risque de larsen sur cette entrée')}</strong>
  <p>{tx('Pendant la balance, écoute le micro en place. Un sifflement et une note tenue peuvent produire le même pic. Baisse le niveau dès que tu entends un sifflement.')}</p>
  {!token?<p>{tx('Affiche le RTA pour repérer les pics de cette tranche.')}</p>:<>
   <p>{tx('Pics étroits présents pendant 2 s, au-dessus de −55 dBFS et à au moins 8 dB des bandes voisines. Les dernières mesures restent visibles 30 s.')}</p>
   {!!peaks.length&&canWrite&&<label>{tx('Bande à utiliser')} <select value={band} disabled={busy} onChange={e=>{setBand(e.target.value);setError('');}}>
    <option value="">{tx('Choisir une bande à gain nul')}</option>{[1,2,3,4].map(n=><option key={n} value={n}>{tx('Bande')} {n}</option>)}
   </select></label>}
   {!peaks.length?<p>{tx('Aucun pic persistant repéré.')}</p>:<ul>{peaks.map(p=><li key={p.anchor}>
    <strong>≈ {Math.round(p.hz)} Hz</strong> · {p.db.toFixed(1)} dBFS · {tx('Écart local')} {p.prominence.toFixed(1)} dB · {new Date(p.at).toLocaleTimeString()}
    <div>{tx('Correction proposée')} · PEQ {CHANNEL_NOTCH.gainDb} dB · Q {CHANNEL_NOTCH.q}</div>
    {canWrite&&<button type="button" disabled={busy} onClick={()=>void prepare(p)}>{tx('Prévisualiser sur cette tranche')} · {Math.round(p.hz)} Hz</button>}
   </li>)}</ul>}
  </>}
  {applied&&<p role="status">{tx('Correction appliquée. La sauvegarde est dans l’historique des scènes.')}</p>}
  {error&&!visiblePlan&&<p role="alert">{tx(error)}</p>}
  <CommandUndo backup={backup} canWrite={canWrite&&!busy} beforeUndo={()=>{setApplied(false);setPlan(null);}}/>
  {visiblePlan&&<PlanDialog plan={visiblePlan} busy={busy} canApply={canWrite} mode="real" error={error} onClose={()=>setPlan(null)} onApply={()=>void run(async()=>{
   const result=await presetApi<{backupId:string}>('/api/console/apply',{token:visiblePlan.token,confirm:true});
   setBackup(result.backupId);setPlan(null);setApplied(true);
  })}/>}
 </div>;
}
