/** Exercise the packaged UI with a disposable console and synthetic MIDI ports. */
module.exports=async function liveIntegrationsSmoke(win,wait){
 const js=(fn,...args)=>win.webContents.executeJavaScript('('+fn.toString()+')('+args.map(arg=>JSON.stringify(arg)).join(',')+')');
 const api=(path,body)=>js(async(path,body)=>{
  const response=await fetch(path,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{});
  const data=await response.json();
  if(!response.ok)throw Error(data.error);return data;
 },path,body??null);
 const click=async(selector,label)=>{
  const target='[...document.querySelectorAll('+JSON.stringify(selector)+')].find(e=>!e.disabled&&e.textContent.trim()==='+JSON.stringify(label)+')';
  await wait('!!('+target+')');await win.webContents.executeJavaScript(target+'.click()');
 };
 const change=(selector,value)=>js((selector,value)=>{
  const el=document.querySelector(selector);
  Object.getOwnPropertyDescriptor(el instanceof HTMLSelectElement?HTMLSelectElement.prototype:HTMLInputElement.prototype,'value').set.call(el,value);
  el.dispatchEvent(new Event(el instanceof HTMLSelectElement?'change':'input',{bubbles:true}));
 },selector,value);
 const read=async address=>(await api('/api/console/parameters?prefix='+encodeURIComponent(address))).parameters.find(p=>p.address===address)?.state?.value;
 if((await api('/api/status')).mode!=='simulation')throw Error('Simulation required');
 const values={'/ch/01/config/name':'Vocal','/headamp/01/gain':0,'/ch/01/mix/fader':-12,'/ch/01/mix/on':1};
 const prep=await api('/api/console/preview',{values});await api('/api/console/apply',{token:prep.token,confirm:true});
 await js(()=>{document.querySelector('.quick-tools:not([open]) summary')?.click();});
 await click('.quick-tools button','MIDI');
 await wait("!!document.querySelector('.xs2-tabs')");
 await click('.xs2-tabs button','Mélangeur');
 await wait("!!document.querySelector('.gain-fader-notice') || !![...document.querySelectorAll('button')].find(e=>e.textContent==='Gains / trims')");
 await js(()=>{
  document.querySelector('details.mix-preparation:has(input[type=number])').open=true;
  const box=[...document.querySelectorAll('label')].find(e=>e.textContent.includes('Compenser les gains sur toutes les entrées')).querySelector('input');
  box.click();
 });
 await wait("[...document.querySelectorAll('label')].find(e=>e.textContent.includes('Compenser les gains sur toutes les entrées'))?.querySelector('input')?.checked");
 await wait("!!document.querySelector('[data-live-gain]')");
 await js(()=>{window.confirm=()=>true;});
 await click('button','Gains / trims');
 await wait("!!document.querySelector('.gain-fader-steps button[aria-label$=\" +\"]:not(:disabled)')");
 await js(()=>document.querySelector('.gain-fader-steps button[aria-label$=" +"]').click());
 await wait("fetch('/api/library').then(r=>r.json()).then(es=>es.some(e=>e.kind==='mix-preparation-backup'))");
 if(Math.abs(await read('/ch/01/mix/fader')-0.46875)>0.0001)throw Error('Gain gesture did not compensate channel fader');
 await click('.xs2-tabs button','MIDI');
 await js(()=>{
  const input=Object.assign(new EventTarget(),{id:'synthetic-in',name:'Test in',state:'connected',open:async()=>{},close:async()=>{}});
  const sent=[];const output={id:'synthetic-out',name:'Test out',state:'connected',open:async()=>{},close:async()=>{},send:bytes=>sent.push(bytes)};
  const access=Object.assign(new EventTarget(),{inputs:new Map([[input.id,input]]),outputs:new Map([[output.id,output]])});
  Object.defineProperty(navigator,'requestMIDIAccess',{configurable:true,value:async options=>{if(!options.sysex)throw Error('Expected MCU SysEx');return access;}});
  window.testMcu={sent,input};
  const menu=[...document.querySelectorAll('select')].find(el=>[...el.options].some(o=>o.value==='mcu'));menu.value='mcu';menu.dispatchEvent(new Event('change',{bubbles:true}));
 });
 await click('button','Choisir les ports MIDI');
 await wait("!!document.querySelector('option[value=synthetic-in]')");
 await change('select:has(option[value=synthetic-in])','synthetic-in');await change('select:has(option[value=synthetic-out])','synthetic-out');
 await click('button','Activer la surface');
 await wait('window.testMcu.sent.some(b=>b[0]===240&&b[5]===18)&&window.testMcu.sent.some(b=>b[0]===224)&&window.testMcu.sent.some(b=>b[0]===208)');
 await js(()=>{const ev=new Event('midimessage');Object.defineProperty(ev,'data',{value:Uint8Array.from([0x90,0x10,127])});window.testMcu.input.dispatchEvent(ev);});
 await wait("fetch('/api/console/parameters?prefix=/ch/01/mix/on').then(r=>r.json()).then(d=>d.parameters[0]?.state.value===0)");
 await click('button','Désactiver la surface');
 await click('.xs2-tabs button','Mélangeur');
 const radio='details.mix-preparation:has(option[value=ulxd])';
 await js(selector=>{document.querySelector(selector).open=true;},radio);
 await change(radio+' input','127.0.0.1');
 await click(radio+' button','Affecter à la tranche');
 await wait("[...document.querySelectorAll('.xs2-strip small')].some(e=>e.textContent.includes('−67')||e.textContent.includes('-67 dBm'))");
 await click(radio+' button','Retirer');
 const captured=await api('/api/library/capture-portable',{model:'XR18',name:'Smoke portable'});
 await api('/api/connection',{mode:'simulation',model:'X32',host:'127.0.0.1',enableWrites:false});
 await wait("!document.querySelector('[data-live-gain]')");
 await js(()=>document.querySelector('button[title="Sauvegarder ou rappeler une scène"]').click());
 await wait("!!document.querySelector('.portable-scene-list')");
 await click('.portable-scene-list button','Affecter les pistes');
 await wait("!!document.querySelector('.portable-mapping select')");
 await change('.portable-mapping select','31');
 await js(()=>document.querySelector('.portable-toggle input').click());
 await click('button','Prévisualiser le rappel portable');
 await wait("!!document.querySelector('.coach-dialog[open] button.primary')");
 await js(()=>document.querySelector('.coach-dialog button.primary').click());
 await wait("fetch('/api/console/parameters?prefix=/ch/31/config/name').then(r=>r.json()).then(d=>d.parameters[0]?.state.value==='Vocal')");
 if(!captured.id)throw Error('Missing scene');
 console.log('Packaged simulation passed: live gain, MCU motor/LCD/meter and mute, wireless strip and portable X32 recall.');
};
