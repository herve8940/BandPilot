import {useEffect,useRef,useState} from 'react';
import {AcousticMeasurement,AcousticCurve} from './expert/AcousticMeasurement';
import {measuredRoomProfile,parseRoomCurve,roomAnalysis,roomCorrections,ROOM_FREQUENCIES,type RoomProfile} from '../../shared/room-eq';
import type {RoomBand} from '../../shared/preset-recipe';
import {presetApi,type LibraryEntry} from './preset-controls';
import {tx} from './i18n';

type Props={
 value?:RoomBand;onChange:(value?:RoomBand)=>void;profiles:LibraryEntry[];
 run:(key:string,task:()=>Promise<string|void>)=>Promise<void>;
 onExport:(entry:LibraryEntry)=>void;onRemove:(entry:LibraryEntry)=>void;
};
export function PresetRoomMeasurement({value,onChange,profiles,run,onExport,onRemove}:Props){
 const [open,setOpen]=useState(false),[profileId,setProfileId]=useState('');
 const [draft,setDraft]=useState<RoomProfile|null>(null),[error,setError]=useState('');
 const [name,setName]=useState(''),[position,setPosition]=useState(''),[fromFile,setFromFile]=useState(false);
 const [micSession,setMicSession]=useState(0);
 const fileRequest=useRef(0);
 const entry=profiles.find(p=>p.id===profileId);
 const profile=entry?entry.data as RoomProfile:draft;
 const baseline=profile?roomAnalysis(profile.curve).baseline:0;
 const cuts=profile?roomCorrections(profile.curve,undefined,3):[];

 useEffect(()=>{
  if(profileId&&!entry){setProfileId('');onChange(undefined);}
 },[entry,profileId,onChange]);
 useEffect(()=>()=>{fileRequest.current++;},[]);

 function selectProfile(id:string){
  fileRequest.current++;setProfileId(id);setDraft(null);setError('');setName('');setPosition('');onChange(undefined);
 }
 function measure(points:[number,number][]|null,imported=false){
  fileRequest.current++;onChange(undefined);setError('');setDraft(null);setFromFile(imported);
  if(points)try{setDraft(measuredRoomProfile({version:1,position:'',curve:points}));}
  catch(cause){setError((cause as Error).message);}
 }
 async function save(){
  if(!draft||!name.trim())return;
  let created:LibraryEntry|undefined;
  await run('save-room-profile',async()=>{
   created=await presetApi<LibraryEntry>('/api/library',{kind:'room-profile',name:name.trim(),data:{...draft,position}});
   return 'Profil de salle enregistré.';
  });
  if(created){setProfileId(created.id);setDraft(null);setName('');setPosition('');}
 }

 return <details className="preset-room-measurement" onToggle={e=>{setOpen(e.currentTarget.open);if(!e.currentTarget.open)fileRequest.current++;}}>
  <summary>{tx('Adapter cette tranche à une salle')}{value&&' · '+value.frequency+' Hz'}</summary>
  {open&&<><p>{tx('Mesure à la position d’écoute. Choisis une bosse et la bande EQ à remplacer sur cet instrument. Vérifie à l’écoute, y compris dans les retours.')}</p>
   {profiles.length>0&&<label>{tx('Profil de salle')}<select value={profileId} onChange={e=>selectProfile(e.target.value)}>
    <option value="">{tx('Nouvelle mesure')}</option>{profiles.map(p=><option key={p.id} value={p.id}>{p.name}{(p.data as RoomProfile).position?' · '+(p.data as RoomProfile).position:''}</option>)}
   </select></label>}
   {entry?<div className="row-actions">
    <button type="button" onClick={()=>onExport(entry)}>{tx('Exporter')}</button>
    <button type="button" onClick={()=>onRemove(entry)}>{tx('Supprimer')}</button>
   </div>:<>
    <AcousticMeasurement key={micSession} curve={fromFile?null:draft?.curve??null} onCurve={measure}/>
    <label>{tx('Fichier de mesure')}<input type="file" accept=".txt,.csv,.tsv" onChange={async e=>{
     const file=e.target.files?.[0];setMicSession(n=>n+1);measure(null);const request=fileRequest.current;
     if(file)try{
      if(file.size>200000)throw Error('Fichier de mesure trop volumineux.');
      const text=await file.text();if(request===fileRequest.current)measure(parseRoomCurve(text),true);
     }catch(cause){if(request===fileRequest.current)setError((cause as Error).message);}
    }}/></label>
    {draft&&<div className="strip-fields">
     <label>{tx('Nom de la salle')}<input value={name} maxLength={120} onChange={e=>setName(e.target.value)}/></label>
     <label>{tx('Position d’écoute (facultatif)')}<input value={position} maxLength={120} onChange={e=>setPosition(e.target.value)}/></label>
     <button type="button" disabled={!name.trim()} onClick={()=>void save()}>{tx('Enregistrer le profil de salle')}</button>
    </div>}
   </>}
   {profile&&(entry||fromFile)&&<AcousticCurve curve={profile.curve.map(([hz,db])=>[hz,db-baseline])}/>}
   {cuts.length>0&&<label>{tx('Atténuation proposée')}<select value={value?.frequency??''} onChange={e=>{
    const cut=cuts.find(c=>ROOM_FREQUENCIES[c.index]===Number(e.target.value));
    onChange(cut?{frequency:ROOM_FREQUENCIES[cut.index]!,gain:cut.db,band:value?.band??4}:undefined);
   }}><option value="">{tx('Aucune')}</option>{cuts.map(c=><option key={c.index} value={ROOM_FREQUENCIES[c.index]}>{ROOM_FREQUENCIES[c.index]} Hz · {c.db} dB</option>)}</select></label>}
   {value&&<label>{tx('Bande EQ à remplacer')}<select value={value.band} onChange={e=>onChange({...value,band:Number(e.target.value)})}>{[1,2,3,4].map(n=><option key={n}>{n}</option>)}</select></label>}
   {profile&&!cuts.length&&<p role="status">{tx('Aucune atténuation proposée pour cette mesure.')}</p>}
   {error&&<p role="alert">{tx(error)}</p>}</>}
 </details>;
}
