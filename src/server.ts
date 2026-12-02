import {WirelessMonitor} from './wireless.js';
import {LiveGain} from './live-gain.js';
import {MonitorRingOut} from './monitor-ring-out.js';
import {previewMeasuredChannelNotch} from './channel-notch.js';
import {sendWebAsset} from './web-asset.js';
import {serveSongPdf} from './song-pdf.js';
import {previewRoomEq,UnchangedGain} from './mix-preparation.js';
import {busLinkAddress} from '../shared/monitor-pairs.js';
import {ExpertViewLink} from './expert-view-link.js';
import {EqRta,type RtaTarget} from './eq-rta.js';
import {AdjustmentGroups} from './adjustment-groups.js';
import {diagnosticEvents,sanitizeDiagnostic} from '../shared/diagnostic-report.js';
import {nativeAccess} from './native-access.js';
import {AndroidUpdates} from './android-update-manager.js';
import {patchSignature,personalPatch} from '../shared/tech-rider.js';
import {languageOrFrench} from '../shared/languages.js';
import {MIXER_MODELS} from '../shared/mixer-models.js';
import {readFileSync,writeFileSync} from 'node:fs';
import {Workshop} from './workshop.js';
import type {GateReference} from '../shared/workshop-envelope.js';
import {AmbienceConflict,VocalFx} from './vocal-fx.js';
import {Analyzer,familyFromName,type Instrument} from './analysis.js';
import {ReaperLink,planSession,createSession,openInReaper,defaultSessionsFolder,freeHours,presenceCommands} from './reaper.js';
import {ReaperBridge,BRIDGE_VERSION} from './reaper-bridge.js';
import {wavPeaks} from './peaks.js';
import {source as coachSource} from './sound-coach.js';
import {MixerSync} from './mixer-sync.js';
import {DiagnosticLog,setDiagnosticLogger,diagnostic} from './diagnostics.js';
import {SoundCoach,identifySymptom,validateProfile,suggestMusicians} from "./sound-coach.js";
import {askConnectedCoach} from "./coach-ai.js";
import {PARAMETERS,fromWire,type Value} from "./parameters.js";
import {processingCommands} from "./processing-osc.js";
import {homedir} from 'node:os';
import http from "node:http";
import https from "node:https";
import { readFile, rm, stat } from "node:fs/promises";
import { resolve, sep } from "node:path";
import { WebSocketServer, WebSocket } from "ws";
import {discoverXR18} from "./discovery.js";
import {EarsShare} from "./ears.js";
import {RehearsalDesk} from "./rehearsal-desk.js";
import {concertCheck} from "./concert-check.js";
import {CONCERT_CHECK_ROUTE} from "../shared/concert-check.js";
import {blankSceneValues,BLANK_SCENE_TEXT} from "./blank-scene.js";
import {ConnectionManager,loadConnection} from "./connection.js";
import {dirname,join} from "node:path";
import { XR18 } from "./xr18.js";
import { ProcessingStore } from "./processing.js";
import { StudioDatabase } from "./database.js";
import { Access, permitted, sameOrigin, liveControlPermitted } from "./access.js";
import { LibraryStore } from "./library-store.js";
import { ShowControl } from "./show-control.js";
import { StudioApi, body } from "./studio-api.js";
const database = new StudioDatabase();
const processing = new ProcessingStore();
const dbPath=process.env.XR18_DB_PATH??"data/xr18-studio.db";
const diagnostics=new DiagnosticLog(join(dirname(dbPath),'logs','xr18-studio.log'));
setDiagnosticLogger(diagnostics);
// Remove the retired counter's local identifier when an existing installation upgrades.
for (const name of ['usage-stats.json', 'usage-stats.json.tmp']) {
 await rm(join(dirname(dbPath), name), {force: true}).catch(() => diagnostic('legacy_counter_cleanup_failed'));
}
function diagnosticLog(){
 let native='';if(process.env.BANDPILOT_ANDROID==='1')for(const name of ['android.log.1','android.log'])try{native+=readFileSync(join(dirname(dbPath),'logs',name),'utf8');}catch{}
 return [...diagnostics.read().split('\n'),...native.split('\n')].filter(Boolean).sort((a,b)=>{try{return String(JSON.parse(a).time).localeCompare(String(JSON.parse(b).time));}catch{return 0;}}).join('\n');
}
// Version shown in Réglages and written in the diagnostic log (set by the desktop app, else package.json).
const APP_VERSION=process.env.XR18_APP_VERSION??(()=>{try{return JSON.parse(readFileSync(new URL('../../package.json',import.meta.url),'utf8')).version as string;}catch{return 'source';}})();
const APP_BUILD=process.env.XR18_APP_BUILD??'source';
const androidUpdates=process.env.BANDPILOT_ANDROID==='1'?new AndroidUpdates(join(dirname(dbPath),'updates'),APP_VERSION):undefined;
diagnostic('startup',{build:APP_BUILD,version:APP_VERSION,platform:process.platform,arch:process.arch,node:process.version});
const configPath=process.env.XR18_CONNECTION_PATH??join(dirname(dbPath),'connection.json');
let config=await loadConnection(configPath,{mode:process.env.XR18_MODE==='real'?'real':'simulation',host:process.env.XR18_HOST??'192.168.1.1',port:Number(process.env.XR18_PORT??10024),enableWrites:process.env.XR18_ENABLE_WRITES==='true'});
if(config.mode==='real'){const devices=await discoverXR18(1500,[config.host],config.port).catch(()=>[]);const found=devices.find(d=>d.host===config.host);config=found?{...config,model:found.model}:{...config,enableWrites:false};}
const xr18 = new XR18(config);
type DynamicsFrame={gate:number[];comp:number[];bus:number[];lr:number;at:number};
let dynamicsFrame:DynamicsFrame|null=null;
xr18.on('dynamics',(frame:DynamicsFrame)=>{dynamicsFrame=frame;});
xr18.on('reset',()=>{dynamicsFrame=null;});
const connection=new ConnectionManager(xr18,configPath,config);
let discoveryPending:ReturnType<typeof discoverXR18>|undefined;
const access=new Access(dbPath), library=new LibraryStore(dbPath);
const adjustmentGroups=new AdjustmentGroups(dbPath);
const show=new ShowControl(xr18,processing,library);
const mixerSync=new MixerSync(xr18,show.console,library);
const coach=new SoundCoach(xr18,show.console,library);
const vocalFx=new VocalFx(xr18,library,()=>coach.profile());
let aiRequestAt=0;
// Live analysis: instruments named on the console, family from the coach when it knows the source.
const instruments=():Instrument[]=>{
 const v=xr18.parameterState(),profile=coach.profile(),out:Instrument[]=[];
 for(let c=1;c<=xr18.model().channels;c++){
  const input=profile.inputs.find(i=>i.channel===c),name=String(v[`/ch/${String(c).padStart(2,'0')}/config/name`]?.value??'').trim()||input?.name||'';
  if(!name&&!input)continue;
  let family=null;try{family=input?coachSource(input.source).family:null;}catch{family=null;}
  out.push({channel:c,name:name||`Canal ${c}`,family:family??familyFromName(name),source:input?.source});
 }
 return out;
};
const analyzer=new Analyzer(xr18,instruments,()=>Object.fromEntries(Object.entries(coach.profile().tech?.monitors??{}).map(([bus,m])=>[Number(bus),m.kind])));
const eqRta=new EqRta(xr18,()=>analyzer.isActive());
const monitorPass=new MonitorRingOut(xr18,show.console,library,eqRta);
const bridge=new ReaperBridge();
const reaper=new ReaperLink({transport:()=>bridge.transport(),actions:ids=>bridge.actions(ids)});
const workshop=new Workshop(xr18,bridge,library,resolve(dirname(dbPath),'workshops'));
const SONG_TAIL_S=8;
/** Reads the console fresh: a session built on stale routing would record the wrong inputs. */
let planCache:{at:number;connection:number;plan:Awaited<ReturnType<typeof reaperPlan>>}|undefined;
/** Reading the whole console takes seconds: screens reuse a recent read, a new session always reads again. */
let readingPlan:{connection:number;read:ReturnType<typeof reaperPlan>}|undefined;
async function recentPlan(){
 const connection=xr18.connectionId();
 if(planCache?.connection===connection&&Date.now()-planCache.at<=60000)return structuredClone(planCache.plan);
 if(readingPlan?.connection!==connection)readingPlan={connection,read:reaperPlan()};
 const pending=readingPlan;
 try{
  const plan=await pending.read;
  if(xr18.connectionId()!==connection)throw Error('Connexion modifiée');
  planCache={connection,at:Date.now(),plan};
  return structuredClone(plan);
 }finally{if(readingPlan===pending)readingPlan=undefined;}
}
async function reaperPlan(){
 if(xr18.model().usbRecorder!=='interface')throw Error(xr18.model().usbChannels===0?'Ce modèle enregistre en stéréo sur clé USB ; pas d’interface USB multipiste vers REAPER.':'La carte audio X32 et son routage doivent être validés avant de préparer une session multipiste.');
 const simulation=xr18.mode==='simulation';let sampleRate:number|null=simulation?48000:null,usbMode:'18x18'|'2x2'|null=null;
 if(!simulation){
  for(const prefix of ['/routing/usb','/config/chlink','/rtn/aux/config','/rtn/aux/mix'])await xr18.refreshParameters(prefix);
  for(let c=1;c<=16;c++)for(const part of ['config','mix','preamp'])await xr18.refreshParameters(`/ch/${String(c).padStart(2,'0')}/${part}`);
  try{const v=(await xr18.query('/-prefs/clockrate')).args[0];sampleRate=v===0||/^48/.test(String(v))?48000:v===1||/^44/.test(String(v))?44100:null;}catch{/* warned in the plan */}
  try{const v=(await xr18.query('/-prefs/usbifcmode')).args[0];usbMode=v===0||String(v)==='18x18'?'18x18':v===1||String(v)==='2x2'?'2x2':null;}catch{/* warned in the plan */}
 }
 // The simulator has no real USB routing: its default values would all point to channel 1.
 const state=xr18.parameterState(),values=Object.fromEntries(Object.entries(state).filter(([a])=>!simulation||!a.startsWith('/routing/usb/')).map(([a,v])=>[a,v.value]));
 return {...planSession({values,instruments:instruments(),sampleRate,usbMode,simulation}),usbMode};
}
// Rehearsal mode survives a restart: the Main must not come back on by surprise.
const rehearsalPath=join(dirname(configPath),'rehearsal.json');
try{xr18.setRehearsal(JSON.parse(readFileSync(rehearsalPath,'utf8')).on===true);}catch{/* first start: off */}
const wireless=new WirelessMonitor(xr18,library);
const liveGain=new LiveGain(xr18,show.console);
const expertViewLink=new ExpertViewLink();
const studioApi=new StudioApi(xr18,access,library,show,()=>patchSignature(coach.profile()));
const rehearsalDesk=new RehearsalDesk(bridge,()=>workshop.blocksRecording(),async()=>{
 if(xr18.model().usbRecorder!=='interface')return [];
 const plan=await recentPlan();
 return plan.tracks.filter(t=>t.selected).map(({usb,name,stereo})=>({usb,name,stereo,available:plan.usbMode!=='2x2'||usb+Number(stereo)<=2}));
});
// Musicians' monitor mixes on the local network (QR links). Off until started from the app.
const ears=new EarsShare(dbPath,xr18,()=>process.env.XR18_WEB_DIST,()=>studioApi.busy?'Une opération est en cours sur l’ordinateur, réessaie dans un instant':null,undefined,(bus,name,stereo)=>personalPatch(coach.profile(),bus,name,stereo),androidUpdates?undefined:rehearsalDesk);
const listenHost=process.env.XR18_HTTP_HOST??'127.0.0.1';
const tls=process.env.XR18_TLS_CERT&&process.env.XR18_TLS_KEY?{cert:await readFile(process.env.XR18_TLS_CERT),key:await readFile(process.env.XR18_TLS_KEY)}:undefined;
if(!['127.0.0.1','localhost'].includes(listenHost)&&(!tls||!access.enabled()))throw Error('Accès réseau : HTTPS et comptes configurés requis.');
const handler: http.RequestListener = async (req, res) => {
  let ownsWriteLock=false;
  try {
  if(!nativeAccess(req)){res.writeHead(403);res.end(JSON.stringify({error:'Application locale requise'}));return;}
  const path = new URL(req.url ?? "/", "http://localhost").pathname;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  if(!sameOrigin(req)){res.writeHead(403);res.end(JSON.stringify({error:"Origine refusée"}));return;}
  if(process.env.BANDPILOT_ANDROID==='1'&&path==='/api/android/suspend'&&req.method==='POST'){
   await connection.suspend();res.end(JSON.stringify({ok:true}));return;
  }
  if(process.env.BANDPILOT_ANDROID==='1'&&/^\/api\/(?:reaper|rehearsal-desk|show|workshop)(?:\/|$)/.test(path)){
   res.writeHead(501);res.end(JSON.stringify({error:'REAPER et l’Atelier du son sont disponibles dans BandPilot sur ordinateur.'}));return;
  }
  if(path==='/api/auth'&&req.method==='GET'){res.end(JSON.stringify({enabled:access.enabled(),user:access.user(req)}));return;}
  if(path==='/api/auth/setup'&&req.method==='POST'){
    try{const d=await body(req);if(access.enabled())throw Error('Comptes déjà configurés');access.create(d.name,d.password,'admin',[]);for(const ws of wss.clients)ws.terminate();res.end(JSON.stringify({ok:true}));}catch(e){res.writeHead(400);res.end(JSON.stringify({error:(e as Error).message}));}return;
  }
  if(path==='/api/auth/login'&&req.method==='POST'){
    try{const d=await body(req);const token=access.login(d.name,d.password);res.setHeader('Set-Cookie',`xr18_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=43200${tls?"; Secure":""}`);res.end(JSON.stringify({ok:true}));}catch(e){res.writeHead(401);res.end(JSON.stringify({error:(e as Error).message}));}return;
  }
  if(path==='/api/auth/logout'&&req.method==='POST'){access.logout(req);res.setHeader('Set-Cookie','xr18_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');for(const ws of wss.clients)ws.terminate();res.end(JSON.stringify({ok:true}));return;}
  const user=access.user(req);
  if(path.startsWith('/api/')&&(!user||!permitted(user,req.method??'GET',path))){res.writeHead(user?403:401);res.end(JSON.stringify({error:user?'Droits insuffisants':'Connexion requise'}));return;}
  if(path.startsWith('/api/live-gain/')&&user?.role!=='admin'){res.writeHead(403);res.end('{}');return;}
  if(path==='/api/live-gain/stop'&&req.method==='POST'){
   liveGain.stop(user!.id,(await body(req)).token);res.end('{}');return;
  }
  if(path==='/api/rf/discover'&&req.method==='POST'){res.end(JSON.stringify(await wireless.discover()));return;}
  if(path==='/api/rf'){
   if(req.method==='GET')res.end(JSON.stringify(await wireless.snapshot()));
   else if(req.method==='POST'){wireless.configure(await body(req));res.end('{}');}
   else{res.writeHead(405);res.end('{}');}return;
  }
  const songPdf=/^\/api\/songs\/([a-f0-9-]+)\/pdf$/.exec(path);
  if(songPdf){await serveSongPdf(req,res,database,songPdf[1]!);return;}
  if(androidUpdates&&path.startsWith('/api/android/update')){
   if(user?.role!=='admin'){res.writeHead(403);res.end(JSON.stringify({error:'Administration requise'}));return;}
   let result:unknown;
   if(path==='/api/android/update'&&req.method==='GET')result=await androidUpdates.check(new URL(req.url!,'http://localhost').searchParams.get('force')==='true');
   else if(path==='/api/android/update/status'&&req.method==='GET')result=androidUpdates.snapshot();
   else if(path==='/api/android/update/preferences'&&req.method==='POST')result=await androidUpdates.setAutomatic((await body(req)).enabled);
   else if(path==='/api/android/update/download'&&req.method==='POST'){void androidUpdates.stage();result=androidUpdates.snapshot();}
   else{res.writeHead(404);res.end('{}');return;}
   res.end(JSON.stringify(result));return;
  }
  if(path==='/api/expert-view-link'){
   if(user?.role!=='admin'){res.writeHead(403);res.end(JSON.stringify({error:'Administration requise'}));return;}
   try{
    const scope=show.console.identity();
    if(req.method==='GET')res.end(JSON.stringify(expertViewLink.read(scope)));
    else if(req.method==='POST')res.end(JSON.stringify(expertViewLink.publish(user.id,scope,xr18.model(),await body(req))));
    else{res.writeHead(405);res.end('{}');}
   }catch(error){res.writeHead(400);res.end(JSON.stringify({error:(error as Error).message}));}
   return;
  }
  if(path==='/api/workspace'){
   try{if(req.method==='GET')res.end(JSON.stringify(database.workspace()));
   else if(req.method==='PUT')res.end(JSON.stringify(database.saveWorkspace(await body(req))));
   else{res.writeHead(405);res.end('{}');}}catch(e){res.writeHead(400);res.end(JSON.stringify({error:(e as Error).message}));}return;
  }
  if(path==='/api/expert-surfaces'){
   if(user?.role!=='admin'){res.writeHead(403);res.end(JSON.stringify({error:'Administration requise'}));return;}
   try{
    if(req.method==='GET')res.end(JSON.stringify(library.surfaces(new URL(req.url!,'http://localhost').searchParams.get('model'))));
    else if(req.method==='POST')res.end(JSON.stringify(library.saveSurfaces(await body(req))));
    else{res.writeHead(405);res.end('{}');}
   }catch(error){res.writeHead(400);res.end(JSON.stringify({error:(error as Error).message}));}
   return;
  }
  if(path===CONCERT_CHECK_ROUTE){
   if(user?.role!=='admin'){res.writeHead(403);res.end(JSON.stringify({error:'Administration requise'}));return;}
   if(req.method!=='GET'){res.writeHead(405,{Allow:'GET'});res.end('{}');return;}
   res.setHeader('Cache-Control','no-store');
   res.end(JSON.stringify(await concertCheck(xr18,androidUpdates?null:rehearsalDesk,()=>ears.status())));
   return;
  }
  if(path.startsWith('/api/rehearsal-desk/')){
   if(user?.role!=='admin'){res.writeHead(403);res.end(JSON.stringify({error:'Administration requise'}));return;}
   const url=new URL(req.url!,'http://localhost'),route=path.slice('/api/rehearsal-desk/'.length);
   try{
    let result:unknown;
    if(req.method==='GET'&&route==='state')result=await rehearsalDesk.state(url.searchParams.get('project')??undefined,url.searchParams.get('files')!=='1',url.searchParams.get('known')??undefined,url.searchParams.get('files')==='1');
    else if(req.method==='GET'&&route==='preflight')result=await rehearsalDesk.preflight(key=>ears.sheetSourceApproved(key));
    else if(req.method==='POST'&&route==='import-songs'){
     const {projects}=await body(req),state=await rehearsalDesk.state(undefined,false,undefined,true);
     result={songIds:database.importOpenProjects(projects,state.tabs)};
    }
    else if(req.method==='POST'&&route==='command')result=await rehearsalDesk.command(await body(req),true);
    else if(req.method==='GET'&&route==='configured-inputs')result=await rehearsalDesk.configuredInputs();
    else if(req.method==='GET'&&route==='peaks')result=await rehearsalDesk.peaks(url.searchParams.get('project'),url.searchParams.get('track'),url.searchParams.has('item')?Number(url.searchParams.get('item')):null,url.searchParams.has('take')?Number(url.searchParams.get('take')):null);
    else{res.writeHead(405);res.end('{}');return;}
    res.end(JSON.stringify(result));
   }catch(error){res.writeHead(400);res.end(JSON.stringify({error:(error as Error).message}));}
   return;
  }
  if(path==='/api/adjustment-groups'||path==='/api/adjustment-groups/remove'){
   if(user?.role!=='admin'){res.writeHead(403);res.end(JSON.stringify({error:'Administration requise'}));return;}
   try{
    let result:unknown;
    if(path==='/api/adjustment-groups'&&req.method==='GET')result=adjustmentGroups.list(new URL(req.url!,'http://localhost').searchParams.get('model'));
    else if(path==='/api/adjustment-groups'&&req.method==='POST')result=adjustmentGroups.save(await body(req));
    else if(path.endsWith('/remove')&&req.method==='POST')result=adjustmentGroups.remove(await body(req));
    else{res.writeHead(405);res.end('{}');return;}
    res.end(JSON.stringify(result));
   }catch(e){res.writeHead(400);res.end(JSON.stringify({error:(e as Error).message}));}return;
  }
  if(workshop.blocksRecording()&&req.method!=='GET'&&(['/api/live-gain/set','/api/eq-rta/monitor-pass/arm','/api/eq-rta/monitor-pass/pulse','/api/eq-rta/ring/apply','/api/reaper/rec','/api/reaper/session','/api/show/rec','/api/show/presence','/api/show/original','/api/show/take','/api/show/track','/api/show/play','/api/show/loop','/api/show/goto','/api/mixer-sync/apply','/api/console/apply','/api/monitor/copy/apply','/api/coach/apply','/api/coach/vocal-fx/apply','/api/coach/vocal-fx/undo','/api/coach/vocal-fx/keep','/api/analysis/listen'].includes(path)||path.startsWith('/api/library/command-control/')&&!path.endsWith('/stop')||/^\/api\/library\/[^/]+\/apply$/.test(path))){res.writeHead(409);res.end(JSON.stringify({error:'Termine l’Atelier du son et restaure les sources avant cette action ; les réglages directs de canal restent disponibles dans Console'}));return;}
  const readOnlyCoach=['/api/library/live-group/pulse','/api/library/parameter-links/stop','/api/library/parameter-links/pulse','/api/library/command-control/stop','/api/library/live-group/stop','/api/coach/ask','/api/coach/advice','/api/coach/measure','/api/coach/suggest','/api/coach/prepare','/api/coach/ears','/api/coach/gain','/api/coach/bleed','/api/coach/calibration','/api/coach/undo',
    // Analysis only changes what the console's analyser looks at, never the sound: no global lock.
    '/api/reaper/plan','/api/reaper/session','/api/reaper/rec','/api/reaper/stop','/api/reaper/marker','/api/reaper/dismiss','/api/show/install','/api/show/goto','/api/show/loop','/api/show/take','/api/show/track','/api/show/play','/api/show/stop','/api/show/continue','/api/show/presence','/api/show/original','/api/show/rec',
    '/api/eq-rta/monitor-pass/stop','/api/eq-rta/monitor-pass/report','/api/eq-rta/monitor-pass/target','/api/eq-rta/ring/arm','/api/eq-rta/ring/stop','/api/eq-rta/start','/api/eq-rta/read','/api/eq-rta/stop','/api/analysis/start','/api/analysis/stop','/api/analysis/target','/api/analysis/scan','/api/analysis/dismiss','/api/analysis/release'].includes(path);
  if(path.startsWith('/api/')&&req.method!=='GET'&&!readOnlyCoach){
    if(studioApi.busy){res.writeHead(409);res.end(JSON.stringify({error:'Une opération est déjà en cours'}));return;}
    studioApi.busy=true;ownsWriteLock=true;
    access.log(user!,`${req.method} ${path}`);
  }
  if(req.method==='GET'&&path==='/api/models'){res.end(JSON.stringify(Object.values(MIXER_MODELS)));return;}
  if(xr18.model().family==='x32'&&(path.startsWith('/api/ears-share')||path.startsWith('/api/coach')||path.startsWith('/api/mixer-sync')||path.startsWith('/api/analysis')||path==='/api/rehearsal')){res.writeHead(409);res.end(JSON.stringify({error:'Cette fonction nécessite l’adaptateur avancé X32. Le mélangeur X32 reste disponible.'}));return;}
  if(path.startsWith('/api/ears-share')){
   try{
    const m=/^\/api\/ears-share(?:\/(start|stop|musicians|manager)(?:\/([a-f0-9-]{36})(?:\/(regenerate|qr))?)?)?$/.exec(path);
    if(!m){res.writeHead(404);res.end(JSON.stringify({error:'Introuvable'}));return;}
    let result:unknown;
    if(req.method==='GET'&&!m[1])result=ears.status();
    else if(req.method==='POST'&&m[1]==='start')result=await ears.start();
    else if(req.method==='POST'&&m[1]==='stop')result=await ears.stop();
    else if(req.method==='POST'&&m[1]==='manager'&&!m[2]){ears.assignManager((await body(req)).id);result=ears.status();}
    else if(req.method==='POST'&&m[1]==='musicians'&&!m[2]){const d=await body(req);if(d.stereo===true)await ears.createStereo(d.name,d.bus);else ears.create(d.name,d.bus);result=ears.status();}
    else if(req.method==='POST'&&m[1]==='musicians'&&m[3]==='regenerate'){ears.regenerate(m[2]!);result=ears.status();}
    else if(req.method==='DELETE'&&m[1]==='musicians'&&m[2]&&!m[3]){ears.remove(m[2]);result=ears.status();}
    else if(req.method==='GET'&&m[1]==='musicians'&&m[3]==='qr')result=await ears.qr(m[2]!,new URL(req.url!,'http://localhost').searchParams.get('host')??undefined);
    else{res.writeHead(405);res.end(JSON.stringify({error:'Méthode non autorisée'}));return;}
    res.end(JSON.stringify(result));
   }catch(e){res.writeHead(400);res.end(JSON.stringify({error:(e as Error).message}));}
   return;
  }
  if(path==='/api/mixer-sync'&&req.method==='GET'){res.end(JSON.stringify(mixerSync.status()));return;}
  if(path.startsWith('/api/mixer-sync/')&&req.method==='POST'){
   try{const d=await body(req);let result:unknown;
    if(path==='/api/mixer-sync/save-pc')result=await mixerSync.savePc();
    else if(path==='/api/mixer-sync/pull')result=await mixerSync.pull();
    else if(path==='/api/mixer-sync/preview')result=await mixerSync.preview(d.sourceId,d.includePhantom===true);
    else if(path==='/api/mixer-sync/apply')result=await mixerSync.apply(d.token,d.confirm,d.allowPhantom);
    else{res.writeHead(404);res.end(JSON.stringify({error:'Action inconnue'}));return;}
    res.end(JSON.stringify(result));
   }catch(e){res.writeHead(400);res.end(JSON.stringify({error:(e as Error).message}));}return;
  }
  if(path==='/api/version'&&req.method==='GET'){res.end(JSON.stringify({version:APP_VERSION,build:APP_BUILD}));return;}
  if(path==='/api/diagnostics/report'&&req.method==='GET'){
    const state=xr18.status(),fx=vocalFx.status(),p=coach.profile();
    res.end(JSON.stringify({schema:1,createdAt:new Date().toISOString(),app:{version:APP_VERSION,build:APP_BUILD},system:{platform:process.platform,arch:process.arch,node:process.version,electron:process.versions.electron},console:{mode:state.mode,model:state.model,connected:state.connected,writesEnabled:state.writesEnabled},group:{inputs:p.inputs.map(i=>({channel:i.channel,source:i.source})),monitors:(p.musicians??[]).map(m=>({bus:m.bus,channels:m.channels}))},ambience:fx.session?{slot:fx.session.slot,phase:fx.session.phase,sameConsole:fx.session.sameConsole,sourceMissing:fx.session.sourceMissing,channel:fx.session.choice.channel,ambience:fx.session.choice.ambience}:null,events:diagnosticEvents(diagnosticLog())}));return;
  }
  if(path==='/api/diagnostics/event'&&req.method==='POST'){
    const d=await body(req);diagnostic('ui.error',sanitizeDiagnostic({action:String(d.action??'').slice(0,120),message:String(d.message??''),stack:String(d.stack??'')}) as Record<string,unknown>);res.end(JSON.stringify({ok:true}));return;
  }
  if(path==='/api/diagnostics/log'&&req.method==='GET'){
    try{res.setHeader('Content-Type','text/plain; charset=utf-8');res.setHeader('Content-Disposition','attachment; filename="xr18-studio-diagnostic.log"');res.end(diagnosticLog().split('\n').map(line=>{try{return JSON.stringify(sanitizeDiagnostic(JSON.parse(line)));}catch{return '';}}).filter(Boolean).join('\n'));}
    catch{res.writeHead(503);res.end('Journal indisponible : vérifier les droits du dossier de données.');}return;
  }
  if(path==='/api/discovery'&&req.method==='GET'){
    try{discoveryPending??=discoverXR18().finally(()=>{discoveryPending=undefined;});res.end(JSON.stringify({devices:await discoveryPending}));}
    catch(e){res.writeHead(503);res.end(JSON.stringify({error:(e as Error).message}));}return;
  }
  if(path==='/api/connection'&&req.method==='POST'){
    try{const data=await body(req);if(data.mode==='real'&&xr18.mode==='simulation')await mixerSync.savePc();await eqRta.releaseCurrent();const status=await connection.change(data);res.end(JSON.stringify({status}));}
    catch(e){res.writeHead(400);res.end(JSON.stringify({error:(e as Error).message}));}return;
  }
  if(path==='/api/coach'&&req.method==='GET'){res.end(JSON.stringify({...coach.catalog(),role:user!.role}));return;}
  if(path==='/api/coach/advice'&&req.method==='GET'){
    try{const q=new URL(req.url!,'http://localhost').searchParams;res.end(JSON.stringify(coach.advice(Number(q.get('channel')),String(q.get('symptom')))));}catch(e){res.writeHead(400);res.end(JSON.stringify({error:(e as Error).message}));}return;
  }
  if(path==='/api/workshop'&&req.method==='GET'){res.end(JSON.stringify(workshop.status()));return;}
  if(path.startsWith('/api/workshop/')&&req.method==='POST'){
   try{const d=await body(req);let result:unknown;
   if(path==='/api/workshop/catalog')result=await workshop.catalog();
   else if(path==='/api/workshop/create')result=await workshop.create({name:typeof d.name==='string'?d.name:undefined,source:String(d.source),start:Number(d.start),stop:Number(d.stop),mapping:d.mapping,confirm:d.confirm===true,rawConfirmed:d.rawConfirmed===true,deviceConfirmed:d.deviceConfirmed===true,token:String(d.token)});
   else if(path==='/api/workshop/transport')result=await workshop.transport(String(d.action),d.start===undefined?undefined:Number(d.start));
   else if(path==='/api/workshop/compare')result=await workshop.compare(d.side as 'A'|'B');
   else if(path==='/api/workshop/save')result=await workshop.save(String(d.note??''),d.preference as 'A'|'B');
   else if(path==='/api/workshop/finish')result=await workshop.finish(d.keep as 'A'|'B',d.confirm===true);
   else if(path==='/api/workshop/gate-reference')result=await workshop.gateReference(Number(d.channel),d.reference as GateReference,d.confirm===true);
   else if(path==='/api/workshop/analyze')result=await workshop.analyze();
   else if(path==='/api/workshop/listen-analyze'){if(d.confirm!==true)throw Error('Confirme la lecture pour mesurer les traitements');result=await workshop.listenAnalyze();}
   else if(path==='/api/workshop/cancel')result=workshop.cancelAnalysis();
   else if(path==='/api/workshop/trial')result=await workshop.trial(String(d.id),d.action as 'try'|'keep'|'undo'|'before'|'after');
   else throw Error('Action atelier inconnue');
   res.end(JSON.stringify(result));}catch(e){res.writeHead(400);res.end(JSON.stringify({error:(e as Error).message}));}return;
  }
  if(path.startsWith('/api/show')){
   try{
    const q=new URL(req.url??'/','http://localhost').searchParams;let result:unknown;
    if(path==='/api/show'&&req.method==='GET'){
     const state=bridge.alive()?await bridge.state():null;
     const plan=state?(planCache?.plan??planSession({values:Object.fromEntries(Object.entries(xr18.parameterState()).map(([a,v])=>[a,v.value])),instruments:instruments(),sampleRate:48000,usbMode:'18x18',simulation:true})):null;
     const presence=plan?.tracks.filter(t=>state?.tracks.some(r=>r.name===`REC ${t.name}`&&r.armed)).map(t=>t.id)??[];
     result={alive:!!state,installed:bridge.installed(),bridgeCurrent:BRIDGE_VERSION,rehearsal:xr18.isRehearsal(),presence,...state};
    }
    else if(path==='/api/show/peaks'&&req.method==='GET'){
     const track=Number(q.get('track')),item=Number(q.get('item')),take=Number(q.get('take')),buckets=Math.min(1200,Number(q.get('buckets'))||600);
     const state=await bridge.state(),selected=state.tracks.find(t=>t.index===track),file=selected?.items[item]?.takes[take]?.file;
     if(state.recording){res.end(JSON.stringify({peaks:null}));return;}
     if(file===undefined)throw Error('Prise introuvable dans le projet');
     // WAV takes are read here so Reaper is not slowed down; anything else (MP3, MIDI click) is read by Reaper.
     const peaks=/\.wav$/i.test(file)?await wavPeaks(file,buckets).catch(()=>null):null;
     result={peaks:peaks??(await bridge.peaks(track,item,take,buckets)).peaks};
    }
    else if(req.method!=='POST'){res.writeHead(405);res.end(JSON.stringify({error:'Méthode non autorisée'}));return;}
    else{
     const d=await body(req);
     if(path==='/api/show/install'){if(d.confirm!==true)throw Error('Confirmation requise');access.log(user!,'Installation du pont Reaper');result=await bridge.install();}
     else if(path==='/api/show/goto'){if(reaper.status().recording)throw Error('Enregistrement en cours : arrête-le avant de changer de morceau.');result=await bridge.call('goto_pos',{pos:Number(d.pos)});}
     else if(path==='/api/show/loop')result=await bridge.call('set_loop',{project:d.project,on:d.on===true,start:Number(d.start),stop:Number(d.stop)});
     else if(path==='/api/show/take'){
      const done=await bridge.call<{changed:number}>('select_take',{project:d.project,take:Number(d.take),start:Number(d.start),stop:Number(d.stop)});
      if(!done.changed)throw Error('Cette prise n’existe pas sur ces pistes');
      result=done;
     }
     else if(path==='/api/show/track')result=await bridge.call('track_mute',{name:String(d.name),on:d.on===true,solo:d.solo===true});
     else if(path==='/api/show/play'){await reaper.watch();result=await reaper.play();}
     else if(path==='/api/show/stop'){await reaper.watch();result=['recording','starting','lost','stopping'].includes(reaper.status().state)?await reaper.stop():await reaper.halt();}
     else if(path==='/api/show/continue')result=reaper.cancelAutoStop();
     else if(path==='/api/show/presence'){
      const plan=await recentPlan(),present=(Array.isArray(d.present)?d.present:[]).map(String),rec=plan.tracks.filter(t=>t.selected);
      const {rec:add,unarm,roles}=presenceCommands(rec,present);
      await bridge.call('apply_presence',{project:d.project,rec:add,unarm,roles});
      const state=await bridge.state();
      result={present};
     }
     else if(path==='/api/show/original'){
      result=await bridge.call('listen_original',{on:d.on===true,project:d.project});
     }
     else if(path==='/api/show/rec'){
      if(!Number.isFinite(d.start))throw Error('Morceau requis');
      await bridge.call('goto_pos',{pos:Number(d.start)});
      access.log(user!,'Reaper : Rec sur un morceau');await reaper.record({atEnd:false});
      result=reaper.setAutoStop(Number.isFinite(d.stop)?Number(d.stop)+SONG_TAIL_S:null,SONG_TAIL_S);
     }
     else{res.writeHead(404);res.end(JSON.stringify({error:'Introuvable'}));return;}
    }
    res.end(JSON.stringify(result));
   }catch(e){res.writeHead(400);res.end(JSON.stringify({error:(e as Error).message}));}
   return;
  }
  if(path.startsWith('/api/reaper')){
   // Reaper never touches the console: no global lock, and Rec/Stop must work during any other operation.
   try{
    let result:unknown;
    if(path==='/api/reaper'&&req.method==='GET'){await reaper.watch();result={...reaper.status(),defaultFolder:defaultSessionsFolder()};}
    else if(path==='/api/reaper/plan'&&req.method==='GET'){const plan=await recentPlan();result={...plan,hoursFree:await freeHours(homedir(),plan)};}
    else if(path==='/api/reaper/session'&&req.method==='POST'){
     const d=await body(req);if(reaper.status().recording)throw Error('Un enregistrement est en cours : arrête-le avant de préparer une session.');
     const plan=await reaperPlan();
     if(Array.isArray(d.tracks))for(const t of plan.tracks)t.selected=d.tracks.includes(t.id);
     const session=await createSession(plan,{name:d.name,folder:d.folder});
     access.log(user!,'Session Reaper créée : '+session.title);
     reaper.session={...session,tracks:plan.tracks.filter(t=>t.selected).length};
     await reaper.watch();await openInReaper(session.file);
     result=reaper.status();
    }
    else if(path==='/api/reaper/rec'&&req.method==='POST'){access.log(user!,'Reaper : Rec');result=await reaper.record();}
    else if(path==='/api/reaper/stop'&&req.method==='POST'){access.log(user!,'Reaper : Stop');result=await reaper.stop();}
    else if(path==='/api/reaper/marker'&&req.method==='POST')result=await reaper.marker();
    else if(path==='/api/reaper/dismiss'&&req.method==='POST')result=reaper.dismissAlert();
    else{res.writeHead(404);res.end(JSON.stringify({error:'Introuvable'}));return;}
    res.end(JSON.stringify(result));
   }catch(e){res.writeHead(400);res.end(JSON.stringify({error:(e as Error).message}));}
   return;
  }
  if(path==='/api/rehearsal'){
    try{
      if(req.method==='POST'){
        const d=await body(req);if(typeof d.on!=='boolean')throw Error('on: true ou false');
        xr18.setRehearsal(d.on);writeFileSync(rehearsalPath,JSON.stringify({on:d.on}));diagnostic('rehearsal',{on:d.on});
        if(d.on&&xr18.status().writesEnabled&&xr18.status().connected)await xr18.writeParameter('/lr/mix/on',0);
      }
      res.end(JSON.stringify({on:xr18.isRehearsal(),mainOn:xr18.mainState().on}));
    }catch(e){res.writeHead(400);res.end(JSON.stringify({error:(e as Error).message}));}return;
  }
  if(path.startsWith('/api/eq-rta')){
    try{const d=req.method==='GET'?{}:await body(req);let result:unknown;
      if(req.method==='GET'&&path==='/api/eq-rta')result=eqRta.info();
      else if(req.method==='POST'&&path==='/api/eq-rta/channel/preview')
       result=await previewMeasuredChannelNotch(xr18,show.console,eqRta,d.token,d.channel,d.anchor,d.band);
      else if(req.method==='POST'&&path.startsWith('/api/eq-rta/monitor-pass/')){
       if(user?.role!=='admin')throw Error('Administration requise');
       if(path.endsWith('/target')){const {targets}=await monitorPass.target(d.bus);result={linked:targets.length===2};}
       else if(path.endsWith('/arm')&&d.confirm===true)result=await monitorPass.arm(d.token,user.id,d.id,d.channel,d.bus,d.linked);
       else if(path.endsWith('/report'))result=monitorPass.saveReport(d.token,user.id,d.id,d.name,d.position);
       else if(path.endsWith('/pulse'))result=await monitorPass.pulse(d.token,user.id,d.id);
       else if(path.endsWith('/stop'))result=await monitorPass.stop(d.token,user.id,d.id);
       else throw Error('Confirmation requise');
      }
      else if(req.method==='POST'&&path.startsWith('/api/eq-rta/ring/')){
       if(user?.role!=='admin')throw Error('Administration requise');
       if(path.endsWith('/stop')){eqRta.stopRing(d.token,user.id,d.id);result={ok:true};}
       else if(path.endsWith('/arm')&&d.confirm===true){eqRta.armRing(d.token,user.id,d.bus,d.linked,d.id);result={ok:true};}
       else if(path.endsWith('/apply'))result=await eqRta.correctRing(d.token,user.id,d.id,async(bus,linked,hz,assertPeak,assertSession)=>{
        const link=busLinkAddress(bus);
        if(await xr18.readParameter(link)!==Number(linked))throw Error('Les liaisons ou les sources ont changé. Prépare un nouvel aperçu.');
        const plan=await previewRoomEq(xr18,show.console,{model:xr18.model().id,target:'/bus/'+bus,peak:hz,maxCut:2});
        if(!plan.token)return {written:0};
        if(plan.changes.length!==(linked?2:1))throw Error('Les liaisons ou les sources ont changé. Prépare un nouvel aperçu.');
        await eqRta.read(d.token);assertPeak();
        return show.console.apply(plan.token,false,false,assertSession);
       });
       else throw Error('Confirmation requise');
      }
      else if(req.method==='POST'&&path==='/api/eq-rta/start')result=await eqRta.start(d.target as RtaTarget,d.post);
      else if(req.method==='POST'&&path==='/api/eq-rta/read')result=await eqRta.read(d.token);
      else if(req.method==='POST'&&path==='/api/eq-rta/stop')result=await eqRta.stop(d.token);
      else throw Error('Méthode non autorisée');
      res.end(JSON.stringify(result));
    }catch(e){const error=e as Error&{backupId?:string};res.writeHead(400);res.end(JSON.stringify({error:error.message,backupId:error.backupId}));}return;
  }
  if(path.startsWith('/api/analysis')){
    try{
      let result:unknown;const d:any=req.method==='POST'?await body(req):{};
      // Check after reading the body: a second client may reserve the analyser
      // while this request is still arriving. No await before the action below.
      if(['/api/analysis/start','/api/analysis/target','/api/analysis/scan'].includes(path)&&eqRta.busy()){res.writeHead(409);res.end(JSON.stringify({error:'L’analyseur est déjà utilisé. Arrête l’autre analyse avant de lancer ce spectre.'}));return;}
      if(req.method==='GET'&&path==='/api/analysis')result=analyzer.snapshot();
      else if(path==='/api/analysis/start')result=analyzer.start(d.target);
      else if(path==='/api/analysis/stop')result=analyzer.stop();
      else if(path==='/api/analysis/target')result=analyzer.setTarget(d.target);
      else if(path==='/api/analysis/scan')result=await analyzer.scan();
      else if(path==='/api/analysis/dismiss')result=analyzer.dismiss(String(d.id));
      else if(path==='/api/analysis/release'){analyzer.release(String(d.id));result=analyzer.snapshot();}
      else if(path==='/api/analysis/listen'){if(d.side!=='a'&&d.side!=='b')throw Error('side a ou b');result=await analyzer.listen(String(d.id),d.side);}
      else if(path==='/api/analysis/preview'){
        // Back to A first: the backup taken at apply time must hold the real "before".
        const r=analyzer.find(String(d.id));await analyzer.restoreA(r.id);
        const plan=await show.console.preview(r.changes);analyzer.release(r.id);
        result={...plan,title:r.title,explanation:r.why,inputs:[r.where],recommendation:r};
      }
      else{res.writeHead(404);res.end(JSON.stringify({error:'Action inconnue'}));return;}
      res.end(JSON.stringify(result));
    }catch(e){res.writeHead(400);res.end(JSON.stringify({error:(e as Error).message}));}return;
  }
  if(path==='/api/coach/vocal-fx'&&req.method==='GET'){res.end(JSON.stringify(vocalFx.status()));return;}
  if(path.startsWith('/api/coach/vocal-fx/')&&req.method==='POST'){
    try{const d=await body(req);const result=path==='/api/coach/vocal-fx/archive'?await vocalFx.archive(d.confirm===true,d.sessionId):path==='/api/coach/vocal-fx/reconnect'?await vocalFx.reconnect(d.confirm===true,d.sessionId):path==='/api/coach/vocal-fx/read-doses'?await vocalFx.readDoses(d.sessionId):path==='/api/coach/vocal-fx/preview'?await vocalFx.preview(d,d.mixerProfile===undefined?undefined:validateProfile(d.mixerProfile,xr18.model()),d.sessionId):path==='/api/coach/vocal-fx/apply'?await vocalFx.apply(d.token,d.confirm):path==='/api/coach/vocal-fx/keep'?await vocalFx.keep(d.sessionId):path==='/api/coach/vocal-fx/undo'?await vocalFx.undo(d.all===true,d.confirm===true,d.sessionId):null;if(!result)throw Error('Action d’ambiance inconnue');diagnostic('ambience.action',{action:path});res.end(JSON.stringify(result));}catch(e){
      if(e instanceof AmbienceConflict){
        diagnostic('ambience.conflict',{action:path,message:e.message});
        res.writeHead(409);res.end(JSON.stringify({code:'ambience-conflict',error:e.message,state:vocalFx.status(e.sessionId)}));
      }else{
        diagnostic('ambience.error',{action:path,message:(e as Error).message,stack:(e as Error).stack});
        res.writeHead(400);res.end(JSON.stringify({error:(e as Error).message}));
      }
    }
    return;
  }
  if(path.startsWith('/api/coach/')&&req.method==='POST'){
    try{const d=await body(req);let result:unknown;
      if(path==='/api/coach/profile'){result=coach.saveProfile(d.profile,false,d.newBalance===true);ears.refreshTechnicalCards();}
      else if(path==='/api/coach/mixer-capture')result=await coach.captureMixerBalance(d.name,d);
      else if(path==='/api/coach/prepare')result=await coach.prepare(d.channel===undefined?undefined:Number(d.channel),d.resetUnused===true);
      else if(path==='/api/coach/gain')result=await coach.gainCheck(Number(d.channel),undefined,d.fromMixer===true);
      else if(path==='/api/coach/bleed')result=await coach.bleedCheck(Number(d.channel));
      else if(path==='/api/coach/calibration')result=await coach.calibrationStatus({sound:d.sound,headroom:d.headroom});
      else if(path==='/api/coach/ears')result=await coach.prepareEars(d.bus===undefined?undefined:Number(d.bus),d.resetUnused===true,ears,d.mixerProfile);
      else if(path==='/api/coach/ears/suggest'){
        const draft=validateProfile(d.mixerProfile,xr18.model());
        result=suggestMusicians(draft.inputs,xr18.model().monitorOutputs);
      }
      else if(path==='/api/coach/ears/share'){
        const profile=d.mixerProfile!==undefined?validateProfile(d.mixerProfile,xr18.model()):d.profile===undefined?coach.profile():validateProfile(d.profile);
        const roster=await ears.prepareRoster(profile.musicians??suggestMusicians(profile.inputs));
        if(d.mixerProfile===undefined&&d.profile!==undefined)coach.saveProfile(profile);
        result={...roster.commit(),status:ears.status()};
        ears.refreshTechnicalCards();
      }
      else if(path==='/api/coach/suggest')result=await coach.suggest(Number(d.channel),String(d.symptom),d.fromMixer===true);
      else if(path==='/api/coach/apply'){if(d.confirm!==true)throw Error('Confirmation requise');result=await coach.apply(d.token,d.confirm);}
      else if(path==='/api/coach/undo')result=await coach.undo();
      else if(path==='/api/coach/measure')result=await coach.measure(Number(d.channel));
      else if(path==='/api/coach/ask'){
        if(typeof d.message!=='string'||!d.message.trim()||d.message.length>2000)throw Error('Question de 1 à 2 000 caractères requise');
        const channel=Number(d.channel),input=await coach.balanceInput(channel,d.fromMixer===true);
        if(!input)throw Error('Choisir un instrument de la préparation');
        if(d.external===true){if(d.consent!==true)throw Error('Accord explicite requis avant envoi à OpenAI');if(Date.now()-aiRequestAt<5000)throw Error('Attendre quelques secondes entre deux demandes IA');aiRequestAt=Date.now();result={source:'openai',...await askConnectedCoach(d.message,{source:input.source||null,mode:xr18.mode,connected:xr18.status().connected,language:languageOrFrench(d.language)},d.consent)};}
        else{const symptom=identifySymptom(d.message);result=symptom?{source:'local',symptom,...coach.advice(channel,symptom)}:{source:'local',answer:'Je peux t’aider à préparer le groupe, vérifier les niveaux et tester une correction à la fois. Décris ce qui te gêne : son brouillon, agressif, notes coupées, saturation, bruit ou voix difficile à distinguer.',check:'Choisis d’abord le canal et l’instrument, puis explique ce que tu entends. Je ne reçois aucun audio par OSC.',measuredAudio:false};}
      }else throw Error('Action du conseiller inconnue');
      diagnostic('coach.action',{action:path});res.end(JSON.stringify(result));
    }catch(e){diagnostic('coach.error',{action:path,message:(e as Error).message,stack:(e as Error).stack});res.writeHead(400);res.end(JSON.stringify({error:(e as Error).message}));}return;
  }
  if(path==='/api/console/fx'&&req.method==='GET'){try{res.end(JSON.stringify(await xr18.readFx(Number(new URL(req.url!,'http://localhost').searchParams.get('slot')))));}catch(e){res.writeHead(400);res.end(JSON.stringify({error:(e as Error).message}));}return;}
  if(path==='/api/console/parameters'&&req.method==='GET'){
    const prefix=new URL(req.url!,'http://localhost').searchParams.get('prefix')??'/ch/01/';
    res.end(JSON.stringify({parameters:show.console.catalog(prefix),status:xr18.status()}));return;
  }
  if(path==='/api/console/refresh'&&req.method==='POST'){
    const d=await body(req);try{await xr18.refreshParameters(String(d.prefix));res.end(JSON.stringify({ok:true}));}catch(e){res.writeHead(400);res.end(JSON.stringify({error:(e as Error).message}));}return;
  }
  if(path==='/api/live-gain/arm'&&req.method==='POST'){
   const d=await body(req);res.end(JSON.stringify(liveGain.arm(user!.id,d.model,d.scope)));return;
  }
  if(path==='/api/live-gain/set'&&req.method==='POST'){
   const d=await body(req);
   try{
    const plan=await liveGain.prepare(user!.id,d.token,d.address,d.value,true);
    res.end(JSON.stringify(await show.console.apply(plan.token)));
   }catch(error){if(error instanceof UnchangedGain)res.end(JSON.stringify({ok:true,written:0}));else throw error;}
   return;
  }
  if(path==='/api/console/preview'&&req.method==='POST'){
    try{const d=await body(req);if(d.gainSession){
     if(!d.values||typeof d.values!=='object'||Array.isArray(d.values))throw Error('Valeur invalide');
     const entries=Object.entries(d.values);
     if(entries.length!==1)throw Error('Applique le gain compensé séparément.');
     const [address,value]=entries[0]!;
     res.end(JSON.stringify(await liveGain.prepare(user!.id,d.gainSession,address,value,false)));
    }else res.end(JSON.stringify(await show.console.preview(d.values)));}catch(e){res.writeHead(400);res.end(JSON.stringify({error:(e as Error).message}));}return;
  }
  if(path==='/api/console/blank'&&req.method==='POST'){
    try{
      if(xr18.model().family!=='xair')throw Error('Cette opération nécessite une console X-Air / M-Air.');
      const values=Object.fromEntries(Object.entries(blankSceneValues(xr18.isRehearsal())).filter(([a])=>xr18.supports(a)));
      res.end(JSON.stringify({...await show.console.preview(values,true),...BLANK_SCENE_TEXT,inputs:[]}));
    }catch(e){res.writeHead(400);res.end(JSON.stringify({error:(e as Error).message}));}return;
  }
  if(path==='/api/console/restore'&&req.method==='POST'){
    // Preview going back to the values saved just before an apply (undo).
    try{const d=await body(req);const saved=library.get(String(d.backupId));if(saved.kind!=='parameter-backup')throw Error('Sauvegarde incompatible');res.end(JSON.stringify({...await show.console.preview(saved.data,true),title:'Revenir à avant',explanation:'Les réglages modifiés reprennent les valeurs sauvegardées juste avant le changement.',inputs:[]}));}catch(e){res.writeHead(400);res.end(JSON.stringify({error:(e as Error).message}));}return;
  }
  if(path==='/api/console/apply'&&req.method==='POST'){
    try{const d=await body(req);if(d.confirm!==true)throw Error('Confirmation requise');res.end(JSON.stringify(await show.console.apply(d.token,d.allowPhantom===true,d.tolerant===true)));}catch(e){const error=e as Error&{backupId?:string};res.writeHead(400);res.end(JSON.stringify({error:error.message,backupId:error.backupId}));}return;
  }
  if(path==='/api/console/mute-all'&&req.method==='POST'){
    try{const d=await body(req);if(d.confirm!==true)throw Error('Confirmation requise');const values:Record<string,Value>={};for(let i=1;i<=xr18.model().channels;i++)values[`/ch/${String(i).padStart(2,'0')}/mix/on`]=0;const p=await show.console.preview(values,true);res.end(JSON.stringify(await show.console.apply(p.token)));}catch(e){res.writeHead(400);res.end(JSON.stringify({error:(e as Error).message}));}return;
  }
    const monitorProfiles=/^\/api\/monitor\/([1-6])\/profiles(?:\/([a-f0-9-]+)\/(apply))?$/.exec(path);
  if(monitorProfiles){
    try{const bus=Number(monitorProfiles[1]);
      if(bus>xr18.model().monitorOutputs)throw Error('Sortie de retour absente sur '+xr18.model().label);
      if(req.method==='GET'&&!monitorProfiles[2]){res.end(JSON.stringify(database.listEarProfiles().filter(p=>p.bus===bus)));return;}
      if(req.method==='POST'){
        const data=await body(req);
        if(!monitorProfiles[2]){const levels=[];for(let channel=1;channel<=16;channel++)levels.push(await xr18.readParameter(`/ch/${String(channel).padStart(2,'0')}/mix/${String(bus).padStart(2,'0')}/level`));res.end(JSON.stringify(database.saveEarProfile({musician:data.name,bus,levels})));return;}
        if(data.confirm!==true)throw Error('Confirmation requise');
        const profile=database.listEarProfiles().find(p=>p.id===monitorProfiles[2]&&p.bus===bus);if(!profile||profile.levels.some(v=>v>.75))throw Error('Profil absent ou au-dessus du plafond');
        const values:Record<string,Value>={};for(let channel=1;channel<=xr18.model().channels;channel++)values[`/ch/${String(channel).padStart(2,'0')}/mix/${String(bus).padStart(2,'0')}/level`]=profile.levels[channel-1]!;
        const before:Record<string,Value>={};for(const a of Object.keys(values))before[a]=await xr18.readParameter(a);library.save('parameter-backup','Avant rappel retour',before);
        for(let step=1;step<=15;step++){const ramp=Object.fromEntries(Object.entries(values).map(([a,v])=>[a,Number(before[a])+(Number(v)-Number(before[a]))*step/15]));await xr18.applyParameters(ramp);await new Promise(r=>setTimeout(r,30));}
        res.end(JSON.stringify({ok:true}));return;
      }
    }catch(e){res.writeHead(400);res.end(JSON.stringify({error:(e as Error).message}));return;}
  }
    const undoMonitor=req.method==='POST'&&/^\/api\/library\/([a-f0-9-]{36})\/preview$/.exec(path);
    if(undoMonitor)monitorPass.stopForBackup(undoMonitor[1]!);
    if(user&&await studioApi.handle(req,res,path,user))return;
  if (req.method === "GET" && path === "/api/status") { res.end(JSON.stringify(xr18.status())); return; }
  if(req.method==='GET'&&path==='/api/dynamics'){
    xr18.subscribeAnalysis();
    const frame=xr18.status().connected&&dynamicsFrame&&Date.now()-dynamicsFrame.at<2000?dynamicsFrame:null;
    res.end(JSON.stringify({frame,connectionId:xr18.connectionId(),model:xr18.model().id,mode:xr18.mode}));return;
  }
  if (req.method === "GET" && path === "/api/meters") {res.end(JSON.stringify(xr18.meterState()));return;}
  if (req.method === "GET" && path === "/api/channels") { res.end(JSON.stringify(xr18.listChannels())); return; }
  if(req.method==="GET"&&path==="/api/main"){res.end(JSON.stringify(xr18.mainState()));return;}
  const mixerWrite=/^\/api\/(?:channels\/(\d+)\/(on)|main\/(fader|on))$/.exec(path);
  if(req.method==="POST"&&mixerWrite){
    try{
      let raw="";for await(const part of req){raw+=part;if(raw.length>1024)throw Error("Payload too large");}
      const data:unknown=JSON.parse(raw);if(!data||typeof data!=="object"||Array.isArray(data))throw Error("Invalid body");
      const value=(data as Record<string,unknown>).value;
      if(mixerWrite[2]==="on"||mixerWrite[3]==="on"){
        if(typeof value!=="boolean")throw Error("Boolean value required");
        if(mixerWrite[1])xr18.setOn(Number(mixerWrite[1]),value);else xr18.setMainOn(value);
      }else{
        if(typeof value!=="number")throw Error("Numeric value required");
        xr18.setMainFader(value);
      }
      res.end(JSON.stringify({ok:true,acknowledged:xr18.mode==="simulation"}));return;
    }catch(e){res.writeHead(400);res.end(JSON.stringify({error:(e as Error).message}));return;}
  }
  if(req.method==="POST"&&path==="/api/osc/advanced/write"){
    try{
      if(req.headers.origin && !["http://127.0.0.1","http://localhost"].some(base=>req.headers.origin!.startsWith(base+":")))throw Error("Remote origin denied");
      let raw="";for await(const part of req){raw+=part;if(raw.length>512)throw Error("Payload too large");}
      const data:unknown=JSON.parse(raw);
      if(!data||typeof data!=="object"||Array.isArray(data))throw Error("Invalid request");
      const {address,value,confirm} = data as Record<string,unknown>;
      if(confirm!==true||typeof address!=="string"||typeof value!=="number")throw Error("Explicit confirmation and numeric OSC value required");
      xr18.writeAdvanced(address,value);
      res.end(JSON.stringify({ok:true,sent:true,hardwareAcknowledged:false,address}));return;
    }catch(e){res.writeHead(400);res.end(JSON.stringify({error:(e as Error).message}));return;}
  }
  if(req.method==="GET"&&path==="/api/osc/advanced"){res.end(JSON.stringify({values:xr18.advancedState(),readOnly:true,verifiedOnHardware:false}));return;}
  const advancedMatch=/^\/api\/osc\/advanced\/channels\/(\d+)\/refresh$/.exec(path);
  if(req.method==="POST"&&advancedMatch){try{xr18.refreshAdvanced(Number(advancedMatch[1]));res.end(JSON.stringify({ok:true,readOnly:true}));}catch(e){res.writeHead(400);res.end(JSON.stringify({error:(e as Error).message}));}return;}
  if(req.method==="POST"&&path==="/api/osc/advanced/fx/refresh"){xr18.refreshFx();res.end(JSON.stringify({ok:true,readOnly:true}));return;}
  const earsMatch=/^\/api\/ears\/profiles(?:\/([a-f0-9-]+))?$/.exec(path);
  if(earsMatch){
    try{
      if(req.method==="GET"&&!earsMatch[1]){res.end(JSON.stringify({profiles:database.listEarProfiles(),simulationOnly:true}));return;}
      if(req.method==="DELETE"&&earsMatch[1]){const deleted=database.deleteEarProfile(earsMatch[1]);res.writeHead(deleted?200:404);res.end(JSON.stringify({ok:deleted}));return;}
      if(req.method==="POST"&&!earsMatch[1]){
        let raw="";for await(const part of req){raw+=part;if(raw.length>8000){res.writeHead(413);res.end(JSON.stringify({error:"Payload too large"}));return;}}
        const data:unknown=JSON.parse(raw);if(!data||typeof data!=="object"||Array.isArray(data))throw Error("Invalid JSON body");
        const profile=database.saveEarProfile(data as Record<string,unknown>);
        res.writeHead(201);res.end(JSON.stringify({profile,simulationOnly:true,hardwareWrite:false}));return;
      }
      res.writeHead(405);res.end(JSON.stringify({error:"Method not allowed"}));return;
    }catch(e){res.writeHead(400);res.end(JSON.stringify({error:(e as Error).message}));return;}
  }
  // Rehearsal data is persisted in local SQLite. API is loopback-only and unauthenticated.
  const resource = /^\/api\/(songs|rehearsals|setlists)(?:\/([a-zA-Z0-9-]+))?$/.exec(path);
  if (resource) {
    const kind=resource[1],itemId=resource[2];
    try {
      if (req.method==="GET"&&!itemId) {
        const data=kind==="songs"?database.listSongs():kind==="rehearsals"?database.listRehearsals():database.listSetlists();
        res.end(JSON.stringify(data));return;
      }
      if (req.method==="DELETE"&&itemId&&kind!=="rehearsals") {
        const deleted=kind==="songs"?database.deleteSong(itemId):database.deleteSetlist(itemId);
        res.writeHead(deleted?200:404);res.end(JSON.stringify({ok:deleted}));return;
      }
      if (req.method==="POST"&&!itemId) {
        let raw="";for await(const part of req){raw+=part;if(raw.length>20000){res.writeHead(413);res.end(JSON.stringify({error:"Payload too large"}));return;}}
        const body:unknown=JSON.parse(raw);
        if(!body||typeof body!=="object"||Array.isArray(body))throw Error("Invalid JSON body");
        const data=body as Record<string,unknown>;
        const result=kind==="songs"?database.addSong(data):kind==="rehearsals"?database.addRehearsal(data):database.addSetlist(data);
        res.writeHead(201);res.end(JSON.stringify(result));return;
      }
      res.writeHead(405);res.end(JSON.stringify({error:"Method not allowed"}));return;
    } catch(e){res.writeHead(400);res.end(JSON.stringify({error:(e as Error).message}));return;}
  }
  const processingMatch = /^\/api\/channels\/(\d+)\/processing(?:\/(preview|undo))?$/.exec(path);
  if (processingMatch) {
    const channel = Number(processingMatch[1]);
    try {
      if (req.method === "GET" && !processingMatch[2]) { res.end(JSON.stringify({ state: processing.get(channel), simulationOnly: true })); return; }
      if (req.method !== "POST") { res.writeHead(405); res.end(JSON.stringify({ error: "Method not allowed" })); return; }
      let raw = "";
      for await (const part of req) { raw += part; if (raw.length > 16000) { res.writeHead(413); res.end(JSON.stringify({ error: "Payload too large" })); return; } }
      const body: unknown = JSON.parse(raw);
      if (!body || typeof body !== "object") throw Error("Invalid JSON");
      const data = body as Record<string,unknown>;
      if(xr18.mode==='real'){
        if(processingMatch[2]==='undo')throw Error('Restaurer la sauvegarde des paramètres depuis la bibliothèque');
        if(processingMatch[2]==='preview'){const plan=processingCommands(channel,data.processing);const preview=await show.console.preview(plan.values,true);res.end(JSON.stringify({...preview,ratio:plan.ratio,preservedThresholds:plan.preservedThresholds}));return;}
        if(data.confirm!==true)throw Error('Confirmation requise');
        const result=await show.console.apply(data.token);res.end(JSON.stringify({...result,state:{revision:Date.now()}}));return;
      }
      if (processingMatch[2] === "preview") { res.end(JSON.stringify(processing.preview(channel,data.processing))); return; }
      if (xr18.mode !== "simulation") { res.writeHead(403); res.end(JSON.stringify({ error: "Processing hardware writes are not implemented or validated; simulation only" })); return; }
      if (processingMatch[2] === "undo") {
        if (!Number.isInteger(data.expectedRevision)) throw Error("expectedRevision required");
        const state = processing.undo(channel,data.expectedRevision as number);
        res.end(JSON.stringify({ state, simulationOnly: true })); return;
      }
      if (data.confirm !== true || !Number.isInteger(data.expectedRevision)) throw Error("Explicit confirmation and expectedRevision required");
      const state = processing.apply(channel,data.processing,data.expectedRevision as number);
      res.end(JSON.stringify({ state, simulationOnly: true })); return;
    } catch(e) { const message=(e as Error).message;res.writeHead(message.includes("conflict")?409:400);res.end(JSON.stringify({ error: message }));return; }
  }
  if (req.method === "POST" && /^\/api\/channels\/\d+\/fader$/.test(path)) {
    let raw = "";
    for await (const part of req) { raw += part; if (raw.length > 1024) { res.writeHead(413); res.end(JSON.stringify({ error: "Payload too large" })); return; } }
    try {
      const body: unknown = JSON.parse(raw);
      if (!body || typeof body !== "object" || !("value" in body) || typeof body.value !== "number") throw new Error("Numeric value required");
      xr18.setFader(Number(path.split("/")[3]), body.value);
      res.end(JSON.stringify({ ok: true, note: xr18.mode === "real" ? "OSC command sent, not acknowledged" : "Simulation updated" }));
    } catch (e) { res.writeHead(400); res.end(JSON.stringify({ error: (e as Error).message })); }
    return;
  }
  // Serve the prebuilt web UI in desktop / production mode; API stays loopback-only.
  if (req.method === "GET" && process.env.XR18_WEB_DIST && !path.startsWith("/api/")) {
    const root=resolve(process.env.XR18_WEB_DIST);
    const requested=resolve(root,"."+path);
    if(requested===root||requested.startsWith(root+sep)){
      try{
        const target=(await stat(requested)).isFile()?requested:resolve(root,"index.html");
        res.setHeader("Content-Security-Policy","default-src 'self'; connect-src 'self' ws://127.0.0.1:* wss:; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; font-src 'self' data:; object-src 'none'; frame-ancestors 'none'");
        await sendWebAsset(req,res,target,path);return;
      }catch{ /* Fall through to 404. */ }
    }
  }
  res.writeHead(404); res.end(JSON.stringify({ error: "Not found" }));
  } catch(e) {if(!res.headersSent)res.writeHead(500);res.end(JSON.stringify({error:(e as Error).message}));}
  finally {if(ownsWriteLock)studioApi.busy=false;}
};
const server=tls?https.createServer(tls,handler):http.createServer(handler);
const wss = new WebSocketServer({ server, path: "/ws", verifyClient:({req},done)=>done(nativeAccess(req)&&sameOrigin(req)&&!!access.user(req),401) });
const wsRequests=new WeakMap<WebSocket,http.IncomingMessage>();
// Live control channel for the graphical mixer (fader drags, knobs, mute, solo), like X-AIR Edit.
function handleLive(ws:WebSocket,req:http.IncomingMessage,raw:Buffer){
  let message:{type?:unknown;address?:unknown;value?:unknown};
  try{if(raw.length>2048)throw Error();message=JSON.parse(raw.toString('utf8'));}catch{return;}
  const reply=(data:unknown)=>{if(ws.readyState===WebSocket.OPEN)ws.send(JSON.stringify(data));};
  const user=access.user(req);if(!user){ws.terminate();return;}
  if(message.type==='sync'){void xr18.syncLiveView().catch(e=>reply({type:'live-error',error:(e as Error).message}));return;}
  if(message.type!=='set'||typeof message.address!=='string')return;
  const address=message.address,value=message.value;
  try{
    if(!liveControlPermitted(user,address))throw Error('Droits insuffisants pour '+address);
    if(studioApi.busy)throw Error('Une opération est déjà en cours');
    if(typeof value!=='number'&&typeof value!=='string')throw Error('Valeur invalide');
    xr18.liveSet(address,value);
  }catch(e){reply({type:'live-error',address,error:(e as Error).message});}
}
wss.on("connection", (ws,req) => {
 // A disconnected or malformed client must not raise an unhandled error in the
 // desktop main process and interrupt every other musician's connection.
 ws.on('error',()=>ws.terminate());
 wsRequests.set(ws,req);ws.on('message',raw=>handleLive(ws,req,raw as Buffer));
 ws.send(JSON.stringify({ type: "snapshot", channels: xr18.listChannels(), status: xr18.status(), main: xr18.mainState(), meters:xr18.meterState(),parameters:xr18.parameterState() }));
});
xr18.on('reset',()=>{const message=JSON.stringify({type:'snapshot',channels:xr18.listChannels(),status:xr18.status(),main:xr18.mainState(),meters:xr18.meterState(),parameters:xr18.parameterState()});for(const ws of wss.clients)if(ws.readyState===WebSocket.OPEN)ws.send(message);});
xr18.on('parameter',state=>{const message=JSON.stringify({type:'parameter',state});for(const ws of wss.clients)if(ws.readyState===WebSocket.OPEN)ws.send(message);});
xr18.on("state", state => { const message = JSON.stringify({ type: "channel", state, status:xr18.status() }); for (const ws of wss.clients) if (ws.readyState === WebSocket.OPEN) ws.send(message); });
xr18.on("main", state => {const message=JSON.stringify({type:"main",state});for(const ws of wss.clients)if(ws.readyState===WebSocket.OPEN)ws.send(message);});
const broadcast=(message:string)=>{for(const ws of wss.clients)if(ws.readyState===WebSocket.OPEN)ws.send(message);};
analyzer.on('live',live=>broadcast(JSON.stringify({type:'analysis-live',live})));
analyzer.on('progress',p=>broadcast(JSON.stringify({type:'analysis-progress',progress:p})));
analyzer.on('state',()=>broadcast(JSON.stringify({type:'analysis',analysis:analyzer.snapshot()})));
xr18.on("meters",state=>{const message=JSON.stringify({type:"meters",state});for(const ws of wss.clients)if(ws.readyState===WebSocket.OPEN)ws.send(message);});
xr18.on("advanced", state => {const message=JSON.stringify({type:"advanced",state});for(const ws of wss.clients)if(ws.readyState===WebSocket.OPEN)ws.send(message);});
xr18.on("connection", () => {const message=JSON.stringify({type:"status",status:xr18.status()});for(const ws of wss.clients)if(ws.readyState===WebSocket.OPEN)ws.send(message);});
xr18.on("warning", warning => {console.warn("[OSC]", warning);diagnostic("osc.warning",{message:String(warning).slice(0,500)}); });
await xr18.start();
const port = Number(process.env.HTTP_PORT ?? 3000);
server.listen(port, listenHost, () => {
 const address=server.address(),actual=typeof address==='object'?address?.port:port;
 console.log(`BandPilot API on ${tls?"https":"http"}://${listenHost}:${actual} (${xr18.mode})`);
 if(process.env.BANDPILOT_ANDROID==='1'&&process.env.BANDPILOT_READY_FILE){writeFileSync(process.env.BANDPILOT_READY_FILE,JSON.stringify({port:actual,version:APP_VERSION}),{mode:0o600});writeFileSync(join(dirname(process.env.BANDPILOT_READY_FILE),'port.json'),JSON.stringify(actual),{mode:0o600});}
});
server.on('error',error=>{if(process.env.BANDPILOT_ANDROID==='1'&&(error as NodeJS.ErrnoException).code==='EADDRINUSE')server.listen(0,listenHost);else throw error;});
const statusTimer=setInterval(()=>{for(const ws of wss.clients){const req=wsRequests.get(ws);if(!req||!access.user(req))ws.terminate();}const message=JSON.stringify({type:"status",status:xr18.status()});for(const ws of wss.clients)if(ws.readyState===WebSocket.OPEN)ws.send(message);},2000);
statusTimer.unref();
export async function stopMeasurements(){await eqRta.close().catch(()=>{});}
async function shutdown(){await stopMeasurements();clearInterval(statusTimer);ears.close();xr18.close();database.close();access.close();library.close();adjustmentGroups.close();for(const ws of wss.clients)ws.terminate();wss.close();server.close();}
process.once("SIGINT",shutdown);
process.once("SIGTERM",shutdown);



