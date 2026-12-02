import {INSTRUMENT_CARDS} from './instrument-library.js';
import type {ChannelPreset,PresetSection} from './channel-preset.js';
import type {CoachSound} from './coach-sound.js';

export type RoomBand = {frequency:number; gain:number; band:number};
export type StripSource =
 | {kind:'factory';instrument:string;sound:CoachSound;variant?:string;room?:RoomBand;fine?:import('../src/processing.js').ProcessingInput}
 | {kind:'preset';preset:ChannelPreset};
export type RecipeRow = {name:string;channel:number;sections:PresetSection[];source:StripSource};
export type ChannelKit = {version:1;model:string;rows:RecipeRow[]};
export const DRUM_MIC_PRESETS = ['kick','snare','snare-bottom','tom1','tom2','tom3','hihat','overheads','overheads'];

export const FACTORY_KITS:{id:string;name:string;instruments:string[];suffixes?:Record<number,string>}[]=[
 {id:'drums',name:'Batterie · 9 micros',instruments:DRUM_MIC_PRESETS,suffixes:{7:' L',8:' R'}},
 {id:'guitars',name:'Guitares · acoustique, rythmique et solo',instruments:['acoustic-guitar','electric-rhythm','electric-solo']},
 {id:'acoustic-trio',name:'Trio acoustique · voix, guitare et contrebasse',instruments:['lead-rock','nylon-mic','upright-mic']},
 {id:'hand-percussion',name:'Percussions · cajón, conga, bongos et shaker',instruments:['cajon','conga','bongos','shaker']},
 {id:'horn-section',name:'Pupitre · trompette, saxophone et trombone',instruments:['trumpet','sax','trombone']},
 {id:'string-quartet',name:'Quatuor à cordes',instruments:['violin','violin','viola','cello'],suffixes:{0:' I',1:' II'}},
 {id:'compact-drums',name:'Batterie · grosse caisse, caisse claire et overhead',instruments:['kick','snare','overhead-full']},
];

export const ELEMENT_NAMES:Record<string,string>={
 'lead-rock':'Chant principal','backing-vocal':'Chœurs','electric-rhythm':'Guitare rythmique','electric-solo':'Guitare solo',
 'bass-di':'Basse DI',kick:'Grosse caisse',snare:'Caisse claire',toms:'Tom',overheads:'Overheads','drum-module':'Batterie électronique',
};

// These are suggested starting positions, not records of a specific session.
const dynamic='Micro dynamique cardioïde';
const condenser='Micro à condensateur cardioïde';
const line='Sortie ligne / DI';
const drum='Au-dessus de la peau, près du bord et orienté vers le centre. Écoute la résonance du fût.';
const amp='Près de la grille de l’ampli, entre le centre et le bord du haut-parleur.';
const vocal='Devant la bouche, avec une distance régulière. Oriente le rejet vers le retour.';
const stereo='Relie les sorties ligne aux entrées prévues. Vérifie les côtés gauche et droit.';
const tom=[dynamic,drum] as const;
export const PICKUP_NOTES:Record<string,readonly [string,string]>={
 ...Object.fromEntries(INSTRUMENT_CARDS.map(c=>[c.id,[c.mic,c.placement] as const])),
 'lead-rock':[dynamic,vocal],'backing-vocal':[dynamic,vocal],
 'electric-rhythm':[dynamic,amp],'electric-solo':[dynamic,amp],
 'acoustic-guitar':[condenser,'Vise la douzième frette et ajuste la distance selon le grave et la repisse.'],
 'bass-di':[line,'Branche la basse sur la DI. Vérifie le niveau sur les notes les plus fortes.'],
 kick:[dynamic,'Commence près de l’évent. Avance vers la batte pour entendre davantage l’attaque.'],
 snare:[dynamic,drum],'snare-bottom':[dynamic,'Sous le timbre, hors de portée du pied. Vérifie la polarité avec le micro du dessus.'],
 toms:tom,tom1:tom,tom2:tom,tom3:tom,
 hihat:[condenser,'Vise la cymbale supérieure en évitant le souffle du bord et la caisse claire.'],
 overheads:[condenser,'Place les micros au-dessus du kit. Vérifie l’image stéréo et la somme en mono.'],
 keys:[line,stereo],'drum-module':[line,stereo],'backing-track':[line,'Utilise le retour USB ou la sortie ligne du lecteur.'],
 cajon:[dynamic,'Essaie près de l’évent arrière, légèrement hors axe pour limiter le souffle.'],
 conga:[dynamic,drum],
 trumpet:[dynamic,'Commence à distance du pavillon, légèrement hors axe.'],
 sax:[condenser,'Vise entre le corps et le pavillon pour équilibrer les registres.'],
};
