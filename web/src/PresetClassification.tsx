import {useState} from 'react';
import {CLASSIFICATION_FIELDS,type PresetClassification} from '../../shared/channel-preset';
import {tx} from './i18n';

const labels={instrument:'Instrument',element:'Élément',style:'Style'};
const empty={instrument:'',element:'',style:''};
export function ClassificationEditor({value,admin,busy,onSave}:{
 value?:PresetClassification;admin:boolean;busy:boolean;onSave:(next:PresetClassification|null)=>void;
}){
 const [draft,setDraft]=useState(value??empty);
 if(!admin)return value?<p>{Object.values(value).join(' › ')}</p>:null;
 return <details className="preset-classification"><summary>{value?CLASSIFICATION_FIELDS.map(k=>value[k]).join(' › '):tx('Classer cette tranche')}</summary>
  <fieldset disabled={busy}>{CLASSIFICATION_FIELDS.map(k=><label key={k}>{tx(labels[k])}<input maxLength={80} value={draft[k]} onChange={e=>setDraft({...draft,[k]:e.target.value})}/></label>)}
   <button type="button" disabled={CLASSIFICATION_FIELDS.some(k=>!draft[k].trim())||CLASSIFICATION_FIELDS.every(k=>draft[k].trim()===value?.[k])} onClick={()=>onSave(draft)}>{tx('Enregistrer le classement')}</button>
   {value&&<button type="button" onClick={()=>onSave(null)}>{tx('Retirer le classement')}</button>}
  </fieldset>
 </details>;
}

export function matchesClassification(value:PresetClassification|undefined,path:string[]){
 return path.every((part,i)=>value?.[CLASSIFICATION_FIELDS[i]!]===part);
}
export function ClassificationFilters({items,path,onChange}:{items:PresetClassification[];path:string[];onChange:(path:string[])=>void}){
 if(!items.length)return null;
 return <fieldset className="library-filters"><legend>{tx('Classement des tranches personnelles')}</legend>
  {CLASSIFICATION_FIELDS.map((key,i)=>{
   if(i>path.length)return null;
   const prefix=path.slice(0,i);
   const choices=[...new Set(items.filter(c=>matchesClassification(c,prefix)).map(c=>c[key]))].sort((a,b)=>a.localeCompare(b));
   return <label key={key}>{tx(labels[key])}<select value={path[i]??''} onChange={e=>onChange(e.target.value?[...prefix,e.target.value]:prefix)}>
    <option value="">{tx('Tous')}</option>{choices.map(choice=><option key={choice}>{choice}</option>)}
   </select></label>;
  })}
 </fieldset>;
}
