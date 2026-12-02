import {useState,type FormEvent} from 'react';
import {X32_ASSIGN_SOURCES,X32_MATRIX_SOURCES} from '../../shared/x32-routing';
import {tx} from './i18n';
import {faderToDb,formatDb} from './xairMath';
import type {Values} from './xair/controls';

export function X32Routes({prefix,source,values,writable,confirmed}:{prefix:string;source:string;values:Values;writable:boolean;confirmed:(changes:Record<string,number>,question:string)=>Promise<boolean>}){
 const [pending,setPending]=useState(false);
 const matrices=X32_MATRIX_SOURCES.includes(prefix),assign=X32_ASSIGN_SOURCES.includes(prefix);
 if(!matrices&&!assign)return null;
 const busy=pending||!writable;
 async function change(address:string,value:number,target:string){
  if(busy||typeof values[address]!=='number')return;
  setPending(true);
  try{await confirmed({[address]:value},tx('Confirmer la modification de cet envoi ?')+' '+source+' → '+target);}
  finally{setPending(false);}
 }
 function level(event:FormEvent<HTMLFormElement>,address:string,target:string){
  event.preventDefault();
  const field=new FormData(event.currentTarget).get('level');
  if(typeof field!=='string'||!field.trim())return;
  const db=Number(field);
  if(!Number.isFinite(db)||db< -90||db>10)return;
  void change(address,db,target);
 }
 const wait=tx('En attente d’une valeur de la console');
 function row(target:string,onAddress:string,levelAddress?:string){
  const on=values[onAddress],current=levelAddress===undefined?undefined:values[levelAddress];
  return <div key={onAddress} className="x32-matrix-row">
   <strong>{target}</strong>
   <button type="button" disabled={busy||typeof on!=='number'} aria-pressed={on===1} aria-label={target+' · '+tx('Envoi activé')} onClick={()=>void change(onAddress,on===1?0:1,target)}>{tx(on===1?'Activé':'Coupé')}</button>
   {typeof on!=='number'&&<small>{wait}</small>}
   {levelAddress&&(typeof current==='number'?<form onSubmit={event=>level(event,levelAddress,target)}>
    <label>{tx('Niveau')} <input key={current} name="level" type="number" step="0.5" min="-90" max="10" required disabled={busy} aria-label={target+' · '+tx('Niveau (dB)')} defaultValue={Math.max(-90,Math.round(faderToDb(current)*2)/2)}/></label>
    <output>{formatDb(faderToDb(current))} dB</output>
    <button type="submit" disabled={busy}>{tx('Appliquer')}</button>
   </form>:typeof on==='number'&&<small>{wait}</small>)}
  </div>;
 }
 return <details className="x32-routes">
  <summary>{tx('Routage interne')}</summary>
  <p>{tx('Ces envois ne modifient pas le câblage des sorties ni les préamplis.')}</p>
  {assign&&row(tx('Main stéréo'),prefix+'/mix/lr')}
  {assign&&row(tx('Main mono'),prefix+'/mix/mono',prefix+'/mix/mlevel')}
  {matrices&&Array.from({length:6},(_,i)=>row(tx('Matrice')+' '+(i+1),prefix+'/mix/0'+(i+1)+'/on',prefix+'/mix/0'+(i+1)+'/level'))}
 </details>;
}
