import {useState} from 'react';
import type {ProcessingInput} from '../../src/processing';
import {tx} from './i18n';

type NumericProps={label:string;value:number|null;min:number;max:number;step:number;nullable?:boolean;set:(value:number|null)=>void};
function Numeric({label,value,min,max,step,nullable,set}:NumericProps){
 return <label>{tx(label)} <input key={String(value)} type="number" defaultValue={value??''} min={min} max={max} step={step} placeholder="—" onBlur={e=>{
  const field=e.currentTarget;
  if(field.value===''&&nullable){if(value!==null)set(null);return;}
  if(field.value!==''&&field.validity.valid){if(field.valueAsNumber!==value)set(field.valueAsNumber);}
  else field.value=value===null?'':String(value);
 }}/></label>;
}
export function InstrumentFineControls({base,value,onChange,disabled=false,guided=false}:{guided?:boolean;base:ProcessingInput;value?:ProcessingInput;onChange:(v?:ProcessingInput)=>void;disabled?:boolean}){
 const [open,setOpen]=useState(false);
 const {hpfHz,eq,compressor,gate}=value??base;
 const p={hpfHz,eq,compressor,gate};
 const number=(label:string,n:number,min:number,max:number,step:number,set:(n:number)=>void)=><Numeric label={label} value={n} min={min} max={max} step={step} set={v=>{if(v!==null)set(v);}}/>;
 return <details className="factory-values instrument-fine" onToggle={e=>setOpen(e.currentTarget.open)}><summary>{tx('Réglages fins de la tranche')}{value?' · '+tx('Personnalisé'):''}</summary>
 {open&&<><p>{tx(guided?'Un seuil vide laisse la balance guidée proposer une valeur.':'Un seuil vide conserve la valeur de la tranche.')}</p><fieldset disabled={disabled}><legend>{tx('Coupe-bas et égaliseur')}</legend>
 <Numeric label="Coupe-bas (Hz)" value={hpfHz} min={20} max={400} step={1} nullable set={v=>onChange({...p,hpfHz:v})}/>
 {eq.map((band,i)=>{
  const change=(patch:Partial<typeof band>)=>onChange({...p,eq:eq.map((b,j)=>j===i?{...band,...patch}:b)});
  return <fieldset key={i}><legend>EQ {i+1}</legend><select aria-label={tx('Type de filtre')+' '+(i+1)} value={band.type} onChange={e=>change({type:e.target.value as typeof band.type})}>{(['peak','lowShelf','highShelf'] as const).map((type,j)=><option key={type} value={type}>{tx(['Cloche','Plateau grave','Plateau aigu'][j]!)}</option>)}</select>
   {number('Fréquence (Hz)',band.frequencyHz,20,20000,1,n=>change({frequencyHz:n}))}
   {number('Gain (dB)',band.gainDb,-15,15,0.1,n=>change({gainDb:n}))}
   {number('Q',band.q,.3,10,.01,n=>change({q:n}))}</fieldset>;
 })}</fieldset>
 {(['compressor','gate'] as const).map(group=>{
  const block=p[group],comp=group==='compressor';
  const change=(patch:object)=>onChange({...p,[group]:{...block,...patch}});
  return <fieldset key={group} disabled={disabled}><legend>{tx(comp?'Compresseur':'Gate / expandeur')}</legend><label><input type="checkbox" checked={block.enabled} onChange={e=>change({enabled:e.target.checked})}/>{tx('Activé')}</label>
   <Numeric label="Seuil (dB)" value={block.thresholdDb} min={comp?-60:-80} max={0} step={.1} nullable set={n=>change({thresholdDb:n})}/>
   {number('Attaque (ms)',block.attackMs,.1,120,.1,n=>change({attackMs:n}))}
   {number('Relâchement (ms)',block.releaseMs,10,3000,1,n=>change({releaseMs:n}))}
   {comp?<><label>{tx('Ratio')} <select value={compressor.ratio} onChange={e=>change({ratio:Number(e.target.value)})}>{Array.from(new Set([1.1,1.3,1.5,2,2.5,3,4,5,7,10,20,compressor.ratio])).sort((a,b)=>a-b).map(r=><option key={r} value={r}>{r}:1</option>)}</select></label>
   {number('Gain de sortie (dB)',compressor.makeupDb,0,18,.1,n=>change({makeupDb:n}))}</>:<><label>{tx('Mode')} <select value={gate.mode} onChange={e=>change({mode:e.target.value})}><option value="gate">Gate</option><option value="expander">{tx('Expandeur')}</option></select></label>
   {number('Maintien (ms)',gate.holdMs,.02,2000,.01,n=>change({holdMs:n}))}
   {number('Atténuation (dB)',gate.rangeDb,3,60,.1,n=>change({rangeDb:n}))}</>}</fieldset>;
 })}
 {value&&<button type="button" disabled={disabled} onClick={()=>onChange(undefined)}>{tx('Revenir aux réglages de la fiche')}</button>}</>}</details>;
}
