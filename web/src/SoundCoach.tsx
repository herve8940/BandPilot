import {GuidedFrontMix} from './GuidedFrontMix';
import {BalanceStart} from './BalanceStart';
import {GuidedReturnMix} from './GuidedReturnMix';
import {mixerBalanceProfile,useMixerBalance} from './MixerBalance';
import {MixerBalanceOverview,MixerBalanceReturns,BalanceStripReadings,balanceGain,balanceInputs,inputId,type BalanceInput} from './MixerBalanceOverview';
import {useMixerModel} from './MixerModel';
import {SceneProtectionSummary,type ProtectedSelection} from './SceneProtectionsPanel';
import {reportUIError} from './diagnostics';
import {TechRider} from './TechRider';
import {tx, getLocale, getLanguage} from "./i18n";
import {useEffect,useMemo,useRef,useState} from 'react';
import {ArrowLeft,Check,ChevronRight,Headphones,MessageCircle,Music2,SlidersHorizontal,Sparkles,Undo2,X,BookOpen,FileText} from 'lucide-react';
import './sound-coach.css';
import {STEREO_LINK_LABELS,STEREO_LINK_NOTICE,type StereoLinkSummary} from '../../shared/stereo-link';
import './stereo-link.css';
import {VocalAmbience} from './VocalAmbience';
import type {CoachMeters} from './coach-meters';
import {CoachOverview} from './CoachBalanceOverview';
import {PRESET_SECTIONS} from '../../shared/channel-preset';
import {CoachInstrumentControls,InstrumentSelect,EarsStep,GainStep,InputsStep,type CoachData,type GainResult} from './CoachSetup';
declare global {interface Window {xr18DesktopAI?:{configure(input:{apiKey:string;model:string}|null):Promise<{configured:boolean;error?:string}>}}}
import type {Profile} from './CoachSetup';
type Status={host?:string;model?:string;port?:number;mode:'real'|'simulation';connected:boolean;writesEnabled:boolean};
type Catalog=CoachData&{steps:{id:string;title:string;text:string}[];symptoms:{id:string;label:string}[];profile:Profile;role:string;aiConfigured:boolean};
export type Plan={startsBlank?:boolean;preparedInputs?:string;continueAfterInputs?:boolean;token:string;title:string;explanation:string;inputs:string[];qrScope?:'group'|'bus';silentInputs?:number[];silentBuses?:number[];activeBuses?:number[];changes:{address:string;before:string|number;after:string|number}[];detailsUnavailable?:boolean;fxChanged?:boolean;stereoLink?:StereoLinkSummary;excluded?:ProtectedSelection};
type ApplyResult={backupId:string;written?:number;failed?:string[]};
type Reply={source?:string;answer:string;check?:string;checks?:string[];question?:string;symptom?:string;measuredAudio?:boolean};
type Report={available:boolean;state:string;title:string;message:string;samples:number;maximumDb?:number};
async function api(path:string,data?:unknown){const r=await fetch(path,{method:data?'POST':'GET',headers:{'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined});const result=await r.json();if(!r.ok)throw Error(result.error??'Action indisponible');return result;}
export const friendly=(a:string)=>{
 const ch=/\/ch\/(\d+)/.exec(a)?.[1],bus=/^\/bus\/(\d)/.exec(a)?.[1],send=/\/mix\/(\d{2})\//.exec(a)?.[1],band=/\/eq\/(\d)/.exec(a)?.[1];
 const leaf=a.split('/').at(-1)!;const dyn=a.includes('/dyn/'),gate=a.includes('/gate/');
 const labels:Record<string,string>={name:'Nom',color:'Couleur',hpon:'Coupe-bas actif',hpf:'Coupe-bas (Hz)',g:'Gain (dB)',f:'Fréquence (Hz)',q:'Largeur',type:'Type de filtre',thr:'Seuil (dB)',ratio:'Taux',attack:'Attaque (ms)',release:'Relâchement (ms)',hold:'Maintien (ms)',range:'Atténuation (dB)',mgain:'Gain de compensation',knee:'Genou',det:'Détection',auto:'Automatique',mode:'Mode',mix:'Dosage',pan:'Position stéréo',fader:'Volume (dB)',gain:'Gain (dB)',invert:'Polarité inversée',grpon:'Groupe',dca:'Affectation DCA',mute:'Groupes de mute',group:'Automix',lr:'Envoyé en façade',level:'Niveau envoyé (dB)',tap:'Point de départ',on:gate?'Gate':dyn?'Compresseur':a.includes('/eq/')?'Égaliseur':'Allumé'};
 const head=/^\/headamp\/(\d+)/.exec(a)?.[1],rtn=/^\/rtn\/(\w+)/.exec(a)?.[1],dca=/^\/dca\/(\d)/.exec(a)?.[1],fxs=/^\/fxsend\/(\d)/.exec(a)?.[1],mg=/^\/config\/mute\/(\d)/.exec(a)?.[1];const where=ch?'Canal '+Number(ch)+' · ':bus?'Bus '+bus+' · ':head?'Préampli entrée '+Number(head)+' · ':a.startsWith('/lr/')?'Master · ':rtn?(rtn==='aux'?'Entrée Aux · ':'Retour effet '+rtn+' · '):dca?'DCA '+dca+' · ':fxs?'Envoi effet '+fxs+' · ':mg?'Groupe de mute '+mg+' · ':'';
 return `${tx(where)}${send&&(ch||rtn)?tx('Retour bus '+Number(send)+' · '):''}${band?tx('EQ bande '+band+' · '):''}${!band&&dyn?tx('Compresseur · '):''}${!band&&gate&&leaf!=='on'?'Gate · ':''}${a.includes('/geq/')?`${Number(leaf.includes('k')?Number(leaf.replace('k','.'))*1000:leaf)} Hz · ${tx('Gain (dB)')}`:tx(mg?'Actif':labels[leaf]??leaf)}`;
};
const format=(v:string|number)=>typeof v==='number'?String(Math.round(v*100)/100):v;
const WORDS:[string,string][]=[
 ['Gain','Le réglage d’entrée du micro (préampli). C’est le premier bouton : tout le reste en dépend.'],
 ['Niveau max','Le moment le plus fort mesuré. La cible dépend de la marge choisie : −6 dBFS en Standard, −9 dBFS avec Plus de marge, quel que soit le style sonore.'],
 ['Coupe-bas','Retire les graves inutiles : grondements, vibrations de la scène, souffle.'],
 ['Égaliseur (EQ)','Monte ou baisse certaines zones du son : grave, médium, aigu.'],
 ['Compresseur','Rapproche les passages forts et faibles pour un son plus régulier.'],
 ['Gate','Coupe le micro quand son instrument ne joue pas, pour ne pas entendre les autres fûts dedans.'],
 ['Repisse','Le son des autres instruments capté par un micro.'],
 ['Pan','Place le son plus à gauche ou plus à droite.'],
 ['Façade','Le son pour le public, dans les enceintes principales.'],
 ['Retour / bus','Le mix envoyé dans les oreilles d’un musicien, par une sortie Aux de la console.'],
 ['Pré-fader','Le retour ne bouge pas quand tu changes un volume de la façade.'],
 ['48 V','Alimentation des micros statiques. Le coach n’y touche jamais.']
];
function Glossary(){return <details className="coach-glossary"><summary><BookOpen size={15}/>{tx(" Les mots du son, expliqués simplement")}</summary><dl>{WORDS.map(([w,d])=><div key={w}><dt>{tx(w)}</dt><dd>{tx(d)}</dd></div>)}</dl></details>;}
type CoachProps={riderOnly?:boolean;status:Status;online:boolean;meters:CoachMeters;onConnect:()=>void;onMonitors:()=>void;onExpert:(channel?:number,view?:'channel'|'analysis',strip?:'aux')=>void;onWorkshop?:()=>void};
export function SoundCoach({riderOnly=false,status,online,meters,onConnect,onMonitors,onExpert,onWorkshop}:CoachProps){
 const [catalog,setCatalog]=useState<Catalog|null>(null),[groupProfile,setGroupProfile]=useState<Profile>({version:1,inputs:[],completed:[]}),[step,setStep]=useState('connect'),[channel,setChannel]=useState(1),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState(''),[plan,setPlan]=useState<Plan|null>(null),[report,setReport]=useState<Report|null>(null),[question,setQuestion]=useState(''),[replies,setReplies]=useState<{question:string;reply:Reply}[]>([]),[external,setExternal]=useState(false),[consent,setConsent]=useState(false),[sceneName,setSceneName]=useState('Balance du groupe'),[apiKey,setApiKey]=useState(''),[model,setModel]=useState(''),[applied,setApplied]=useState(0);
 useEffect(()=>{let active=true;void api('/api/coach').then(data=>{if(active){setCatalog(data);setStep(old=>(old==='rider'||data.steps.some((s:{id:string})=>s.id===old))?old:'connect');setGroupProfile(data.profile);setChannel(data.profile.inputs[0]?.channel??1);}}).catch(e=>setError(e.message));return()=>{active=false;};},[]);
 const mixerModel=useMixerModel();
 const mixer=useMixerBalance(status,catalog?.role==='admin'&&!riderOnly,api);
 const {journey,session,blank}=mixer;
 const setProfile=(p:Profile)=>{if(session)mixer.editMixer(p);else if(blank)mixer.edit(p);else setGroupProfile(p);};
 const mixerProfile=useMemo(()=>session&&catalog?mixerBalanceProfile(session,groupProfile,catalog.sources,mixerModel.monitorOutputs):undefined,[session,groupProfile,catalog,mixerModel.monitorOutputs]);
 const profile:Profile=mixerProfile??blank?.profile??groupProfile;
 useEffect(()=>{if(profile.inputs.length&&!profile.inputs.some(i=>i.channel===channel))setChannel(profile.inputs[0].channel);},[profile.inputs,channel]);
 const [toneTool,setToneTool]=useState<'instrument'|'voice'>('instrument');
 const [panelOpen,setPanelOpen]=useState(false);
 const [measuring,setMeasuring]=useState(false);
 const [savedScene,setSavedScene]=useState('');
 const [gainReading,setGainReading]=useState<{channel:number;result:GainResult}|null>(null);
 useEffect(()=>{setGainReading(null);},[profile.sound,profile.headroom,profile.inputs,status.mode,status.host,status.model]);
 const showOverview=()=>{setPanelOpen(false);window.requestAnimationFrame?.(()=>document.getElementById("bp-workspace-title")?.focus());};
 const panelRef=useRef<HTMLElement>(null);
 const busyRef=useRef(false);
 const admin=catalog?.role==='admin',canApply=admin&&online&&(status.mode==='simulation'||status.connected&&status.writesEnabled);
 const run=async(fn:()=>Promise<void>)=>{if(busyRef.current)return false;busyRef.current=true;setBusy(true);setError('');setMessage('');try{await fn();return true;}catch(e){reportUIError('coach.action',e);setError((e as Error).message);return false;}finally{busyRef.current=false;setBusy(false);}};
 const save=async(p:Profile=profile)=>{if(!session){await api('/api/coach/profile',{profile:p,...(blank?.fresh&&{newBalance:true})});mixer.saved();setGroupProfile(p);}};
 const prepare=(all=false)=>run(async()=>{await save();setPlan(await api('/api/coach/prepare',all?{}:{channel}));});
 const inputSignature=(p:Profile)=>JSON.stringify([p.inputs,p.sound,p.headroom]);
 const applyInputs=(p:Profile,ch?:number,resetUnused=false,continueAfterInputs=false)=>run(async()=>{await save(p);try{
   const preview=await api('/api/coach/prepare',{channel:ch,resetUnused});
   setPlan({...preview,...(blank&&ch===undefined&&{preparedInputs:inputSignature(p),continueAfterInputs})});}catch(e){throw Error('Groupe enregistré. Les réglages ne sont pas encore préparés : '+(e as Error).message);}});
 const applyEars=(p:Profile,bus?:number,resetUnused=false)=>run(async()=>{await save(p);setPlan(await api('/api/coach/ears',{bus,resetUnused,...(session&&{mixerProfile:p})}));});
 const suggestMusicians=()=>run(async()=>{
   if(session){
     const suggestions:NonNullable<Profile['musicians']>=await api('/api/coach/ears/suggest',{mixerProfile:profile});
     const musicians=structuredClone(profile.musicians??[]);
     const buses=Array.from({length:mixerModel.monitorOutputs},(_,index)=>index+1)
       .filter(bus=>bus%2===1||session.scene.data.values['/config/buslink/'+(bus-1)+'-'+bus]!==1);
     for(const suggestion of suggestions){
       const assigned=musicians.find(m=>m.channels.some(c=>suggestion.channels.includes(c))||m.name===suggestion.name);
       const existing=assigned??musicians.find(m=>!m.channels.length&&m.role==='unknown');
       if(existing){
         existing.channels=[...new Set([...existing.channels,...suggestion.channels])];
         if(existing.role==='unknown')existing.role=suggestion.role;
       }else{
         const bus=buses.find(b=>!musicians.some(m=>m.bus===b));
         if(bus!==undefined)musicians.push({...suggestion,bus});
       }
     }
     setProfile({...profile,musicians});return;
   }
   const next={...profile,musicians:undefined};await save(next);const data=await api('/api/coach');setProfile(data.profile);setMessage('Un musicien par instrument principal : chant, chaque guitare, basse, toute la batterie, clavier. Vérifie les bus (sorties Aux) avant d’appliquer.');});
 const share=(p:Profile,openPhones=true)=>run(async()=>{
  await api('/api/coach/ears/share',session?{mixerProfile:p}:{profile:p});
  setMessage('Les QR des téléphones correspondent aux musiciens enregistrés.');
  if(openPhones)onMonitors();
 });
 const diagnose=(symptom:string)=>run(async()=>{
  await save();const result=await api('/api/coach/suggest',{channel,symptom,...(session&&{fromMixer:true})});
  setReplies(r=>[...r,{question:catalog?.symptoms.find(s=>s.id===symptom)?.label??symptom,reply:{...result.advice,source:'local'}}].slice(-6));
  if(result.proposal)setPlan(result.proposal);else setMessage(result.message);
 });
 const selectStep=(id:string,remember=true)=>{if(remember&&journey&&!profile.inputs.length&&['levels','tone','ears','save'].includes(id))id='inputs';if(remember)mixer.visit(id);setPanelOpen(true);setStep(id);setReport(null);setMessage('');setError('');window.requestAnimationFrame?.(()=>panelRef.current?.querySelector('h2')?.focus());};
 const navigate=(id:string,ch?:number)=>{
   if(ch!==undefined)setChannel(ch);
   if(blank&&panelOpen&&step==='inputs'&&profile.inputs.length&&['levels','tone','ears','save'].includes(id)){
     void run(async()=>{await save();selectStep(id);});
   }else selectStep(id);
 };
 const measureGain=(ch:number)=>{
   if(ch<1||!admin||!online||status.mode!=='real'||!status.connected||busyRef.current)return;
   setChannel(ch);selectStep('levels');
   void run(async()=>{
     setMeasuring(true);
     try{
       await save();
       const result:GainResult=await api('/api/coach/gain',{channel:ch,...(session&&{fromMixer:true})});
       setGainReading({channel:ch,result});
       if(result.proposal)setPlan(result.proposal as Plan);
     }finally{setMeasuring(false);setApplied(n=>n+1);}
   });
 };
 const stepIndex=catalog?.steps.findIndex(s=>s.id===step)??-1;
 const following=stepIndex>=0?catalog?.steps[stepIndex+1]:undefined;
 const markDone=(advance=false)=>run(async()=>{
   const completed=profile.completed.includes(step)?(advance?profile.completed:profile.completed.filter(s=>s!==step)):[...profile.completed,step];
   const destination=advance&&following?following.id:step;
   if(session)mixer.mark(completed,destination);
   else{
     const next={...profile,completed};
     if(!blank||step==='inputs')await save(next);
     if(blank)mixer.edit(next,destination);else setGroupProfile(next);
   }
   if(advance&&following)selectStep(destination,false);
 });
 if(!catalog)return <section className="coach"><p role="status">{tx("Chargement de ton conseiller son…")}</p>{error&&<p role="alert">{tx(error)}</p>}</section>;
 const currentStep=step==='rider'?{id:'rider',title:'Fiche technique du groupe',text:'Plan de scène, câblage et PDF pour la salle'}:catalog.steps.find(s=>s.id===step)??catalog.steps[0]!;
 const rider=<TechRider expanded profile={blank?.profile??groupProfile} editable={admin&&!busy&&!session} onChange={setProfile} onSave={async next=>{setBusy(true);try{await save(next);}finally{setBusy(false);}}}/>;
 if(riderOnly)return <div className="coach rider-page">{rider}</div>;
 const openStrip=(id:BalanceInput)=>id==='aux'?onExpert(undefined,'channel','aux'):onExpert(id,'channel');
 const openSelected=(ch?:number,view?:'channel'|'analysis')=>session&&ch===0?openStrip('aux'):onExpert(ch,view);
 const resetTools=()=>{setSavedScene('');setGainReading(null);setReplies([]);setQuestion('');setToneTool('instrument');setChannel(1);setSceneName('Balance du groupe');};
 const startFromMixer=()=>void run(async()=>{if(await mixer.capture()){resetTools();selectStep('inputs',false);}});
 const previewBlank=()=>void run(async()=>{const preview=await api('/api/console/blank',{});setPlan({...preview,startsBlank:true});});
 const canRead=online&&(status.mode==='simulation'||!!(status.connected&&status.host&&status.port));
 const startChoices=admin?<BalanceStart model={mixerModel.label} canRead={canRead} canBlank={!!(canRead&&canApply)} busy={busy||mixer.loading} onMixer={startFromMixer} onBlank={previewBlank} onConnect={onConnect}/>:undefined;
 const prepareOnContinue=!!(blank&&step==='inputs'&&canApply&&blank.prepared!==inputSignature(profile));
 const stepHeadings:Record<string,string>={connect:'Connexion',inputs:'Instruments et prises',levels:'Niveaux d’entrée',tone:'Mix de façade',ears:'Retours des musiciens',save:'Sauvegarder ma balance'};
 const origin=session?'Mélangeur actuel':'Scène vierge';
 const resume=journey&&<div className="balance-resume-session"><div><strong>{tx('Balance en cours')}</strong><small>{tx(origin)} · {tx(catalog.steps.find(s=>s.id===journey.step)?.title??'Instruments')}</small></div><button type="button" disabled={busy||mixer.loading} onClick={()=>selectStep(journey.step)}>{tx('Continuer ma balance')}<ChevronRight size={17}/></button></div>;
 const strip=session?balanceInputs(mixerModel.channels,session.scene.data.values).find(s=>inputId(s)===(channel===0?'aux':channel)):undefined;
 const gainAtStart=session&&strip?balanceGain(session.scene.data.values,strip,mixerModel.micPreamps,mixerModel.usbChannels>0)?.db:null;
 return <>
 <div className={panelOpen ? "coach balance-session in-step" : "coach balance-session"}>
  {panelOpen&&<div className="balance-page-head"><button className="balance-back" disabled={busy} onClick={showOverview}><ArrowLeft size={15}/>{tx("Vue d’ensemble")}</button>{journey&&<span className="balance-origin">{tx(origin)} · {mixerModel.label}</span>}</div>}
  {!panelOpen&&(error||busy)&&<p role={error?"alert":"status"}>{tx(error||"Lecture des réglages du mélangeur…")}</p>}
  <CoachOverview startChoices={startChoices} sessionActive={!admin||!!journey} resumeAction={resume} fromMixer={!!session} steps={catalog.steps} selected={panelOpen?step:null} onMeasure={admin?measureGain:undefined} measuring={measuring}
    refresh={applied} meters={meters} profile={profile} simulation={status.mode==='simulation'} connected={status.connected} online={online} canApply={!!canApply} busy={busy}
    onStep={navigate} onConnect={onConnect} onExpert={openSelected}/>
  <div className="coach-layout">
   <section ref={panelRef} hidden={!panelOpen} className="coach-panel"><div className="coach-panel-title"><h2 tabIndex={-1}>{tx(stepHeadings[step]??currentStep.title)}</h2><p>{tx(session&&step==='inputs'?'Réglages au départ de la balance':session&&step==='levels'?'Tu peux mesurer une entrée ou continuer avec son gain actuel.':session&&step==='ears'?'Retrouve les envois de départ ou ouvre le mix du musicien ici.':step==='levels'?(profile.headroom==='extra'?'Fais jouer le passage le plus fort. La cible est −9 dBFS, avec une zone de −12 à −6 dBFS. Vérifie ensuite les traitements à l’écoute.':'Fais jouer le passage le plus fort. La cible est −6 dBFS, avec une zone de −9 à −3 dBFS. Vérifie ensuite les traitements à l’écoute.'):currentStep.text)}</p></div>
   {panelOpen&&step==='connect'&&<div className="coach-section"><div className="coach-checklist"><p><Check size={17}/>{tx(" Vérifie les prises utilisées et garde les sorties à faible volume.")}</p><p><Check size={17}/>{tx(" Connecte le PC et la console au même réseau.")}</p><p><Check size={17}/>{tx(" Commence en lecture ; active le contrôle quand tu veux appliquer un réglage.")}</p></div><div className="coach-actions"><button className="primary" onClick={onConnect}>{tx("Connecter ma console")}</button><button onClick={()=>journey?selectStep('inputs'):showOverview()}>{tx(journey?'Instruments':'Choisir le point de départ')}<ChevronRight size={15}/></button></div>{status.mode==='simulation'&&<p className="coach-note">{tx("Tu peux découvrir le parcours en simulation. Aucun niveau ni résultat d’écoute n’est inventé.")}</p>}</div>}
   {panelOpen&&step==='inputs'&&session&&<><p className="coach-note">{tx('Scène de départ enregistrée dans Scènes')} · {session.scene.name}</p>
     {!!session.scene.data.missing?.length&&<details><summary>{tx('Réglages non lus')} ({session.scene.data.missing.length})</summary>{session.scene.data.missing.join(', ')}</details>}
     <MixerBalanceOverview values={session.scene.data.values} selection={session.inputs} onSelection={mixer.select} onInput={openStrip} busy={busy}/>
     {!!profile.inputs.length&&<details className="gain-reference"><summary>{tx('Types des instruments sélectionnés')}</summary>
       {profile.inputs.map(input=>{
        const item=catalog.sources.find(s=>s.id===input.source),preset=item?.preset??item?.id;
        const patch=(change:Partial<typeof input>)=>setProfile({...profile,inputs:profile.inputs.map(i=>i.channel===input.channel?{...i,...change}:i)});
        return <div key={input.channel} className="coach-input2"><label className="coach-channel">{input.name}<InstrumentSelect data={catalog} optional value={input.source} disabled={!admin||busy} onChange={source=>patch({source,voicing:undefined,fine:undefined})}/></label>
         {preset&&input.channel>0&&<><CoachInstrumentControls guided={false} input={input} preset={preset} sound={profile.sound} disabled={!admin||busy} onChange={patch}/>
          <button type="button" disabled={!canApply||busy} onClick={()=>void run(async()=>{
           const style=input.voicing??profile.sound??'live-rock';
           const source={kind:'factory',instrument:preset,sound:style==='natural'?'natural':'live-rock',variant:['live-rock','natural'].includes(style)?undefined:style,fine:input.fine};
           const preview=await api('/api/library/kit/preview',{version:1,model:mixerModel.id,rows:[{name:input.name,channel:input.channel,sections:PRESET_SECTIONS,source}]});
           if(!preview.token){setMessage('Rien ne change dans la sélection. Aucun réglage envoyé.');return;}
           setPlan({...preview,title:'Vérifier les traitements',explanation:'Seuls les traitements cochés seront appliqués.',inputs:[input.name]});
          })}>{tx('Prévisualiser le preset…')}</button></>}
        </div>;
       })}</details>}
     <details className="gain-reference balance-readback"><summary>{tx('Envois au départ de la balance')}</summary><MixerBalanceReturns values={session.scene.data.values}/></details>
     </>}
   {panelOpen&&step==='inputs'&&!session&&<>
    {blank&&!profile.inputs.length&&groupProfile.inputs.length>0&&<button type="button" disabled={busy} onClick={()=>setProfile({...profile,inputs:structuredClone(groupProfile.inputs),musicians:structuredClone(groupProfile.musicians),tech:structuredClone(groupProfile.tech)})}>{tx('Reprendre les instruments de mon groupe enregistré')}</button>}
    <InputsStep guided={!!journey} data={catalog} profile={profile} setProfile={setProfile} admin={admin} busy={busy} canApply={!!canApply} onApplyChannel={(p,ch)=>void applyInputs(p,ch)} onApplyAll={(p,reset)=>void applyInputs(p,undefined,reset)} onSave={p=>run(async()=>{await save(p);setMessage('Groupe enregistré. Aucun réglage audio modifié.');})} notify={setMessage} onNext={()=>selectStep('levels')} onBlank={previewBlank}/><TechRider profile={profile} editable={admin&&!busy} onChange={setProfile} onSave={async next=>{setBusy(true);try{await save(next);}finally{setBusy(false);}}}/></>}
   {panelOpen&&step==='rider'&&rider}
   {panelOpen&&step==='levels'&&<GainStep fromMixer={!!session} gainAtStart={gainAtStart} openAux={()=>openStrip('aux')} gain={gainReading?.channel===channel?gainReading.result:null} measuringGain={measuring} onMeasureGain={()=>measureGain(channel)} onMeasured={()=>setApplied(n=>n+1)} profile={profile} channel={channel} setChannel={c=>{setChannel(c);setReport(null);}} admin={admin} busy={busy} canApply={!!canApply} real={status.mode==='real'&&status.connected} refresh={applied} api={api} run={fn=>void run(async()=>{await save();await fn();})} onPlan={p=>setPlan(p as Plan)} onApplyChannel={(p,ch)=>void applyInputs(p,ch)} onApplyAll={p=>void applyInputs(p)}/>}
   {panelOpen&&step==='tone'&&<div className="coach-section"><div className="coach-actions" role="group" aria-label={tx("Outil d’écoute")}><button type="button" aria-pressed={toneTool==='instrument'} className={toneTool==='instrument'?'primary':''} onClick={()=>setToneTool('instrument')}>{tx("Corriger un instrument")}</button>{admin&&<button type="button" aria-pressed={toneTool==='voice'} className={toneTool==='voice'?'primary':''} disabled={busy} onClick={()=>void run(async()=>{await save();setToneTool('voice');})}>{tx("Effets par instrument")}</button>}</div>
    {toneTool==='voice'&&admin?<VocalAmbience initialChannel={channel} mixerProfile={mixerProfile} key={JSON.stringify([status.mode,status.host,status.model,status.port])} canApply={!!canApply} simulation={status.mode==='simulation'}/>:<><label className="coach-channel">{tx("Je m’occupe de")}<select value={channel} onChange={e=>{setChannel(Number(e.target.value));setReport(null);}}>{profile.inputs.map(i=><option key={i.channel} value={i.channel}>{i.name}{i.channel>0?tx(" · entrée ")+i.channel:' · Aux'}</option>)}</select></label>
    {journey&&profile.inputs.some(i=>i.channel===channel)&&<GuidedFrontMix channel={channel} name={profile.inputs.find(i=>i.channel===channel)!.name} revision={applied} busy={busy} canApply={!!canApply} prepare={(values,name)=>void run(async()=>{
      const preview=await api('/api/console/preview',{values});setPlan({...preview,title:'Volumes de façade',explanation:'Vérifie les niveaux avant de les appliquer.',inputs:Object.keys(values).map(a=>a.startsWith('/lr/')?tx('Master de façade'):name)});
    })}/>}
    {session&&<BalanceStripReadings values={session.scene.data.values} channel={channel===0?'aux':channel}/>}
    {
    session&&channel===0?<button type="button" onClick={()=>openStrip('aux')}>{tx('Ouvrir la tranche')}</button>:<><h3>{tx("Qu’est-ce qui te gêne à l’écoute ?")}</h3><div className="coach-symptoms">{catalog.symptoms.map(s=><button key={s.id} disabled={!admin||busy||!profile.inputs.length} onClick={()=>s.id==='dry'?void run(async()=>{await save();setToneTool('voice');}):void diagnose(s.id)}>{tx(s.label)}<ChevronRight size={15}/></button>)}</div>{!session&&<button disabled={!admin||busy||!profile.inputs.length} onClick={()=>void prepare()}>{tx("Remettre la configuration complète de cet instrument")}</button>}
     <form className="coach-chat" onSubmit={e=>{e.preventDefault();const q=question;void run(async()=>{await save();const reply=await api('/api/coach/ask',{channel,...(session&&{fromMixer:true}),message:q,external,consent,language:getLanguage()});setReplies(r=>[...r,{question:q,reply}].slice(-6));setQuestion('');});}}><label>{tx("Ou explique-le avec tes mots")}<textarea required maxLength={2000} rows={3} value={question} onChange={e=>setQuestion(e.target.value)} placeholder={tx("Par exemple : ma voix est claire toute seule, mais on ne la distingue plus quand les guitares jouent…")}/></label><div className="coach-ai-option"><label><input type="checkbox" disabled={!admin||!catalog.aiConfigured||busy} checked={external} onChange={e=>{setExternal(e.target.checked);setConsent(false);}}/>{tx(" Utiliser l’IA connectée ")}{tx(catalog.aiConfigured?'':'(non configurée)')}</label>{external&&<label><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/>{tx(" J’accepte l’envoi de ma question, du type d’instrument et du mode de connexion à OpenAI. Aucun audio n’est envoyé. L’API peut être facturée au compte configuré.")}</label>}{!catalog.aiConfigured&&<small>{tx("Le conseiller local fonctionne déjà. L’option IA nécessite une clé et un modèle configurés sur le serveur ; ton abonnement ChatGPT n’est pas utilisé par l’application.")}</small>}{window.xr18DesktopAI&&admin&&<details className="coach-ai-config"><summary>{tx("Configurer l’IA dans l’application de bureau")}</summary><p>{tx("La clé reste dans le coffre chiffré de cet ordinateur. Elle n’est jamais affichée après enregistrement. Aucune requête IA n’est envoyée pendant la configuration.")}</p><label>{tx("Clé API OpenAI")}<input type="password" autoComplete="off" value={apiKey} onChange={e=>setApiKey(e.target.value)} placeholder={tx("Ta clé API")}/></label><label>{tx("Modèle API")}<input value={model} onChange={e=>setModel(e.target.value)} placeholder={tx("Nom du modèle compatible Responses et sorties structurées")}/></label><div className="coach-actions"><button type="button" disabled={busy||!apiKey.trim()||!model.trim()} onClick={()=>void run(async()=>{try{const result=await window.xr18DesktopAI!.configure({apiKey,model});if(result.error)throw Error(result.error);setCatalog(c=>c?{...c,aiConfigured:result.configured}:c);setExternal(result.configured);setConsent(false);setMessage('Configuration IA enregistrée. Accepte l’envoi de ta question pour utiliser le dialogue connecté.');}finally{setApiKey('');}})}>{tx("Enregistrer la configuration IA")}</button><button type="button" disabled={busy||!catalog.aiConfigured} onClick={()=>void run(async()=>{const result=await window.xr18DesktopAI!.configure(null);if(result.error)throw Error(result.error);setCatalog(c=>c?{...c,aiConfigured:false}:c);setExternal(false);setConsent(false);setApiKey('');setMessage('Clé locale supprimée. Le conseiller local reste actif.');})}>{tx("Supprimer la clé enregistrée")}</button></div></details>}</div><button className="primary" disabled={!admin||busy||!question.trim()||(external&&!consent)}><MessageCircle size={16}/>{tx(" Demander conseil")}</button></form>
     <div className="coach-replies" aria-live="polite">{replies.map((r,i)=><article key={i}><small>{tx(r.reply.source==='openai'?'CONSEIL IA · AUCUNE COMMANDE ENVOYÉE':'CONSEIL LOCAL · D’APRÈS TA DESCRIPTION')}</small><h3>{r.reply.source==='local'&&r.reply.symptom?tx(r.question):r.question}</h3><p>{tx(r.reply.answer)}</p>{r.reply.check&&<p className="coach-listen"><b>{tx("À vérifier à l’écoute : ")}</b>{tx(r.reply.check)}</p>}{r.reply.checks&&<ul>{r.reply.checks.map((c,n)=><li key={n}>{tx(c)}</li>)}</ul>}{r.reply.question&&<p><b>{tx("Pour préciser : ")}</b>{tx(r.reply.question)}</p>}{r.reply.symptom&&<button disabled={busy||!admin} onClick={()=>void diagnose(r.reply.symptom!)}>{tx("Vérifier une correction possible")}</button>}</article>)}</div></>}
   </>}</div>}
   {panelOpen&&step==='ears'&&<div className="balance-monitor-step">
     <GuidedReturnMix inputs={profile.inputs} mode={status.mode} canWrite={!!canApply} fromMixer={!!session}/>
     {session&&<details className="gain-reference balance-readback"><summary>{tx('Envois au départ de la balance')}</summary><MixerBalanceReturns values={session.scene.data.values} selection={session.inputs}/></details>}
     {(!session||mixerModel.family==='xair')&&<EarsStep fromMixer={!!session} onSave={p=>void share(p,false)} data={catalog} profile={profile} setProfile={setProfile} admin={admin} busy={busy} canApply={!!canApply} onSuggest={()=>void suggestMusicians()} onApply={(p,bus,reset)=>void applyEars(p,bus,reset)} onShare={p=>void share(p)}/>}</div>}
   {panelOpen&&step==='save'&&<div className="coach-section"><h3>{tx("Garde une version de la bonne balance")}</h3>{journey&&<div className="balance-review"><strong>{tx(origin)}</strong><ul>{profile.inputs.map(i=><li key={i.channel}><small>{i.channel||'Aux'}</small>{i.name}</li>)}</ul></div>}<label className="coach-channel">{tx("Nom de la scène")}<input value={sceneName} maxLength={120} onChange={e=>setSceneName(e.target.value)}/></label><button className="primary" disabled={!admin||busy||!sceneName.trim()} onClick={()=>void run(async()=>{const scene=await api('/api/library',{kind:'scene',name:sceneName,complete:true});setSavedScene(scene.name);setMessage('Scène complète enregistrée : '+scene.name+'. Tu la retrouveras dans Préparer › Scènes.');})}>{tx("Sauvegarder ma balance")}</button>{savedScene&&<button type="button" onClick={()=>{mixer.finish();resetTools();showOverview();setMessage('');}}>{tx('Terminer la balance')}</button>}<p className="coach-note">{tx("En mode réel, la capture doit recevoir tous les paramètres requis. Si elle échoue, aucune scène prétendument complète n’est créée.")}</p></div>}
   {panelOpen&&journey&&step!=='rider'&&<div className="coach-bottom">{following&&<button className="primary" disabled={!admin||busy||(step==='inputs'&&!profile.inputs.length)} onClick={()=>prepareOnContinue?void applyInputs(profile,undefined,false,true):void markDone(true)}>{prepareOnContinue?tx('Préparer les instruments et continuer'):step==='inputs'&&session?tx('Continuer avec la sélection'):<>{tx('Continuer')}<span className="balance-next-label"> · {tx(({inputs:'Instruments',levels:'Niveaux',tone:'Écoute',ears:'Retours',save:'Sauvegarde'} as Record<string,string>)[following.id]??following.title)}</span></>}<ChevronRight size={15}/></button>}{prepareOnContinue&&<button disabled={busy||!profile.inputs.length} onClick={()=>void markDone(true)}>{tx('Continuer avec les réglages actuels')}</button>}<button disabled={!admin||busy||(step==='inputs'&&!profile.inputs.length)} onClick={()=>void markDone()}>{profile.completed.includes(step)?<Check size={16}/>:null}{tx(profile.completed.includes(step)?'Étape cochée — retirer la coche':'J’ai vérifié cette étape')}</button>{!(step==='tone'&&toneTool==='voice')&&<button disabled={!admin||busy} onClick={()=>void run(async()=>setPlan(await api('/api/coach/undo',{})))}><Undo2 size={15}/>{tx(" Annuler le dernier réglage guidé")}</button>}</div>}
   {(message||error)&&<div className="coach-toast">{message&&<p className="coach-message" role="status">{tx(message)}</p>}{error&&<p className="coach-error" role="alert">{tx(error)}</p>}<button type="button" className="coach-toast-close" aria-label={tx("Fermer le message")} onClick={()=>{setMessage('');setError('');}}>{tx("×")}</button></div>}{busy&&!measuring&&<p role="status" className="coach-note">{tx("Je prépare la réponse…")}</p>}{!admin&&<p className="coach-note">{tx("L’administrateur prépare le groupe et applique les réglages. Tu peux utiliser tes retours personnels selon tes droits.")}</p>}
   </section></div>
  {(!admin||journey)&&<details className="balance-tools"><summary>{tx("Outils de balance")}</summary>
  <div className="coach-capability"><Sparkles size={18}/><p><b>{tx(external?'Dialogue IA connecté sélectionné':'Conseiller local prêt à t’aider')}</b><br/>{tx("Je lis les paramètres et les niveaux reçus. Je ne reçois pas le son de la console : les conseils de timbre partent de ta description.")}</p><button onClick={()=>openSelected(channel,'channel')}><SlidersHorizontal size={15}/>{tx(" Mode avancé")}</button></div>
  <div className="coach-actions coach-shortcuts"><button type="button" disabled={busy} onClick={()=>selectStep('rider')}><FileText size={18}/>{tx('Fiche technique · Plan de scène · PDF')}</button><button type="button" disabled={busy||!admin} onClick={()=>void run(async()=>{await save();selectStep('tone');setToneTool('voice');})}><Sparkles size={18}/>{tx('Effets par instrument')}</button></div>
  {onWorkshop&&admin&&<button type="button" onClick={onWorkshop}>{tx("Atelier du son · conseils sur une prise enregistrée")}</button>}<Glossary/>
  </details>}
 </div>
  {plan&&<PlanDialog plan={plan} error={error} busy={busy} canApply={!!canApply} mode={status.mode} onClose={()=>setPlan(null)} onApply={()=>void run(async()=>{const result=await api('/api/coach/apply',{token:plan.token,confirm:true}) as ApplyResult;setApplied(n=>n+1);const concerned=plan.inputs.length?` (${plan.inputs.join(', ')})`:'';setPlan(null);const failed=result.failed??[];if(failed.length)setError(`${result.written} réglages appliqués, ${failed.length} non confirmés par la console : ${failed.slice(0,6).map(friendly).join(' ; ')}${failed.length>6?'…':''}. Prépare à nouveau les réglages pour vérifier la console et réessayer.`);else if(plan.startsBlank){mixer.startBlank(groupProfile);resetTools();selectStep('inputs',false);}else if(plan.preparedInputs&&blank){mixer.prepared(plan.preparedInputs);if(plan.continueAfterInputs){mixer.edit({...profile,completed:[...new Set([...profile.completed,'inputs'])]},'levels');selectStep('levels',false);}else setMessage('Réglages du groupe appliqués.');}else if(plan.qrScope){setMessage('Retours appliqués et QR des musiciens à jour. Tu peux les retrouver dans Retours → Téléphones.');}else{const n=result.written??plan.changes.length;setMessage(`${n} réglage${n>1?'s':''} appliqué${n>1?'s':''}${status.mode==='simulation'?' en simulation':''}${concerned}. Écoute le résultat ; « Annuler le dernier réglage guidé » remet tout comme avant.`);}})}/>}
 </>;
}
export function PlanDialog({plan,busy,canApply,mode,onClose,onApply,error=''}:{plan:Plan;busy:boolean;canApply:boolean;mode:string;onClose:()=>void;onApply:()=>void;error?:string}){
 const dialog=useRef<HTMLDialogElement>(null);useEffect(()=>{dialog.current?.showModal();return()=>dialog.current?.close();},[]);
 const close=()=>{if(!busy)onClose();};
 const changed=plan.changes.filter(c=>format(c.before)!==format(c.after));
 // Close with the X, the Cancel button, Escape, or a click outside the window.
 return <dialog ref={dialog} className="coach-dialog" onCancel={e=>{e.preventDefault();close();}} onClick={e=>{if(e.target===dialog.current)close();}} aria-labelledby="coach-plan-title">
  <button className="coach-dialog-close" aria-label={tx("Fermer sans rien changer")} title={tx("Fermer sans rien changer")} disabled={busy} onClick={close}><X size={18}/></button>
  <div className="coach-dialog-body"><span className="coach-eyebrow">{tx("ON VÉRIFIE AVANT DE TOUCHER AU SON")}</span><h2 id="coach-plan-title">{tx(plan.title)}</h2><p>{tx(plan.explanation)}</p>{plan.qrScope&&<p>{tx(plan.qrScope==='group'?'Les QR suivront la liste du groupe. Les anciens liens des musiciens remplacés ou retirés seront désactivés.':'Le QR de ce retour suivra le musicien sélectionné. Les autres retours gardent leurs liens.')}</p>}{plan.inputs.length>0&&<p><b>{tx("Concernés : ")}</b>{plan.inputs.join(', ')}</p>}{plan.silentInputs?.length ? <p><b>{tx('Entrées ramenées au silence')} · </b>{plan.silentInputs.join(', ')}</p>:null}{plan.activeBuses?.length ? <p><b>{tx('Bus des musiciens')} · </b>{plan.activeBuses.join(', ')}</p>:null}{plan.silentBuses?.length ? <p><b>{tx('Bus ramenés au silence')} · </b>{plan.silentBuses.join(', ')}</p>:null}{plan.stereoLink&&<section className="coach-stereo-summary" aria-label={tx('Liaison stéréo vérifiée')}><h3>{tx('Liaison stéréo vérifiée')} · {plan.stereoLink.pairs.map(n=>`${n}–${n+1}`).join(', ')}</h3>{plan.stereoLink.independent.length>0&&<p><b>{tx('Indépendants gauche/droite :')}</b> {plan.stereoLink.independent.map(g=>tx(STEREO_LINK_LABELS[g])).join(', ')}</p>}{plan.stereoLink.shared.length>0&&<p><b>{tx('Partagés sur la paire :')}</b> {plan.stereoLink.shared.map(g=>tx(STEREO_LINK_LABELS[g])).join(', ')}</p>}<p>{tx(STEREO_LINK_NOTICE)}</p></section>}<SceneProtectionSummary excluded={plan.excluded}/>{plan.detailsUnavailable?null:changed.length===0&&!plan.fxChanged?<p className="coach-message">{tx(plan.qrScope?"Les niveaux sont déjà réglés. Tu peux confirmer la mise à jour des QR.":"Rien ne change : la console est déjà réglée ainsi.")}</p>:<details><summary>{tx(`Voir le détail : ${changed.length} réglage(s) modifié(s)`)}</summary><div className="coach-diff"><table><thead><tr><th>{tx("Réglage")}</th><th>{tx("Avant")}</th><th>{tx("Après")}</th></tr></thead><tbody>{changed.map(c=><tr key={c.address}><td>{tx(friendly(c.address))}</td><td>{format(c.before)}</td><td>{format(c.after)}</td></tr>)}</tbody></table></div></details>}<p className="coach-note">{tx(plan.qrScope?"Tu pourras annuler les réglages audio. Pour retrouver les QR d’un autre groupe, enregistre à nouveau ses musiciens.":"Une sauvegarde est faite juste avant : tu pourras revenir en arrière en un clic. Cette proposition reste valable 10 minutes ; si la console a bougé entre-temps, je te le dirai avant de toucher à quoi que ce soit.")}</p>{!canApply&&<p role="status" className="coach-message warn">{tx("Pour appliquer, connecte la console et active son contrôle dans Réglages.")}</p>}</div>
  {error&&<div className="coach-dialog-body"><p role="alert" className="coach-error">{tx(error)}</p><p>{tx('Ferme cette fenêtre puis prépare à nouveau les réglages. Si l’application a été partielle, retrouve la sauvegarde dans l’historique.')}</p></div>}
  <div className="coach-actions coach-dialog-foot"><button autoFocus disabled={busy} onClick={close}>{tx(error?'Fermer':'Annuler, ne rien changer')}</button><button className="primary" disabled={busy||!canApply||!!error} onClick={onApply}>{tx(busy?'Application…':mode==='simulation'?'Essayer en simulation':'Appliquer sur ma console')}</button></div>
 </dialog>;
}

