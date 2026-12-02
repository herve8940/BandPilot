// Factory starting points. Levels, feedback measurements and monitor assignments belong to the session.
type Bell = readonly [hz:number, db:number, q:number];
type Compression = readonly [ratio:number, attackMs:number, releaseMs:number];
type InstrumentCard = {
 id:string; instrument:string; name:string; mic:string; placement:string; reason:string;
 hpfHz:number; bells:readonly Bell[]; compression?:Compression;
};
export const LIVE_MIC_GUIDE='https://www.shure.com/damfiles/default/global/documents/publications/en/performance-production/microphone_techniques_for_live_sound_reinforcement_english.pdf-3df433145fca686a736beeb5da588efa.pdf';
const dynamic='Micro dynamique cardioïde', condenser='Micro à condensateur cardioïde', line='Sortie ligne / DI';
const strings='Vise la table près du chevalet et ajuste l’angle pendant une phrase jouée.';
const plucked='Vise la jonction manche-caisse et écoute les attaques au médiator ou aux doigts.';
const reed='Vise entre le corps et le pavillon pour équilibrer les registres.';
const brass='Commence à distance du pavillon, légèrement hors axe.';
const drum='Au-dessus de la peau, près du bord et orienté vers le centre. Écoute la résonance du fût.';
const stereo='Relie les sorties ligne aux entrées prévues. Vérifie les côtés gauche et droit.';
const di='Utilise une entrée DI adaptée au capteur. Écoute les notes faibles et les accords forts.';
const amp='Près de la grille de l’ampli, entre le centre et le bord du haut-parleur.';
const ring='Laisse décroître les notes pour vérifier que la résonance reste audible.';
const attack='Écoute les frappes douces et fortes pour préserver leur contraste.';
const low='Vérifie la note la plus grave avec la basse et la grosse caisse.';
const diction='Écoute les consonnes et la fin des phrases à la distance de jeu.';
const harsh='Adoucis la projection en gardant l’articulation dans le groupe.';
const bow='Atténue le grain de l’archet si les notes fortes deviennent dures.';
const pick='Adoucis les attaques du capteur en gardant les notes distinctes.';
const texture='Dégage le bas-médium pour que les accords restent lisibles.';
const body='Garde le corps de la note et vérifie sa lisibilité avec le groupe.';
const air='Écoute les attaques brillantes avant de renforcer les aigus.';
function card(id:string,instrument:string,name:string,mic:string,placement:string,reason:string,hpfHz:number,bells:readonly Bell[],compression?:Compression):InstrumentCard{
 return {id,instrument,name,mic,placement,reason,hpfHz,bells,compression};
}

export const INSTRUMENT_CARDS:readonly InstrumentCard[]=[
 card('spoken-handheld','Voix','Parole · micro main',dynamic,'Devant la bouche, avec une distance régulière. Oriente le rejet vers le retour.',diction,85,[[200,-2,1],[2400,1.5,1]],[2.5,12,140]),
 card('headset-voice','Voix','Parole · micro serre-tête','Micro serre-tête','Place la capsule au coin de la bouche, hors du souffle direct.',diction,105,[[350,-1,1],[5500,-1.5,1.4]],[2,10,140]),
 card('choir-pair','Voix','Chorale · micro d’ensemble',condenser,'Face au groupe, écoute l’équilibre des pupitres depuis le micro.',body,70,[[320,-1,1]]),
 card('kick-out','Batterie','Grosse caisse · peau de résonance',dynamic,'Devant la peau de résonance, décale la capsule du souffle de l’évent.',low,30,[[170,-1.5,1.1],[360,-2,1.2]],[2,28,150]),
 card('ride','Batterie','Cymbale ride',condenser,'Vise entre la cloche et le bord, loin de la trajectoire de la baguette.',air,200,[[650,-1.5,1],[4200,-1,1.3]]),
 card('overhead-full','Batterie','Overhead · kit entier',condenser,'Place les micros au-dessus du kit. Vérifie l’image stéréo et la somme en mono.',body,45,[[280,-1.5,1],[4700,-1,1.1]]),
 card('brush-snare','Batterie','Caisse claire · balais',condenser,'Vise la zone balayée en laissant au musicien toute la surface de jeu.',attack,70,[[430,-1,1.1],[2300,1,1]]),
 card('bongos','Percussions','Bongos',dynamic,'Vise entre les deux peaux et écoute leur équilibre.',attack,95,[[550,-1.5,1.2],[2400,1,1]]),
 card('djembe','Percussions','Djembé',dynamic,drum,attack,50,[[310,-1.5,1.1],[2100,1,1]],[2,23,140]),
 card('shaker','Percussions','Shaker',condenser,'Place le micro en dehors du mouvement de la main.',air,220,[[6700,-1.5,1.1]]),
 card('tambourine','Percussions','Tambourin',condenser,'Place le micro en dehors du mouvement de la main.',air,160,[[4100,-2,1.1],[8200,-1,1]]),
 card('timbales','Percussions','Timbales latines',dynamic,'Vise entre les deux peaux et écoute leur équilibre.',attack,80,[[710,-2,1.3],[2600,1,1]]),
 card('vibraphone','Percussions','Vibraphone',condenser,'Place le micro au-dessus des lames et parcours toute la tessiture.',ring,60,[[320,-1,1],[3300,-1,1.2]]),
 card('steel-piezo','Guitare','Acoustique acier · DI piézo',line,di,pick,80,[[220,-1.5,1],[2500,-2.5,1.2]],[2,24,150]),
 card('nylon-mic','Guitare','Classique nylon · micro',condenser,plucked,body,65,[[190,-1.5,1],[1900,1,1]]),
 card('clean-combo','Guitare','Électrique · ampli clair',dynamic,amp,attack,75,[[240,-1.5,1],[2900,-1,1.2]],[2,28,150]),
 card('mandolin','Cordes pincées','Mandoline',condenser,plucked,air,110,[[950,-1,1],[3800,-1.5,1.2]]),
 card('banjo','Cordes pincées','Banjo',dynamic,'Vise la peau entre le chevalet et le bord, en gardant de la distance.',air,95,[[650,-1,1],[2900,-2,1.3]]),
 card('ukulele','Cordes pincées','Ukulélé',condenser,plucked,body,125,[[430,-1.5,1.1],[1800,1,1]]),
 card('bass-cab','Basse','Basse · baffle repris au micro',dynamic,amp,low,35,[[210,-2,1.2],[950,1,1]],[3,28,150]),
 card('fretless','Basse','Basse fretless · DI',line,di,body,32,[[240,-1,1],[780,1.5,1]],[2.5,30,180]),
 card('upright-mic','Basse','Contrebasse · micro',condenser,strings,low,30,[[170,-1.5,1.1],[850,1,1]]),
 card('upright-pickup','Basse','Contrebasse · capteur',line,di,pick,32,[[280,-1.5,1.2],[1350,-2,1.2]],[2,28,170]),
 card('piano-mic','Clavier','Piano acoustique · micro',condenser,'Vise les cordes en équilibrant graves et aigus. Vérifie le résultat en mono.',ring,32,[[250,-1.5,1],[2700,-1,1]]),
 card('electric-piano','Clavier','Piano électrique · ligne',line,stereo,texture,55,[[260,-2,1],[1700,1,1]],[2,30,190]),
 card('organ-line','Clavier','Orgue · ligne',line,stereo,body,40,[[380,-1.5,1],[2800,-1,1.2]]),
 card('synth-pad','Clavier','Synthé · nappe',line,stereo,texture,85,[[320,-2,1],[2000,-1,1]]),
 card('synth-bass','Clavier','Synthé · basse',line,stereo,low,25,[[150,-1.5,1],[700,1,1]]),
 card('trombone','Cuivres et vents','Trombone',dynamic,brass,harsh,55,[[280,-1,1],[2400,-1.5,1.1]]),
 card('tuba','Cuivres et vents','Tuba',dynamic,brass,low,30,[[185,-1.5,1],[680,1,1]]),
 card('flute','Cuivres et vents','Flûte traversière',condenser,'Vise entre l’embouchure et les premières clés, en dehors du jet d’air.',air,130,[[1100,-1,1],[3600,-1.5,1.2]]),
 card('clarinet','Cuivres et vents','Clarinette',condenser,reed,body,90,[[850,-1,1.1],[2600,-1.5,1.2]]),
 card('bari-sax','Cuivres et vents','Saxophone baryton',condenser,reed,body,45,[[270,-1.5,1],[1500,1,1]]),
 card('violin','Cordes frottées','Violon',condenser,strings,bow,100,[[450,-1,1],[3100,-1.5,1.2]]),
 card('viola','Cordes frottées','Alto · cordes',condenser,strings,bow,85,[[350,-1.5,1],[2700,-1,1.2]]),
 card('cello','Cordes frottées','Violoncelle',condenser,strings,ring,45,[[210,-1.5,1.1],[2000,-1,1.2]]),
 card('accordion','Anches libres','Accordéon · main droite',condenser,'Vise la grille mélodique et vérifie la distance sur le mouvement du soufflet.',harsh,85,[[680,-1,1],[2800,-1.5,1.2]]),
 card('accordion-bass','Anches libres','Accordéon · main gauche',dynamic,'Suis le côté basses et laisse le soufflet se déployer librement.',body,45,[[230,-2,1],[850,1,1]]),
 card('baritone-voice','Voix','Chant · voix grave',dynamic,'Devant la bouche, avec une distance régulière. Oriente le rejet vers le retour.',diction,65,[[180,-1.5,1.1],[2400,1,1]],[2,18,140]),
 card('kick-in','Batterie','Grosse caisse · frappe intérieure',dynamic,drum,attack,30,[[300,-2,1.2],[2800,1.5,1]]),
 card('bass-pick','Basse','Basse · médiator',line,di,attack,35,[[280,-1,1.2],[2100,-1.5,1.2]],[3,22,125]),
 card('twelve-string','Guitare','Guitare douze cordes',condenser,plucked,air,75,[[250,-1.5,1],[4400,-1,1.3]]),
 card('oboe','Cuivres et vents','Hautbois',condenser,reed,harsh,95,[[1800,-1.5,1.2]]),
 card('harp','Cordes pincées','Harpe',condenser,strings,ring,40,[[250,-1.5,1.1]]),
 card('harmonica','Anches libres','Harmonica acoustique',dynamic,'Vise les mains légèrement de côté et écoute aussi le jeu mains ouvertes.',harsh,110,[[1300,-1,1],[3200,-2,1.2]],[2,18,130]),
];
