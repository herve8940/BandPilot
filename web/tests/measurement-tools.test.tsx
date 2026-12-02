import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {MIXER_MODELS} from '../../shared/mixer-models';
const {JSDOM}=createRequire(import.meta.url)('jsdom');
async function fixture(){const dom=new JSDOM('<div id="root"></div>',{url:'http://localhost'}),originals=new Map();let handler=async(_path:string,_options:any)=>({});const requests:any[]=[];
 for(const[k,v]of Object.entries({window:dom.window,document:dom.window.document,navigator:dom.window.navigator,localStorage:dom.window.localStorage,HTMLElement:dom.window.HTMLElement,IS_REACT_ACT_ENVIRONMENT:true,fetch:async(path:string,options:any)=>{requests.push({path,options});const value=await handler(path,options);return new Response(JSON.stringify(value));}})){originals.set(k,Object.getOwnPropertyDescriptor(globalThis,k));Object.defineProperty(globalThis,k,{configurable:true,writable:true,value:v});}
 const React=await import('react');originals.set('React',Object.getOwnPropertyDescriptor(globalThis,'React'));Object.defineProperty(globalThis,'React',{configurable:true,value:React});const {createRoot}=await import('react-dom/client'),root=createRoot(document.getElementById('root')!);
 return {React,dom,requests,handle:(f:typeof handler)=>handler=f,render:async(el:any)=>React.act(async()=>{root.render(el);await new Promise(r=>setTimeout(r,0));}),wait:async(ms=450)=>React.act(async()=>{await new Promise(r=>setTimeout(r,ms));}),click:async(label:string)=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent===label);assert.ok(b,label);await React.act(async()=>b.click());},async close(){await React.act(async()=>root.unmount());dom.window.close();for(const[k,v]of originals)v?Object.defineProperty(globalThis,k,v):delete(globalThis as any)[k];}};
}
test('EQ spectrum starts explicitly, freezes and compares only its source, restores on navigation, without audio writes',async()=>{
 const f=await fixture();try{const {EqView}=await import('../src/xair/views'),{INPUTS}=await import('../src/xair/strips');let bands=Array(100).fill(-40),frame=true;
 f.handle(async(path,options)=>path.endsWith('/start')?{token:'view',connectionId:1}:path.endsWith('/read')?{connectionId:1,frame:frame?{bands,at:Date.now()}:null}:{ok:true});
 const props={values:{'/ch/01/config/name':'Meine Stimme'},set:()=>assert.fail('audio write'),canWrite:false,confirmed:async()=>false,open:()=>{}};
 await f.render(<EqView {...props} strip={INPUTS[0]!}/>);assert.equal(f.requests.length,0);await f.click('Afficher le RTA');await f.wait();assert.equal(document.querySelectorAll('.spectrum-line').length,1);
 await f.click('Figer le spectre');await f.click('Garder comme référence');const held=document.querySelector('.spectrum-held')!.getAttribute('points');bands=Array(100).fill(-20);await f.wait();assert.equal(document.querySelector('.spectrum-held')!.getAttribute('points'),held);assert.ok(document.querySelector('.spectrum-reference-line'));
 await f.click('Reprendre le direct');frame=false;await f.wait();assert.equal(document.querySelector('.spectrum-line'),null);assert.ok(document.querySelector('.spectrum-reference-line'));
 await f.render(<EqView {...props} strip={INPUTS[1]!}/>);assert.equal(document.querySelector('.spectrum-reference-line'),null);assert.equal(document.querySelector('.spectrum-held'),null);assert.ok(f.requests.some(r=>r.path.endsWith('/stop')));assert.ok(f.requests.every(r=>r.path.startsWith('/api/eq-rta/')));
 }finally{await f.close();}
});
test('late RTA start is released after view change and unsupported models never start measurements',async()=>{
 const f=await fixture();try{const {EqView}=await import('../src/xair/views'),{INPUTS}=await import('../src/xair/strips'),{MixerModelContext}=await import('../src/MixerModel');let resolve!:(v:any)=>void;
 f.handle(async path=>path.endsWith('/start')?await new Promise(r=>resolve=r):{ok:true});const props={values:{},set:()=>{},canWrite:false,confirmed:async()=>false,open:()=>{}};
 await f.render(<EqView {...props} strip={INPUTS[0]!}/>);await f.click('Afficher le RTA');await f.render(<EqView {...props} strip={INPUTS[1]!}/>);await f.React.act(async()=>resolve({token:'late',connectionId:1}));assert.ok(f.requests.some(r=>r.path.endsWith('/stop')&&r.options.body.includes('late')));
 await f.render(<MixerModelContext.Provider value={MIXER_MODELS.X32}><EqView {...props} strip={INPUTS[0]!}/></MixerModelContext.Provider>);assert.equal(document.querySelector('.eq-spectrum-tools'),null);
 }finally{await f.close();}
});
test('dynamics history handles gate/bus mapping, duplicates, missing frames, freeze and connection reset',async()=>{
 const f=await fixture();try{const {GainReduction,reductionPath}=await import('../src/expert/GainReduction'),{INPUTS,BUSES}=await import('../src/xair/strips');let frame:any={gate:Array(16).fill(-4),comp:Array(16).fill(-6),bus:Array(6).fill(-8),lr:-2,at:Date.now()},connectionId=1;
 f.handle(async()=>({frame,connectionId}));await f.render(<GainReduction strip={INPUTS[0]!} kind="gate"/>);assert.match(document.body.textContent!,/-4.0 dB/);await f.click('Historique de réduction du gain');await f.wait(550);assert.ok(document.querySelector('.reduction-history svg path')?.getAttribute('d')?.includes('M'));
 await f.click('Figer l’historique');frame=null;await f.wait(550);assert.match(document.body.textContent!,/Historique figé/);assert.equal(document.querySelector('[role=meter]')?.getAttribute('aria-valuetext'),'Mesure indisponible');connectionId=2;await f.wait(550);assert.doesNotMatch(document.body.textContent!,/Historique figé/);
 frame={bus:Array(6).fill(-8),at:Date.now()};await f.render(<GainReduction strip={BUSES[1]!}/>);assert.match(document.body.textContent!,/-8.0 dB/);assert.equal(document.querySelector('.reduction-history'),null);
 const path=reductionPath([{at:1000,db:-3},{at:1500,db:null},{at:2000,db:-5},{at:4500,db:-2}],5000,15);assert.equal((path.match(/M/g)||[]).length,3,'gaps are not connected');
 assert.ok(f.requests.every(r=>r.path==='/api/dynamics'&&r.options.method===undefined));
 }finally{await f.close();}
});
test('measurement controls remain translated in five languages without changing a personal source name',async()=>{
 const f=await fixture();try{const {EqView}=await import('../src/xair/views'),{GainReduction}=await import('../src/expert/GainReduction'),{INPUTS}=await import('../src/xair/strips'),{setLanguage}=await import('../src/i18n');
 for(const[lang,label]of [['fr','Afficher le RTA'],['en','Show RTA'],['it','Mostra RTA'],['es','Mostrar RTA'],['de','RTA anzeigen']] as const){setLanguage(lang);await f.render(<><EqView strip={INPUTS[0]!} values={{'/ch/01/config/name':'Mein Mikro'}} set={()=>{}} canWrite={false} confirmed={async()=>false} open={()=>{}}/><GainReduction strip={INPUTS[0]!}/></>);assert.ok(document.body.textContent!.includes(label));assert.ok(document.body.textContent!.includes('Mein Mikro'));if(lang!=='fr')assert.ok(!document.body.textContent!.includes('Un seul analyseur est partagé'));}
 setLanguage('fr');
 }finally{await f.close();}
});

test('EQ dragging uses the visible chart coordinates on a short, wide screen',async()=>{
 const f=await fixture();
 try{
  const {EqView}=await import('../src/xair/views'),{INPUTS}=await import('../src/xair/strips');
  const edits:Record<string,unknown>={};
  const render=(canWrite:boolean,type=2)=>f.render(<EqView strip={INPUTS[0]!} values={{'/ch/01/eq/1/type':type}} set={(key,value)=>{edits[key]=value;}} canWrite={canWrite} confirmed={async()=>false} open={()=>{}}/>);
  await render(true);
  const graph=document.querySelector<SVGSVGElement>('.xm-eq-graph')!;
  graph.setPointerCapture=()=>{};
  const transform={a:.5,b:0,c:0,d:.5,inverse:()=>({a:2,b:0,c:0,d:2,e:-360,f:-160})};
  Object.defineProperty(graph,'getScreenCTM',{value:()=>transform});
  Object.defineProperty(graph,'createSVGPoint',{value:()=>({
   x:0,y:0,matrixTransform(m:ReturnType<typeof transform.inverse>){return {x:this.x*m.a+this.y*m.c+m.e,y:this.x*m.b+this.y*m.d+m.f};}
  })});
  const gesture=()=>f.React.act(async()=>{
   graph.querySelector('.xm-eq-node')!.dispatchEvent(new f.dom.window.MouseEvent('pointerdown',{bubbles:true}));
   for(const event of ['pointermove','pointerup'])graph.dispatchEvent(new f.dom.window.MouseEvent(event,{clientX:305,clientY:130,bubbles:true}));
  });
  await gesture();assert.deepEqual(edits,{'/ch/01/eq/1/f':.25,'/ch/01/eq/1/g':.7});
  delete edits['/ch/01/eq/1/g'];await render(true,0);await gesture();
  assert.deepEqual(edits,{'/ch/01/eq/1/f':.25});
  delete edits['/ch/01/eq/1/f'];await render(false);await gesture();
  assert.deepEqual(edits,{});
  transform.a=0;await render(true);await gesture();assert.deepEqual(edits,{});
 }finally{await f.close();}
});

test('a measured input peak opens a channel-specific preview; confirmation, undo and navigation stay scoped',async()=>{
 const f=await fixture();
 try{
  const proto=f.dom.window.HTMLDialogElement.prototype;proto.showModal=function(){this.open=true;};proto.close=function(){this.open=false;};
  const {EqView}=await import('../src/xair/views'),{INPUTS}=await import('../src/xair/strips');
  const changes=[{address:'/ch/07/eq/2/g',before:0,after:-2}];
  let selected:number|undefined;
  f.handle(async(path,options)=>{
   const body=JSON.parse(options.body??'{}');
   if(path.endsWith('/start'))return {token:'rta7',connectionId:1};
   if(path.endsWith('/read'))return {mode:'real',connectionId:1,frame:null,channelPeaks:[{anchor:55,bin:55,hz:928,at:Date.now(),db:-27,prominence:16}]};
   if(path.endsWith('/channel/preview')){assert.deepEqual(body,{token:'rta7',channel:7,anchor:55,...(selected?{band:selected}:{})});return {token:'notch7',changes,band:selected??2,hz:928,replacesBoost:!!selected};}
   if(path==='/api/console/apply'){assert.deepEqual(body,{token:'notch7',confirm:true});return {backupId:'back7'};}
   if(path==='/api/library/back7/preview')return {token:'undo7',changes};
   if(path==='/api/library/back7/apply')assert.deepEqual(body,{token:'undo7',confirm:true});
   return {ok:true};
  });
  const props={values:{'/ch/07/config/name':'Voix test'},set:()=>assert.fail('direct write'),canWrite:true,confirmed:async()=>false,open:()=>{}};
  await f.render(<EqView {...props} strip={INPUTS[6]!}/>);await f.click('Afficher le RTA');
  assert.ok(document.querySelector('.spectrum-peak'));await f.click('Prévisualiser sur cette tranche · 928 Hz');
  assert.match(document.querySelector('dialog')!.textContent!,/Canal 7 · Voix test/);
  assert.ok(!f.requests.some(r=>r.path.endsWith('/apply')));
  await f.click('Annuler, ne rien changer');selected=3;
  const selector=document.querySelector<HTMLSelectElement>('.channel-feedback select')!;
  await f.React.act(async()=>{selector.value='3';selector.dispatchEvent(new f.dom.window.Event('change',{bubbles:true}));});
  await f.click('Prévisualiser sur cette tranche · 928 Hz');assert.match(document.querySelector('dialog')!.textContent!,/accentuation actuelle/);
  await f.click('Appliquer sur ma console');await f.click('Annuler la dernière commande');await f.click('Appliquer sur ma console');
  assert.ok(f.requests.some(r=>r.path==='/api/library/back7/apply'));
  await f.render(<EqView {...props} strip={INPUTS[7]!}/>);assert.equal(document.querySelector('.spectrum-peak'),null);assert.doesNotMatch(document.body.textContent!,/928 Hz/);
 }finally{await f.close();}
});

test('microphone monitor pass requires a selected and confirmed pair, lists the cuts and restores the whole pass after stopping',async()=>{
 const f=await fixture();
 try{
  const {MicMonitorPass}=await import('../src/expert/MicMonitorPass');
  Object.defineProperty(document,'hidden',{configurable:true,value:false});
  f.dom.window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};f.dom.window.HTMLDialogElement.prototype.close=function(){this.open=false;};
  const cut={hz:922,bandHz:1000,beforeDb:1,afterDb:-1};
  let session='';
  f.handle(async(path,options)=>{
   const body=JSON.parse(options.body??'{}');
   if(path.endsWith('/target')){assert.equal(body.bus,2);return {linked:true};}
   if(path.endsWith('/arm')){assert.deepEqual(body,{token:'mic7',id:body.id,channel:7,bus:2,linked:true,confirm:true});session=body.id;return {active:true,cuts:[]};}
   if(path.endsWith('/pulse')||path.endsWith('/stop')){assert.equal(body.id,session);return {active:path.endsWith('/pulse'),cuts:[cut],backupId:'all-bands'};}
   if(path.endsWith('/preview'))return {token:'restore-all',changes:[{address:'/bus/1/geq/1k',before:-1,after:1}]};
   if(path.endsWith('/report')){assert.deepEqual(body,{token:'mic7',id:session,name:'Room A',position:''});return {id:'saved-pass'};}
   assert.equal(path,'/api/library/all-bands/apply');assert.deepEqual(body,{token:'restore-all',confirm:true});return {};
  });
  await f.render(<MicMonitorPass channel={7} name="Micro de mesure" outputs={2} values={{}} token="mic7" fresh canWrite/>);
  assert.equal(f.requests.length,0);assert.ok(document.querySelector<HTMLButtonElement>('button')!.disabled);
  const select=document.querySelector('select')!;assert.equal(select.options.length,3);
  await f.React.act(async()=>{select.value='2';select.dispatchEvent(new f.dom.window.Event('change',{bubbles:true}));});
  assert.ok(f.requests.every(r=>r.path.endsWith('/target')));
  await f.click('Armer la correction · Bus 1–2');assert.match(document.body.textContent!,/1000 Hz/);
  await f.click('Arrêter la correction · Bus 1–2');
  const room=document.querySelector('input')!;
  await f.React.act(async()=>{
   Object.getOwnPropertyDescriptor(f.dom.window.HTMLInputElement.prototype,'value')!.set!.call(room,'Room A');
   room.dispatchEvent(new f.dom.window.Event('input',{bubbles:true}));
  });
  await f.click('Enregistrer le relevé de retour');assert.match(document.body.textContent!,/Relevé enregistré/);
  await f.click('Annuler toute la passe');assert.ok(document.querySelector('dialog'));
  await f.click('Appliquer sur ma console');assert.match(document.body.textContent!,/Passe annulée/);
  assert.equal(f.requests.filter(r=>r.path.endsWith('/apply')).length,1);
 }finally{await f.close();}
});

test('hiding the armed microphone view stops the pass while its pulse is outstanding and a late reply cannot restart it',async()=>{
 const f=await fixture();try{
  const {MicMonitorPass}=await import('../src/expert/MicMonitorPass');
  let hidden=false;Object.defineProperty(document,'hidden',{configurable:true,get:()=>hidden});
  let release!:(value:object)=>void;
  f.handle(async path=>{
   if(path.endsWith('/target'))return {linked:false};
   if(path.endsWith('/pulse'))return new Promise<object>(resolve=>{release=resolve;});
   return {active:path.endsWith('/arm'),cuts:[]};
  });
  await f.render(<MicMonitorPass channel={3} name="Voix" outputs={4} values={{}} token="mic3" fresh canWrite/>);
  const select=document.querySelector('select')!;
  await f.React.act(async()=>{select.value='4';select.dispatchEvent(new f.dom.window.Event('change',{bubbles:true}));});
  await f.click('Armer la correction · Bus 4');
  await f.React.act(async()=>{hidden=true;document.dispatchEvent(new f.dom.window.Event('visibilitychange'));});
  assert.equal(f.requests.filter(r=>r.path.endsWith('/stop')).length,1);
  await f.React.act(async()=>{hidden=false;release({active:true,cuts:[]});});
  await f.wait(520);assert.equal(f.requests.filter(r=>r.path.endsWith('/pulse')).length,1);
  assert.doesNotMatch(document.body.textContent!,/Correction armée/);
 }finally{await f.close();}
});
