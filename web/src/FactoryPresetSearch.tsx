import {STRIP_STYLES} from '../../src/factory-strips';
import {PROCESSING_PRESETS,type ProcessingPreset} from './processingPresets';
import {ELEMENT_NAMES,PICKUP_NOTES} from '../../shared/preset-recipe';
import {getLocale,tx} from './i18n';

export const elementLabel=(p:ProcessingPreset)=>tx(ELEMENT_NAMES[p.id]??p.name);
const normalize=(text:string)=>text.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/œ/g,'oe').replace(/ß/g,'ss');
export function searchFactory(query:string){
 const words=normalize(query).trim().split(/\s+/).filter(Boolean);
 const results:{preset:ProcessingPreset;variant?:string;label:string}[]=[];
 for(const p of PROCESSING_PRESETS){
  const fields=[tx(p.instrument),elementLabel(p),tx(p.name),tx(PICKUP_NOTES[p.id]![0]),p.id];
  const matches=(extra='')=>{
   const haystack=normalize([...fields,extra].join(' ')).replace(/[-·]/g,' ');
   return words.every(word=>haystack.includes(word));
  };
  if(matches())results.push({preset:p,label:elementLabel(p)});
  else for(const style of STRIP_STYLES.filter(s=>s.instrument===p.id)){
   if(matches(tx(style.label)))results.push({preset:p,variant:style.id,label:elementLabel(p)+' · '+tx(style.label)});
  }
 }
 return results.sort((a,b)=>tx(a.preset.instrument).localeCompare(tx(b.preset.instrument),getLocale())||a.label.localeCompare(b.label,getLocale()));
}
export function FactoryPresetSearch({onSelect,search,onSearch,disabled}:{onSelect:(p:ProcessingPreset,variant?:string)=>void;search:string;onSearch:(s:string)=>void;disabled:boolean}){
 const results=search.trim()?searchFactory(search):[];
 return <div className="factory-search">
  <label>{tx('Rechercher dans toutes les familles')}<input type="search" value={search} disabled={disabled} placeholder={tx('Instrument, élément ou type de prise')} onChange={e=>onSearch(e.target.value)}/></label>
  {search.trim()&&<><span role="status">{tx('Résultats')} · {results.length}</span>
   {results.length>0&&<label>{tx('Ouvrir une fiche')}<select value="" disabled={disabled} onChange={e=>{const r=results.find(r=>(r.variant??r.preset.id)===e.target.value);if(r)onSelect(r.preset,r.variant);}}>
    <option value="">{tx('Choisir un preset')}</option>
    {[...new Set(results.map(r=>r.preset.instrument))].map(group=><optgroup key={group} label={tx(group)}>{results.filter(r=>r.preset.instrument===group).map(r=><option key={r.variant??r.preset.id} value={r.variant??r.preset.id}>{r.label}</option>)}</optgroup>)}
   </select></label>}
   <button type="button" onClick={()=>onSearch('')}>{tx('Effacer la recherche')}</button></>}
 </div>;
}
