import type {CoachSound} from '../shared/coach-sound.js';

import {INSTRUMENT_CARDS,LIVE_MIC_GUIDE} from '../shared/instrument-library.js';

export type ProcessingPreset = {
 id:string; instrument:string; name:string; description:string;
 hpfHz:number|null;
 eq:{frequencyHz:number;gainDb:number;q:number;type:"peak"|"lowShelf"|"highShelf"}[];
 compressor:{enabled:boolean;thresholdDb:number|null;ratio:number;attackMs:number;releaseMs:number;makeupDb:number;targetReductionDb:string};
 gate:{enabled:boolean;mode:"gate"|"expander";thresholdDb:number|null;attackMs:number;holdMs:number;releaseMs:number;rangeDb:number};
 advice:string; sources:string[];
};
const sos="https://www.soundonsound.com/techniques/mixing-essentials";
const shure="https://content.shure.com/story/livestream-audio-guide-shure/page/5";
const xr="https://www.manualslib.com/manual/1069916/Behringer-Xr18.html?page=26";
const band=(frequencyHz:number,gainDb:number,q=1,type:"peak"|"lowShelf"|"highShelf"="peak")=>({frequencyHz,gainDb,q,type});
const comp=(ratio:number,attackMs:number,releaseMs:number,targetReductionDb:string)=>({enabled:true,thresholdDb:null,ratio,attackMs,releaseMs,makeupDb:0,targetReductionDb});
const gate=(enabled:boolean,mode:"gate"|"expander",attackMs:number,holdMs:number,releaseMs:number,rangeDb:number)=>({enabled,mode,thresholdDb:null,attackMs,holdMs,releaseMs,rangeDb});
function acousticPreset(id:string,instrument:string,name:string,description:string,hpfHz:number,cutHz:number,presenceHz:number):ProcessingPreset {
 return {id,instrument,name,description,hpfHz,eq:[band(cutHz,-1.5),band(presenceHz,1),band(4500,0),band(9000,0)],
  compressor:comp(2,20,150,"1–3 dB"),gate:gate(false,"expander",5,80,180,9),
  advice:'Compare les attaques douces et fortes avant de régler le seuil.',sources:[shure,xr]};
}
function instrumentPreset(card:typeof INSTRUMENT_CARDS[number]):ProcessingPreset {
 const eq=card.bells.map(([hz,db,q])=>band(hz,db,q));
 const neutralHz=[100,500,5000,10000];
 while(eq.length<4)eq.push(band(neutralHz[eq.length]!,0));
 return {id:card.id,instrument:card.instrument,name:card.name,description:card.reason,hpfHz:card.hpfHz,eq,
  compressor:card.compression?comp(...card.compression,'1–3 dB'):{...comp(2,20,160,'aucune'),enabled:false},
  gate:gate(false,'expander',5,80,180,9),advice:'',sources:[LIVE_MIC_GUIDE]};
}
export const PROCESSING_PRESETS:ProcessingPreset[]=[
 {id:"lead-rock",instrument:"Voix",name:"Chant rock — intelligibilité",description:"Nettoyer les graves et faire ressortir les paroles.",hpfHz:100,eq:[band(250,-3,1.2),band(1100,-1,1.3),band(3200,2,1),band(9000,1.5,.8,"highShelf")],compressor:comp(3,12,100,"3–6 dB"),gate:gate(false,"expander",5,80,180,12),advice:"Régler le seuil du compresseur à l'oreille pour 3–6 dB de réduction sur les passages forts. Ne pas activer le gate sans écouter les fins de mots.",sources:[sos,shure,xr]},
 {id:"backing-vocal",instrument:"Voix",name:"Chœurs — doux",description:"Compacter les chœurs sans écraser leur naturel.",hpfHz:120,eq:[band(280,-2.5,1),band(950,-1,1),band(2800,1.5,1),band(8500,1,.8,"highShelf")],compressor:comp(2.5,15,130,"2–4 dB"),gate:gate(false,"expander",5,90,200,10),advice:"Adapter le coupe-bas à la tessiture. Éviter le gate sur les harmonies tenues.",sources:[sos,shure]},
 {id:"electric-rhythm",instrument:"Guitare",name:"Guitare électrique — rythmique",description:"Éliminer le bas brouillon et préserver l'attaque.",hpfHz:85,eq:[band(220,-3,1),band(1200,1.5,1),band(3500,1,1.2),band(7500,-2,.8,"highShelf")],compressor:comp(2,25,120,"0–3 dB"),gate:gate(false,"expander",4,90,180,12),advice:"La saturation compresse déjà fortement le signal ; essayer d'abord sans compresseur ni gate.",sources:[sos,xr]},
 {id:"electric-solo",instrument:"Guitare",name:"Guitare électrique — solo",description:"Présence médium pour ressortir sans monter excessivement le volume.",hpfHz:85,eq:[band(240,-2,1),band(1600,2.5,1),band(3000,1.5,1),band(8000,-1.5,.8,"highShelf")],compressor:comp(2.5,20,150,"2–4 dB"),gate:gate(false,"expander",4,90,190,10),advice:"Contrôler le son au sein du groupe. Un boost médium peut être préférable à un gros boost de fader.",sources:[sos]},
 {id:"acoustic-guitar",instrument:"Guitare",name:"Guitare acoustique",description:"Réduire les résonances et gagner en clarté.",hpfHz:100,eq:[band(180,-2,1),band(300,-2,1),band(3200,2,1),band(10000,1,.8,"highShelf")],compressor:comp(2.5,20,130,"2–4 dB"),gate:gate(false,"expander",5,100,200,10),advice:"Vérifier les larsens et la sensibilité du micro ou de la DI.",sources:[sos]},
 {id:"bass-di",instrument:"Basse",name:"Basse — DI rock",description:"Grave solide, bas-médium propre et articulation.",hpfHz:40,eq:[band(80,1.5,1),band(280,-2.5,1),band(1100,2,1),band(3500,-1,1)],compressor:comp(4,25,130,"3–6 dB"),gate:gate(false,"expander",8,100,220,10),advice:"Ajuster le seuil après gain staging. Le gate risque de couper les notes longues.",sources:[sos,xr]},
 {id:"kick",instrument:"Batterie",name:"Kick — rock punchy",description:"Poids, réduction du carton et attaque de la batte.",hpfHz:35,eq:[band(80,2.5,1),band(250,-4,1.2),band(3500,3,1.2),band(7000,-1,1)],compressor:comp(4,12,90,"3–6 dB"),gate:gate(true,"gate",2,50,120,18),advice:"Seuil gate à régler juste sous les frappes les plus faibles ; ne jamais déduire un seuil dBFS sans mesurer le signal.",sources:[sos,xr]},
 {id:"snare",instrument:"Batterie",name:"Caisse claire — rock",description:"Corps et claquant sans trop de repisse.",hpfHz:90,eq:[band(180,2,1),band(400,-3,1.2),band(2500,2.5,1),band(8000,1,.8,"highShelf")],compressor:comp(4,10,100,"3–6 dB"),gate:gate(true,"expander",3,70,180,14),advice:"Vérifier que le gate ne coupe pas les ghost notes ; utiliser un expander doux si nécessaire.",sources:[sos,xr]},
 {id:"toms",instrument:"Batterie",name:"Toms — naturel",description:"Conserver la résonance du fût et limiter la repisse.",hpfHz:55,eq:[band(120,2,1),band(350,-3,1.2),band(3500,2,1),band(7000,-1,1)],compressor:comp(3,15,140,"2–4 dB"),gate:gate(true,"expander",3,110,260,16),advice:"Adapter HPF au diamètre du tom ; hold/release assez longs pour ne pas tronquer la résonance.",sources:[sos,xr]},
 {id:"tom1",instrument:"Batterie",name:"Tom 1 (aigu)",description:"Attaque et rondeur du petit tom, sans carton.",hpfHz:80,eq:[band(160,2,1.2),band(420,-3.5,1.4),band(4000,2.5,1.2),band(8500,-1.5,.8,"highShelf")],compressor:comp(3,15,140,"2–4 dB"),gate:gate(true,"gate",2,120,280,18),advice:"Hold et release longs pour garder la résonance ; seuil juste sous les frappes les plus douces.",sources:[sos,xr]},
 {id:"tom2",instrument:"Batterie",name:"Tom 2 (medium)",description:"Corps du tom medium et attaque.",hpfHz:65,eq:[band(120,2.5,1.2),band(380,-3.5,1.4),band(3600,2.5,1.2),band(8000,-1.5,.8,"highShelf")],compressor:comp(3,15,150,"2–4 dB"),gate:gate(true,"gate",2,130,320,18),advice:"Même logique que le tom 1, avec un peu plus de grave.",sources:[sos,xr]},
 {id:"tom3",instrument:"Batterie",name:"Tom 3 (basse / floor)",description:"Profondeur du tom basse sans gronder.",hpfHz:45,eq:[band(90,3,1.2),band(320,-4,1.4),band(3200,2.5,1.2),band(7500,-1.5,.8,"highShelf")],compressor:comp(3,15,180,"2–4 dB"),gate:gate(true,"gate",2,150,400,18),advice:"Le floor tom sonne longtemps : release long pour ne pas couper la note.",sources:[sos,xr]},
 {id:"hihat",instrument:"Batterie",name:"Charleston",description:"Limiter les graves et la dureté.",hpfHz:300,eq:[band(550,-2,1),band(3500,-2,1.2),band(9000,1,.8,"highShelf"),band(13000,0,1)],compressor:comp(1.5,20,120,"0–2 dB"),gate:gate(false,"expander",4,70,180,10),advice:"Compresseur souvent inutile ; attention à la repisse de caisse claire.",sources:[sos]},
 {id:"overheads",instrument:"Batterie",name:"Overheads — cymbales",description:"Aérer les cymbales sans agressivité.",hpfHz:180,eq:[band(400,-1.5,1),band(3200,-1.5,1),band(7000,1,.9),band(11000,1,.8,"highShelf")],compressor:comp(2,25,180,"0–3 dB"),gate:gate(false,"expander",4,100,220,10),advice:"Si les overheads doivent restituer toute la batterie, descendre le HPF ; vérifier la phase et les micros.",sources:[sos]},
 {id:"keys",instrument:"Clavier",name:"Clavier / piano",description:"Créer de la place pour voix et guitare.",hpfHz:80,eq:[band(220,-2,1),band(650,-1.5,1),band(2800,1.5,1),band(9000,1,.8,"highShelf")],compressor:comp(2,20,160,"1–3 dB"),gate:gate(false,"expander",5,100,200,10),advice:"Sur clavier stéréo, appliquer les mêmes réglages aux deux côtés. Adapter au son utilisé.",sources:[sos,xr]},
 {id:"backing-track",instrument:"Ordinateur",name:"Backing track",description:"Son déjà mixé venant de l'ordinateur, laissé tel quel.",hpfHz:null,eq:[band(100,0,1),band(500,0,1),band(2000,0,1),band(8000,0,1)],compressor:{...comp(2,20,200,"aucune"),enabled:false},gate:gate(false,"gate",1,50,200,20),advice:"Règle son volume dans le logiciel qui le joue ou avec le fader du canal.",sources:[xr]},
 {id:"drum-module",instrument:"Batterie",name:"Batterie électronique TD-27",description:"Traitement léger d'un kit déjà traité par son module.",hpfHz:35,eq:[band(250,-1,1),band(1000,0,1),band(3500,0,1),band(9000,0,1)],compressor:{...comp(2,20,130,"0–2 dB"),enabled:false},gate:gate(false,"expander",5,90,180,10),advice:"Commencer sans compression ni gate sur la XR18 : le TD-27 peut déjà appliquer EQ et dynamique. Adapter aux sorties séparées ou stéréo.",sources:[sos,xr]},
 acousticPreset('snare-bottom','Batterie','Timbre de caisse claire','Faire ressortir le timbre sous la caisse claire.',130,400,3200),
 acousticPreset('cajon','Percussions','Cajón','Séparer la frappe grave et le claqué.',45,280,2500),
 acousticPreset('conga','Percussions','Conga','Conserver la note du fût et les attaques de la main.',65,300,2200),
 acousticPreset('trumpet','Cuivres et vents','Trompette','Préserver les attaques en adoucissant la projection.',100,3000,1400),
 acousticPreset('sax','Cuivres et vents','Saxophone','Garder le corps de la note et la lisibilité du phrasé.',75,450,1800),
 ...INSTRUMENT_CARDS.map(instrumentPreset),
];
export const PROCESSING_SOURCES=[{name:"Sound On Sound — Mixing Essentials",url:sos},{name:"Shure — Audio settings (compression et gate)",url:shure},{name:"Behringer — Manuel X AIR XR18",url:xr}];

/** Separate from the rock catalog: selecting a sound never mutates shared presets. */
export function coachProcessingPreset(id:string,sound:CoachSound='live-rock'):ProcessingPreset{
 const base=PROCESSING_PRESETS.find(p=>p.id===id);
 if(!base)throw Error('Preset inconnu');
 const p=structuredClone(base);
 if(sound==='live-rock')return p;
 p.description='Point de départ naturel : conserver les attaques et la lisibilité.';
 p.eq=p.eq.map(b=>({...b,gainDb:0}));
 p.compressor.makeupDb=0;
 // A loud peak minus a constant is not a measurement of the softest note.
 // Prepare gentle timing/range, but leave activation to a verified gate trial.
 p.gate={...p.gate,enabled:false,mode:'expander',rangeDb:9};
 p.advice='EQ neutre hors coupe-bas. Ajuste le seuil du compresseur en observant sa réduction et en écoutant le groupe.';
 switch(id){
  case 'lead-rock': p.compressor=comp(3,12,130,'2–4 dB');p.gate.rangeDb=6;break;
  case 'backing-vocal': p.compressor=comp(2,15,150,'1–3 dB');p.gate.rangeDb=6;break;
  case 'bass-di': p.compressor=comp(3,25,130,'3–4 dB');break;
  case 'kick': p.compressor=comp(3,12,110,'2–3 dB');break;
  case 'snare': p.hpfHz=85;p.compressor=comp(3,12,130,'2–4 dB');p.gate.rangeDb=6;break;
  case 'toms':case 'tom1':case 'tom2':case 'tom3':
   p.compressor={...p.compressor,ratio:2,targetReductionDb:'0–3 dB'};
   break;
  case 'overheads':case 'hihat':case 'electric-rhythm':case 'electric-solo':
   p.compressor.enabled=false;p.compressor.targetReductionDb='aucune';break;
  case 'acoustic-guitar':case 'keys': p.compressor={...p.compressor,ratio:2,targetReductionDb:'1–3 dB'};break;
 }
 if(['kick','snare','toms','tom1','tom2','tom3'].includes(id))p.advice+=' Le gate reste désactivé. Vérifie un repos et une note faible dans l’Atelier avant de proposer un expandeur.';
 if(['overheads','hihat','electric-rhythm','electric-solo'].includes(id))p.advice='Commence sans compression ni gate. Ajuste le coupe-bas et le niveau envoyé dans chaque retour, puis écoute.';
 return p;
}
