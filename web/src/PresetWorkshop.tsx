import {useState} from 'react';
import {factoryStyles,factoryStripPreset} from '../../src/factory-strips';
import {PROCESSING_PRESETS} from './processingPresets';
import {type CoachSound} from '../../shared/coach-sound';
import {PRESET_SECTIONS,type ChannelPreset,type PresetSection} from '../../shared/channel-preset';
import {FACTORY_KITS,ELEMENT_NAMES,PICKUP_NOTES,type RoomBand,type ChannelKit,type RecipeRow} from '../../shared/preset-recipe';
import {PresetSections,presetApi,type PresetOptions,type LibraryEntry} from './preset-controls';
import {MonitorReportNotes} from './MonitorReportNotes';
import {PresetRoomMeasurement} from './PresetRoomMeasurement';
import type {Plan} from './SoundCoach';
import {getLocale,tx} from './i18n';
import {FactoryPresetSearch,elementLabel} from './FactoryPresetSearch';

type DraftRow=RecipeRow & {included:boolean};
type Props={
 options:PresetOptions;entries:LibraryEntry[];busy:boolean;canWrite:boolean;
 run:(key:string,fn:()=>Promise<string|void>)=>Promise<void>;
 onPreview:(plan:Plan)=>void;onExport:(entry:LibraryEntry)=>void;onRemove:(entry:LibraryEntry)=>void;
};
const groups=[...new Set(PROCESSING_PRESETS.map(p=>p.instrument))];
function channelOptions(options:PresetOptions){
 return options.channels.map(c=><option key={c.channel} value={c.channel}>{c.channel}{c.name?' · '+c.name:''}</option>);
}
import {InstrumentFineControls} from './InstrumentFineControls';
import type {ProcessingInput} from '../../src/processing';
export function PresetWorkshop({options,entries,busy,canWrite,run,onPreview,onExport,onRemove}:Props){
 const [group,setGroup]=useState(groups[0]!),[id,setId]=useState(PROCESSING_PRESETS[0]!.id),[sound,setSound]=useState<CoachSound>('live-rock');
 const [fine,setFine]=useState<ProcessingInput>();
 const [variant,setVariant]=useState<string>();
 const styles=factoryStyles(id),styleLabel=styles.find(s=>s.id===(variant??sound))!.label;
 const [channel,setChannel]=useState(1),[sections,setSections]=useState<PresetSection[]>([...PRESET_SECTIONS]),[room,setRoom]=useState<RoomBand>();
 const [rows,setRows]=useState<DraftRow[]>([]),[kitName,setKitName]=useState(''),[personal,setPersonal]=useState('');
 const [name,setName]=useState(''),[search,setSearch]=useState('');
 const families=[...groups].sort((a,b)=>tx(a).localeCompare(tx(b),getLocale()));
 const elements=PROCESSING_PRESETS.filter(p=>p.instrument===group).sort((a,b)=>elementLabel(a).localeCompare(elementLabel(b),getLocale()));
 const saved=entries.filter(e=>e.kind==='channel-preset'&&(e.data as ChannelPreset).model===options.model);
 const kits=entries.filter(e=>e.kind==='channel-kit'&&(e.data as ChannelKit).model===options.model);
 const base=factoryStripPreset(id,sound,variant),factory={...base,...fine},pickup=PICKUP_NOTES[id]!;
 const element=PROCESSING_PRESETS.find(p=>p.id===id)!;
 const title=name.trim()||[tx(ELEMENT_NAMES[element.id]??element.name),tx(styleLabel),room&&room.frequency+' Hz'].filter(Boolean).join(' · ');
 const draft:RecipeRow={name:title,channel,sections,source:{kind:'factory',instrument:id,sound,...(fine?{fine}:{}),...(variant?{variant}:{}),...(room&&sections.includes('eq')?{room}:{})}};
 const selected=rows.filter(r=>r.included);
 const ready=selected.length>0&&selected.every(row=>row.sections.length>0);
 const kit=(items:RecipeRow[]):ChannelKit=>({version:1,model:options.model,rows:items.map(({name,channel,sections,source})=>({name,channel,sections,source}))});
 function preview(items:RecipeRow[]){
  void run('preview-kit',async()=>{
   const p=await presetApi<Plan>('/api/library/kit/preview',kit(items));
   if(!p.token)return 'Rien ne change dans la sélection. Aucun réglage envoyé.';
   onPreview({...p,title:tx('Vérifier les traitements'),explanation:tx('Seuls les traitements cochés seront appliqués.'),inputs:items.map(r=>r.name+' · '+tx('Canal')+' '+r.channel)});
  });
 }
 function add(row:RecipeRow){setRows(prev=>[...prev,{...row,included:true}]);setChannel(Math.min(channel+(row.source.kind==='preset'&&row.source.preset.version===2?2:1),options.channels.length));}
 function resetInstrument(next:string){setFine(undefined);setId(next);setVariant(undefined);setName('');setRoom(undefined);}
 return <section className="preset-workshop">
  <h3>{tx('Bibliothèque de tranches')}</h3>
  <p>{PROCESSING_PRESETS.length} {tx('fiches instrument')} · {groups.length} {tx('familles')} · {FACTORY_KITS.length} {tx('kits')}</p>
  <FactoryPresetSearch search={search} onSearch={setSearch} disabled={busy} onSelect={(p,v)=>{setGroup(p.instrument);resetInstrument(p.id);if(v){setSound('live-rock');setVariant(v);}setSearch('');}}/>
  {!search.trim()&&<>
  <fieldset disabled={busy} className="strip-fields">
   <label>{tx('Instrument')}<select value={group} onChange={e=>{setGroup(e.target.value);resetInstrument(PROCESSING_PRESETS.find(p=>p.instrument===e.target.value)!.id);}}>{families.map(g=><option key={g} value={g}>{tx(g)} ({PROCESSING_PRESETS.filter(p=>p.instrument===g).length})</option>)}</select></label>
   <label>{tx('Élément')}<select value={id} onChange={e=>resetInstrument(e.target.value)}>{elements.map(p=><option key={p.id} value={p.id}>{elementLabel(p)}</option>)}</select></label>
   <label>{tx('Style')}<select value={variant??sound} onChange={e=>{
    const choice=e.target.value;setFine(undefined);
    if(choice==='natural'||choice==='live-rock'){setSound(choice);setVariant(undefined);}else{setSound('live-rock');setVariant(choice);}
    setName('');
   }}>{styles.map(s=><option key={s.id} value={s.id}>{tx(s.label)}</option>)}</select></label>
   <p><b>{tx('Micro / DI')}</b> · {tx(pickup[0])}<br/>{tx(pickup[1])}</p>
   <p>{tx(variant?factory.description:element.description)} {tx(factory.advice)}</p>
   <details className="factory-values"><summary>{tx('Réglages de la fiche')} · {elementLabel(element)}</summary>
    <dl><dt>{tx('Coupe-bas')}</dt><dd>{factory.hpfHz===null?tx('Désactivé'):factory.hpfHz+' Hz'}</dd>
    <dt>EQ</dt><dd>{factory.eq.map((b,i)=>{
      const corrected=room&&room.band===i+1?{frequencyHz:room.frequency,gainDb:room.gain,q:3,type:'peak'}:b;
      return <div key={i}>{i+1} · {tx(corrected.type==='lowShelf'?'Plateau grave':corrected.type==='highShelf'?'Plateau aigu':'Cloche')} · {corrected.frequencyHz} Hz · {corrected.gainDb>0?'+':''}{corrected.gainDb} dB · Q {corrected.q}</div>;
    })}</dd>
    <dt>{tx('Compresseur')}</dt><dd>{factory.compressor.enabled?<>{factory.compressor.ratio}:1 · {tx('Attaque')} {factory.compressor.attackMs} ms · {tx('Relâchement')} {factory.compressor.releaseMs} ms</>:tx('Désactivé')}</dd>
    <dt>Gate</dt><dd>{factory.gate.enabled?<>{tx(factory.gate.mode==='gate'?'Gate':'Expandeur')} · {tx('Attaque')} {factory.gate.attackMs} ms · {tx('Maintien')} {factory.gate.holdMs} ms · {tx('Relâchement')} {factory.gate.releaseMs} ms</>:tx('Désactivé')}</dd></dl>
    {!fine&&<p>{tx('Les seuils du gate et du compresseur restent ceux de la tranche. Ajuste-les sur le jeu réel.')}</p>}
   </details>
   <InstrumentFineControls base={base} value={fine} onChange={setFine} disabled={busy}/>
   <MonitorReportNotes entries={entries} onRemove={onRemove}/>
   <PresetSections selected={sections} onChange={next=>{setSections(next);if(!next.includes('eq'))setRoom(undefined);}}/>
   {sections.includes('eq')&&<PresetRoomMeasurement value={room} onChange={setRoom} profiles={entries.filter(e=>e.kind==='room-profile')} run={run} onExport={onExport} onRemove={onRemove}/>}
   <label>{tx('Canal de destination')}<select value={channel} onChange={e=>setChannel(Number(e.target.value))}>{channelOptions(options)}</select></label>
   <label>{tx('Nom du preset')}<input maxLength={120} value={name} placeholder={title} onChange={e=>setName(e.target.value)}/></label>
   <div className="row-actions">
    <button type="button" disabled={!sections.length||!canWrite} onClick={()=>preview([draft])}>{tx('Prévisualiser le preset…')}</button>
    <button type="button" disabled={!sections.length} onClick={()=>void run('save-strip',async()=>{await presetApi('/api/library/kit/save-strip',{name:title,kit:kit([draft]),classification:{instrument:tx(group),element:tx(ELEMENT_NAMES[id]??element.name),style:tx(styleLabel)}});return 'Preset sauvegardé dans ta bibliothèque. Tu peux maintenant l’exporter.';})}>{tx('Sauvegarder le preset')}</button>
    <button type="button" disabled={!sections.length||rows.length>=options.channels.length} onClick={()=>add(draft)}>{tx('Ajouter au kit')}</button>
   </div>
  </fieldset></>}
  <details className="kit-builder"><summary>{tx('Kits de tranches')} ({rows.length})</summary><fieldset className="strip-fields" disabled={busy}>
   <label>{tx('Charger un kit')}<select value="" onChange={e=>{
    const template=FACTORY_KITS.find(k=>k.id===e.target.value);
    if(template){
     setRows(template.instruments.map((instrument,i)=>({name:tx(ELEMENT_NAMES[instrument]??PROCESSING_PRESETS.find(p=>p.id===instrument)!.name)+(template.suffixes?.[i]??''),channel:i+1,sections:[...PRESET_SECTIONS],source:{kind:'factory',instrument,sound},included:true})));
     setKitName(tx(template.name));
    }else{const entry=kits.find(k=>k.id===e.target.value);if(entry){setRows((entry.data as ChannelKit).rows.map(r=>({...r,included:true})));setKitName(entry.name);}}
   }}><option value="">{tx('Choisir un kit')}</option>{FACTORY_KITS.filter(k=>k.instruments.length<=options.channels.length).map(k=><option key={k.id} value={k.id}>{tx(k.name)}</option>)}{kits.map(k=><option key={k.id} value={k.id}>{k.name}</option>)}</select></label>
   {saved.length>0&&<div><label>{tx('Preset personnel')}<select value={personal} onChange={e=>setPersonal(e.target.value)}><option value="">{tx('Choisir un preset')}</option>{saved.map(e=><option key={e.id} value={e.id}>{e.name}</option>)}</select></label><button type="button" disabled={!saved.some(s=>s.id===personal)||rows.length>=options.channels.length} onClick={()=>{const e=saved.find(e=>e.id===personal)!;const preset=e.data as ChannelPreset;add({name:e.name,channel,sections:preset.sections,source:{kind:'preset',preset}});}}>{tx('Ajouter au kit')}</button></div>}
   {rows.map((r,i)=><div key={i} className="kit-row"><label><input type="checkbox" checked={r.included} onChange={e=>setRows(rows.map((x,n)=>n===i?{...x,included:e.target.checked}:x))}/>{r.name}</label>
    <label>{tx('Canal')}<select value={r.channel} onChange={e=>setRows(rows.map((x,n)=>n===i?{...x,channel:Number(e.target.value)}:x))}>{channelOptions(options)}</select></label>
    <button type="button" onClick={()=>setRows(rows.filter((_,n)=>n!==i))}>{tx('Retirer')}</button>
    <details className="kit-blocks"><summary>{tx('Traitements à inclure')} · {r.sections.length}</summary>
     <fieldset disabled={!r.included} aria-label={r.name}>
      <PresetSections selected={r.sections} available={r.source.kind==='preset'?r.source.preset.sections:PRESET_SECTIONS}
       onChange={next=>setRows(rows.map((row,n)=>n===i?{...row,sections:next}:row))}/>
     </fieldset>
    </details></div>)}
   {selected.some(r=>!r.sections.length)&&<p role="status">{tx('Choisis au moins un traitement par tranche cochée.')}</p>}
   {rows.length>0&&<><label>{tx('Nom du kit')}<input maxLength={120} value={kitName} onChange={e=>setKitName(e.target.value)}/></label>
    <div className="row-actions"><button type="button" disabled={!kitName.trim()||!ready} onClick={()=>void run('save-kit',async()=>{await presetApi('/api/library',{kind:'channel-kit',name:kitName.trim(),data:kit(selected)});return 'Kit enregistré dans la bibliothèque.';})}>{tx('Enregistrer le kit sélectionné')}</button>
    <button type="button" disabled={!ready||!canWrite} onClick={()=>preview(selected)}>{tx('Prévisualiser les tranches cochées')}</button></div></>}
   {kits.map(k=><div key={k.id} className="kit-row"><b>{k.name}</b><button type="button" onClick={()=>onExport(k)}>{tx('Exporter')}</button><button type="button" onClick={()=>onRemove(k)}>{tx('Supprimer')}</button></div>)}
  </fieldset></details>
 </section>;
}
