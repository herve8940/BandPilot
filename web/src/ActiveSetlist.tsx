import {useEffect,useState} from 'react';
import {ArrowDown,ArrowUp,ListMusic,Music2,Trash2} from 'lucide-react';
import {tx} from './i18n';
import {deskApi} from './show/rehearsal-api';
import type {RehearsalStatus} from '../../shared/rehearsal-desk';

type Song = {id:string;title:string;artist:string;bpm:number|null;projectId?:string;fileKey?:string;projectFolder?:string};
type Entry = {song:Song;index:number};
type Props = {
  entries:Entry[];
  move:(from:number,to:number)=>void;
  remove:(index:number)=>void;
  rehearse?:(title:string,projectId?:string)=>void;
  checkProjects?:boolean;
};

export function ActiveSetlist({entries,move,remove,rehearse,checkProjects=false}:Props) {
  const [picked,setPicked]=useState<{id:string;index:number}|null>(null);
  const current=entries.find(e=>e.index===picked?.index&&e.song.id===picked.id)
    ?? entries.find(e=>e.song.id===picked?.id) ?? entries[0];
  const linked=entries.some(({song})=>song.projectId||song.fileKey);
  const [projects,setProjects]=useState<RehearsalStatus|null>(null);
  useEffect(()=>{
    if(!checkProjects||!linked){setProjects(null);return;}
    const abort=new AbortController();
    let timer:ReturnType<typeof setTimeout>;
    async function read(){
      try{
        const next=await deskApi<RehearsalStatus>('state?files=1',undefined,undefined,abort.signal);
        if(!abort.signal.aborted)setProjects(next);
      }catch{if(!abort.signal.aborted)setProjects(null);}
      finally{if(!abort.signal.aborted)timer=setTimeout(read,1500);}
    }
    void read();
    return ()=>{abort.abort();clearTimeout(timer);};
  },[checkProjects,linked]);
  const titleKey=(title:string)=>title.normalize('NFC').trim().toLowerCase();
  const ready=projects?.bridge==='ready';
  const tabs=ready?projects.tabs:[];
  const projectFor=(song:Song)=>tabs.find(t=>t.id===song.projectId&&(!song.fileKey||t.fileKey===song.fileKey))
    ?? tabs.find(t=>song.fileKey&&t.fileKey===song.fileKey);
  const folderFor=(song:Song)=>projectFor(song)?.projectFolder??song.projectFolder;
  const view=(song:Song)=>{
    const isLinked=!!(song.fileKey||song.projectId);
    const tab=projectFor(song);
    const peers=entries.filter(e=>e.song.id!==song.id&&titleKey(e.song.title)===titleKey(song.title));
    const folder=folderFor(song);
    const ordinal=entries.findIndex(e=>e.song.id===song.id)+1;
    const generic=tx('Version')+' '+ordinal;
    const version=peers.length ? !folder ? generic : peers.some(e=>folderFor(e.song)===folder) ? folder+' · '+generic : folder : undefined;
    const status=!isLinked?undefined:ready?(tab?undefined:tx('Onglet fermé')):tx('Statut REAPER indisponible');
    return {tab,version,status,disabled:isLinked&&!tab&&checkProjects};
  };
  const selection=current?view(current.song):undefined;
  const position=current ? entries.indexOf(current) : -1;
  const shift=(direction:-1|1)=>{
    const destination=entries[position+direction];
    if(!current||!destination)return;
    move(current.index,destination.index);
    setPicked({id:current.song.id,index:destination.index});
  };
  return <>
    <div className="panel-title"><div><b>{tx("Setlist active")}</b><small>{entries.length}{tx(" morceaux")}</small></div><ListMusic size={18}/></div>
    <div className="song-list setlist-tracks">{entries.map((entry,i)=>{const details=view(entry.song);return (
      <div className="setlist-row" key={entry.index}>
        <button type="button" className="setlist-pick" aria-pressed={entry===current} onClick={()=>setPicked({id:entry.song.id,index:entry.index})}>
          <span className="regie-track-number">{String(i+1).padStart(2,"0")}</span>
          <span className="setlist-track-title"><b>{entry.song.title}</b>{details.version&&<span>{details.version}</span>}{checkProjects&&details.status&&<span>{details.status}</span>}</span>{entry.song.bpm!=null&&<small>{entry.song.bpm} BPM</small>}
        </button>
      </div>);})}
      {!current&&<p>{tx("Ajoute des morceaux depuis le répertoire.")}</p>}
    </div>
    {current&&<div className="setlist-inspector">
      <div><strong>{current.song.title}</strong>{current.song.artist&&<small>{current.song.artist}</small>}</div>
      <div className="setlist-order">
        <button type="button" disabled={position===0} aria-label={tx("Monter")+" · "+current.song.title} title={tx("Monter")} onClick={()=>shift(-1)}><ArrowUp size={16}/></button>
        <button type="button" disabled={position===entries.length-1} aria-label={tx("Descendre")+" · "+current.song.title} title={tx("Descendre")} onClick={()=>shift(1)}><ArrowDown size={16}/></button>
        <button type="button" aria-label={tx("Retirer de la setlist")+" · "+current.song.title} title={tx("Retirer de la setlist")} onClick={()=>remove(current.index)}><Trash2 size={15}/></button>
      </div>
      {rehearse&&<button type="button" className="primary setlist-rehearse" disabled={selection?.disabled} onClick={()=>rehearse(current.song.title,selection?.tab?.id)}><Music2 size={16}/>{tx("Ouvrir en répétition")}</button>}
    </div>}
  </>;
}
