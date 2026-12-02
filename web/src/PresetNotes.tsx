import {useState} from 'react';
import type {ChannelPreset} from '../../shared/channel-preset';
import {tx} from './i18n';

type Notes=NonNullable<ChannelPreset['notes']>;
export function PresetNotes({notes,admin,busy,onSave}:{notes?:Notes;admin:boolean;busy:boolean;onSave:(notes:Notes)=>void}){
 const [editing,setEditing]=useState(false);
 const [draft,setDraft]=useState<Notes>(notes??{microphone:'',placement:'',reason:''});
 if(!notes&&!admin)return null;
 return <details><summary>{tx('Fiche de prise')}</summary>
  {editing?<fieldset disabled={busy}>{([['microphone','Micro / DI'],['placement','Placement'],['reason','Pourquoi ces réglages ?']] as const).map(([key,label])=>
   <label key={key}>{tx(label)}<textarea maxLength={600} value={draft[key]} onChange={e=>setDraft({...draft,[key]:e.target.value})}/></label>)}
   <button type="button" onClick={()=>onSave(draft)}>{tx('Enregistrer')}</button>
   <button type="button" onClick={()=>setEditing(false)}>{tx('Annuler')}</button></fieldset>:<>
   {notes&&<><p><b>{tx(notes.microphone)}</b><br/>{tx(notes.placement)}</p><p>{tx(notes.reason)}</p></>}
   {admin&&<button type="button" disabled={busy} onClick={()=>{setDraft(notes??{microphone:'',placement:'',reason:''});setEditing(true);}}>{tx('Modifier la fiche')}</button>}</>}
 </details>;
}
