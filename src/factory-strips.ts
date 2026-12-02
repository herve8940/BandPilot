import {COACH_SOUNDS,type CoachSound} from '../shared/coach-sound.js';
import {INSTRUMENT_CARDS} from '../shared/instrument-library.js';
import {coachProcessingPreset} from './coach-presets.js';

type Style={
 id:string;instrument:string;label:string;reason:string;hpfHz:number;
 bells:[hz:number,db:number,q:number][];compression?:[ratio:number,attackMs:number,releaseMs:number];
};
export const STRIP_STYLES:Style[]=[
 {id:'brush-jazz',instrument:'kick',label:'Jazz · peau ouverte',reason:'Laisse entendre la note de la peau entre deux coups de batte.',hpfHz:30,bells:[[240,-1,1],[3000,-1,1]]},
 {id:'ghost-notes',instrument:'snare',label:'Funk · notes fantômes',reason:'Écoute les coups fantômes entre les accents pour régler la dynamique.',hpfHz:80,bells:[[390,-1.5,1.2],[2200,1,1]],compression:[2,22,110]},
 {id:'slap',instrument:'bass-di',label:'Slap · attaques rondes',reason:'Atténue le claquement de corde et compare les notes frappées et tirées.',hpfHz:32,bells:[[320,-1.5,1],[3400,-2,1.2]],compression:[3,12,110]},
 {id:'intimate',instrument:'lead-rock',label:'Ballade · voix proche',reason:'Équilibre l’effet de proximité sur une phrase chantée doucement.',hpfHz:75,bells:[[185,-1.5,1],[2200,1,1]],compression:[2,20,170]},
 {id:'solo-nylon',instrument:'nylon-mic',label:'Classique · guitare seule',reason:'Vérifie le grave de la corde de mi et laisse résonner les accords.',hpfHz:50,bells:[[190,-1,1]]},
 {id:'soul-keys',instrument:'electric-piano',label:'Soul · accords rythmiques',reason:'Garde l’attaque des accords courts au milieu de la section rythmique.',hpfHz:70,bells:[[270,-2,1],[1500,1.5,1]],compression:[2,25,120]},
 {id:'solo-piano',instrument:'piano-mic',label:'Piano solo',reason:'Écoute la pédale et le dernier accord jusque dans le silence.',hpfHz:25,bells:[[240,-.5,1]]},
 {id:'pizzicato',instrument:'cello',label:'Pizzicato',reason:'Préserve le début de la note pincée et écoute son extinction.',hpfHz:40,bells:[[220,-1,1],[1150,1.5,1]],compression:[2,30,160]},
];
const newSources=new Set(INSTRUMENT_CARDS.map(c=>c.id));
export function factoryStyles(id:string){
 return [...COACH_SOUNDS.map(s=>({id:s.id,label:s.id==='live-rock'&&newSources.has(id)?'Prise instrument':s.label})),
  ...STRIP_STYLES.filter(s=>s.instrument===id).map(({id,label})=>({id,label}))];
}
export function factoryStripPreset(id:string,sound:CoachSound,variant?:string){
 const p=coachProcessingPreset(id,sound);
 if(variant===undefined){
  if(sound==='natural'&&!p.compressor.enabled&&newSources.has(id))p.advice='Commence sans compression ni gate. Ajuste le coupe-bas et le niveau envoyé dans chaque retour, puis écoute.';
  return p;
 }
 const style=STRIP_STYLES.find(s=>s.id===variant&&s.instrument===id);
 if(!style||sound!=='live-rock')throw Error('Style incompatible avec cet élément.');
 p.description=style.reason;p.advice='';p.hpfHz=style.hpfHz;
 p.eq=p.eq.map((b,i)=>{
  const bell=style.bells[i];
  return bell?{frequencyHz:bell[0],gainDb:bell[1],q:bell[2],type:'peak'}:{...b,gainDb:0};
 });
 p.gate.enabled=false;
 p.compressor.enabled=!!style.compression;
 if(style.compression){
  const [ratio,attackMs,releaseMs]=style.compression;
  Object.assign(p.compressor,{ratio,attackMs,releaseMs,targetReductionDb:'1–3 dB'});
 }else p.compressor.targetReductionDb='aucune';
 return p;
}
