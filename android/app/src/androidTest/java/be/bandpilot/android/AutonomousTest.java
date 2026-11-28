package be.bandpilot.android;
import android.app.Activity;
import android.content.Intent;
import android.webkit.WebView;
import android.view.ViewGroup;
import android.view.View;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.json.*;
import java.net.*;
import java.io.*;
import java.nio.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.*;
import static org.junit.Assert.*;

@RunWith(AndroidJUnit4.class)
public class AutonomousTest {
 private Activity activity;private WebView web;
 private WebView find(View v){if(v instanceof WebView)return (WebView)v;if(v instanceof ViewGroup){ViewGroup g=(ViewGroup)v;for(int i=0;i<g.getChildCount();i++){WebView w=find(g.getChildAt(i));if(w!=null)return w;}}return null;}
 private String js(String script)throws Exception{CountDownLatch latch=new CountDownLatch(1);String[] result={null};InstrumentationRegistry.getInstrumentation().runOnMainSync(()->web.evaluateJavascript(script,s->{result[0]=s;latch.countDown();}));assertTrue("JavaScript timeout",latch.await(15,TimeUnit.SECONDS));return result[0];}
 private void waitFor(String expression)throws Exception{for(int i=0;i<180;i++){if("true".equals(js(expression)))return;Thread.sleep(150);}fail("UI not ready: "+expression+"\n"+js("document.body.innerText.slice(-2500)"));}
 private void reload()throws Exception{js("window.__testReloadPending=true;location.reload()");waitFor("!window.__testReloadPending && !!document.querySelector('.studio')");}
 private JSONObject api(String endpoint,JSONObject body)throws Exception{
  HttpURLConnection c=(HttpURLConnection)new URL("http://127.0.0.1:"+EngineService.readyPort()+endpoint).openConnection();c.setRequestProperty("X-BandPilot-Native-Token",EngineService.token);c.setReadTimeout(30000);
  if(body!=null){c.setRequestMethod("POST");c.setDoOutput(true);c.setRequestProperty("Content-Type","application/json");c.getOutputStream().write(body.toString().getBytes(StandardCharsets.UTF_8));}
  int code=c.getResponseCode();InputStream in=code<400?c.getInputStream():c.getErrorStream();ByteArrayOutputStream bytes=new ByteArrayOutputStream();byte[] buffer=new byte[4096];int n;while((n=in.read(buffer))!=-1)bytes.write(buffer,0,n);String text=bytes.toString("UTF-8");c.disconnect();assertTrue(endpoint+": "+text,code<400);return new JSONObject(text);
 }
 private void startApp()throws Exception{
  // The first-launch permission dialog must not obscure the UI under test.
  if(android.os.Build.VERSION.SDK_INT>=33)InstrumentationRegistry.getInstrumentation().getUiAutomation().grantRuntimePermission(InstrumentationRegistry.getInstrumentation().getTargetContext().getPackageName(),android.Manifest.permission.POST_NOTIFICATIONS);
  Intent launch=new Intent(InstrumentationRegistry.getInstrumentation().getTargetContext(),MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
  activity=InstrumentationRegistry.getInstrumentation().startActivitySync(launch);
  InstrumentationRegistry.getInstrumentation().runOnMainSync(()->web=find(activity.getWindow().getDecorView()));
  waitFor("!!document.querySelector('.studio')");
 }
 @Test public void xr16DirectUdp()throws Exception{
  startApp();
  js("document.querySelector('button[title=\"Réglages\"]').click()");
  waitFor("!!document.querySelector('#bp-connection select option[value=XR16]')");
  try(Mixer mixer=new Mixer("XR16")){
   JSONObject config=new JSONObject().put("mode","real").put("host","127.0.0.1").put("port",10024).put("enableWrites",true);
   JSONObject status=api("/api/connection",config).getJSONObject("status");
   assertTrue(status.getBoolean("connected"));
   JSONObject profile=status.getJSONObject("profile");
   assertEquals("XR16",profile.getString("id"));assertEquals(16,profile.getInt("channels"));
   assertEquals(8,profile.getInt("micPreamps"));assertEquals(6,profile.getInt("buses"));
   assertEquals(4,profile.getInt("monitorOutputs"));assertEquals("stereo",profile.getString("usbRecorder"));
   assertEquals(0,profile.getInt("usbChannels"));
   for(String output:new String[]{"/routing/main/01/src","/routing/main/02/src","/routing/aux/04/src"})
    assertEquals(1,api("/api/console/parameters?prefix="+output,null).getJSONArray("parameters").length());
   assertEquals(0,api("/api/console/parameters?prefix=/routing/aux/05/",null).getJSONArray("parameters").length());
   assertEquals(0,api("/api/console/parameters?prefix=/headamp/09/",null).getJSONArray("parameters").length());
   JSONObject preview=api("/api/console/preview",new JSONObject().put("values",new JSONObject().put("/ch/16/eq/1/g",3)));
   api("/api/console/apply",new JSONObject().put("token",preview.getString("token")).put("confirm",true));
   assertTrue(((Number)mixer.values.get("/ch/16/eq/1/g")).doubleValue()>.5);
  }finally{
   api("/api/connection",new JSONObject().put("mode","simulation").put("model","XR16"));
  }
 }
 @Test public void offlineAppAndDirectUdp()throws Exception{
  startApp();
  InstrumentationRegistry.getInstrumentation().runOnMainSync(()->{assertTrue("Keep the test emulator unlocked and the app in front",activity.hasWindowFocus());web.requestFocus();});
  js("document.querySelector('button[title=\"Réglages\"]').click()");
  waitFor("!!document.querySelector('#bp-connection')");
  assertEquals("true",js("document.documentElement.scrollWidth <= window.innerWidth+2"));
  api("/api/connection",new JSONObject().put("mode","simulation").put("host","127.0.0.1").put("enableWrites",false));
  assertEquals("true",js("!!window.BandPilotAndroid && document.documentElement.dataset.platform==='android'"));
  libraryPresets();
  liveConsole();
  assertEquals("false",js("[...document.querySelectorAll('.rail-space-btn')].some(b=>b.textContent.includes('Enregistrer et réécouter'))"));
  HttpURLConnection unauth=(HttpURLConnection)new URL("http://127.0.0.1:"+EngineService.readyPort()+"/api/status").openConnection();assertEquals(403,unauth.getResponseCode());unauth.disconnect();
  js("document.querySelector('button[title=\"Balance\"]').click()");waitFor("!!document.querySelector('.balance-blank')");
  js("document.querySelector('.balance-blank').click()");waitFor("!!document.querySelector('.coach-dialog[open]')");
  js("document.querySelector('.coach-dialog button.primary').click()");waitFor("!!document.querySelector('.coach-inputs')");
  int before=Integer.parseInt(js("document.querySelectorAll('.coach-input2').length"));
  js("[...document.querySelectorAll('.coach-actions button')].find(b=>b.textContent.trim()==='Ajouter un instrument').click()");waitFor("document.querySelectorAll('.coach-input2').length==="+(before+1));
  js("(()=>{const row=[...document.querySelectorAll('.coach-input2')].at(-1),s=row.querySelectorAll('select')[1];s.value='bass-di';s.dispatchEvent(new Event('change',{bubbles:true}));})()");
  js("(()=>{const i=[...document.querySelectorAll('.coach-input2 input')].at(-1);Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(i,'Basse Éric');i.dispatchEvent(new Event('input',{bubbles:true}));})()");
  waitFor("[...document.querySelectorAll('.coach-input2 input')].at(-1)?.value==='Basse Éric'");
  js("[...document.querySelectorAll('.coach-input2 .apply')].at(-1).click()");waitFor("!!document.querySelector('.coach-dialog[open]')");
  js("[...document.querySelectorAll('.coach-dialog button')].find(b=>b.textContent.trim()==='Essayer en simulation').click()");waitFor("!document.querySelector('.coach-dialog')&&!!document.querySelector('.coach-toast [role=status]')");
  JSONObject profile=api("/api/coach",null).getJSONObject("profile");JSONArray inputs=profile.getJSONArray("inputs");int channel=inputs.getJSONObject(inputs.length()-1).getInt("channel");assertEquals("Basse Éric",inputs.getJSONObject(inputs.length()-1).getString("name"));
  js("document.querySelector('.balance-tools summary').click()");
  js("[...document.querySelectorAll('.coach-shortcuts button')].find(b=>b.textContent.trim()==='Effets par instrument').click()");waitFor("!!document.querySelector('.vocal-kit fieldset')");
  js("(()=>{const level=document.querySelector('[aria-label=\"Dosage en façade\"]');level.value='-18';level.dispatchEvent(new Event('change',{bubbles:true}));})()");
  js("[...document.querySelectorAll('.vocal-kit button')].find(b=>b.textContent.trim()==='Préparer mon ambiance').click()");waitFor("!!document.querySelector('.vocal-preview')");
  try(Mixer mixer=new Mixer()){
   JSONObject config=new JSONObject().put("mode","real").put("host","127.0.0.1").put("port",10024).put("enableWrites",true);
   api("/api/connection",config);JSONObject preview=api("/api/coach/prepare",new JSONObject().put("channel",channel));
   api("/api/coach/apply",new JSONObject().put("token",preview.getString("token")).put("confirm",true));
   assertEquals("Basse Eric",mixer.values.get(String.format(java.util.Locale.US,"/ch/%02d/config/name",channel)));
   assertTrue("No UDP writes",mixer.writes>5);
   api("/api/android/suspend",new JSONObject());assertFalse(api("/api/status",null).getBoolean("writesEnabled"));
   api("/api/connection",new JSONObject().put("mode","simulation").put("host","127.0.0.1").put("enableWrites",false));
  }
  String runtimeVersion=api("/api/diagnostics/report",null).getJSONObject("app").getString("version");
  // Debug and release variants embed the same runtime; only the APK adds -debug.
  assertEquals(BuildConfig.VERSION_NAME.replaceFirst("-debug$",""),runtimeVersion);
  assertEquals("true",js("typeof window.bandpilotSupport.installUpdate==='function' && typeof window.bandpilotSupport.exportLogs==='function'"));
  js("document.querySelector('.support-open').click()");waitFor("!!document.querySelector('.support-dialog[open]')");
  String[] discordChannels={"1570534770297806888","1571098590925955082","1570534825700368424","1570534866049699882"};
  for(String id:discordChannels)assertEquals("Android opens Discord through the external-browser handler","true",js("!!document.querySelector('.support-dialog a[href=\"https://discord.com/channels/1570533717917573260/"+id+"\"][target=\"_self\"]')"));
  assertEquals("true",js("!!document.querySelector('.support-dialog a[href=\"https://discord.gg/FtWwEPmwE7\"]')"));
  js("(()=>{const i=document.querySelector('.support-dialog input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(i,'Test Android @everyone 192.0.2.1');i.dispatchEvent(new Event('input',{bubbles:true}));})()");
  waitFor("!!document.querySelector('.discord-preview')");
  waitFor("document.querySelector('.discord-preview').value.includes('"+runtimeVersion+"') && document.querySelector('.discord-preview').value.includes('Android')");
  assertEquals("false",js("/@everyone|192\\.0\\.2\\.1/.test(document.querySelector('.discord-preview').value)"));
  js("[...document.querySelectorAll('.discord-incident button')].find(b=>b.textContent.trim()==='Copier le message Discord').click()");
  waitFor("document.querySelector('.discord-incident [role=status]')?.textContent.includes('Message copié')");
  String[] copied={null};
  InstrumentationRegistry.getInstrumentation().runOnMainSync(()->{android.content.ClipboardManager clipboard=activity.getSystemService(android.content.ClipboardManager.class);android.content.ClipData clip=clipboard.getPrimaryClip();assertNotNull("Keep the test emulator unlocked for native clipboard access",clip);copied[0]=clip.getItemAt(0).coerceToText(activity).toString();});
  assertEquals("The native clipboard receives exactly the reviewed Discord message",new JSONArray("["+js("document.querySelector('.discord-preview').value")+"]").getString(0),copied[0]);
  js("[...document.querySelectorAll('.support-dialog button')].find(b=>b.textContent.trim()==='Afficher les logs').click()");waitFor("!!document.querySelector('.support-dialog pre')");
  assertTrue(js("document.querySelector('.support-dialog pre').textContent").contains("android.engine_start"));
  assertTrue(api("/api/android/update/status",null).has("automaticEnabled"));
  reload();
  assertEquals("Basse Éric",api("/api/coach",null).getJSONObject("profile").getJSONArray("inputs").getJSONObject(inputs.length()-1).getString("name"));
 }
 private void liveConsole()throws Exception{
  JSONObject before=api("/api/console/fx?slot=1",null);
  // Synthetic stereo delay: float controls and three integer enums in the native order.
  JSONArray parameters=new JSONArray();double[] vals={1,(500.0-1)/2999,0,4,4,.5,.5,.8,.5,.2,.2,.8};
  for(int i=0;i<vals.length;i++)parameters.put(new JSONObject().put("type",i>=2&&i<=4?"i":"f").put("value",vals[i]));
  JSONObject wanted=new JSONObject().put("slot",1).put("algorithm",10).put("parameters",parameters);
  JSONObject preview=api("/api/library/fx-edit/preview",new JSONObject().put("expected",before).put("data",wanted));
  JSONObject result=api("/api/library/fx-edit/apply",new JSONObject().put("token",preview.getString("token")).put("confirm",true));
  assertEquals(10,api("/api/console/fx?slot=1",null).getInt("algorithm"));
  JSONObject undo=api("/api/library/"+result.getString("backupId")+"/preview",new JSONObject());
  api("/api/library/"+result.getString("backupId")+"/apply",new JSONObject().put("token",undo.getString("token")).put("confirm",true));
  assertEquals(before.toString(),api("/api/console/fx?slot=1",null).toString());
  JSONObject copy=api("/api/monitor/copy/preview",new JSONObject().put("source",1).put("target",3));
  assertTrue(copy.getJSONArray("changes").length()>0);
  JSONObject copied=api("/api/monitor/copy/apply",new JSONObject().put("token",copy.getString("token")).put("confirm",true));
  JSONObject restore=api("/api/library/"+copied.getString("backupId")+"/preview",new JSONObject());
  api("/api/library/"+copied.getString("backupId")+"/apply",new JSONObject().put("token",restore.getString("token")).put("confirm",true));
  JSONObject pair=api("/api/console/preview",new JSONObject().put("values",new JSONObject().put("/config/buslink/1-2",1)));
  api("/api/console/apply",new JSONObject().put("token",pair.getString("token")).put("confirm",true));
  JSONObject sharing=api("/api/ears-share/musicians",new JSONObject().put("name","Android stereo test").put("bus",1).put("stereo",true));
  assertTrue(sharing.toString().contains("Android stereo test"));
  JSONObject unpair=api("/api/console/preview",new JSONObject().put("values",new JSONObject().put("/config/buslink/1-2",0)));
  api("/api/console/apply",new JSONObject().put("token",unpair.getString("token")).put("confirm",true));
 }
 private void libraryPresets()throws Exception{
  assertEquals("true",js("typeof window.bandpilotFiles.save==='function'"));
  js("document.querySelector('button[title=\"Sauvegarder ou rappeler une scène\"]').click()");
  waitFor("!!document.querySelector('.preset-save:not([disabled])')");
  js("[...document.querySelectorAll('.library-nav button')].find(b=>b.textContent.includes('Presets par piste')).click()");
  js("(()=>{const input=document.querySelector('.preset-save input:not([type=checkbox])');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'Android preset test');input.dispatchEvent(new Event('input',{bubbles:true}));const boxes=document.querySelectorAll('.preset-save input[type=checkbox]');boxes[1].click();boxes[2].click();})()");
  js("document.querySelector('.preset-save button.primary').click()");
  waitFor("document.body.textContent.includes('Preset sauvegardé dans ta bibliothèque.') && !document.querySelector('.preset-save').disabled");
  js("window.__libraryPreset=null;fetch('/api/library').then(r=>r.json()).then(rows=>{window.__libraryPreset=rows.find(e=>e.kind==='channel-preset'&&e.name==='Android preset test')})");
  waitFor("!!window.__libraryPreset");
  assertEquals("\"eq\"",js("window.__libraryPreset.data.sections.join(',')"));
  js("(()=>{const input=document.querySelector('.scene-import-toolbar input'),data=new DataTransfer();data.items.add(new File([JSON.stringify({...window.__libraryPreset,name:'Android imported preset'})],'preset.json',{type:'application/json'}));input.files=data.files;input.dispatchEvent(new Event('change',{bubbles:true}));})()");
  waitFor("[...document.querySelectorAll('.preset-row h4')].some(e=>e.textContent==='Android imported preset') && !document.querySelector('.preset-save').disabled");
  js("[...document.querySelectorAll('.preset-row')].find(e=>e.querySelector('h4').textContent==='Android imported preset').querySelector('.preset-card-actions > button').click()");
  js("(()=>{const select=document.querySelector('.preset-row select');select.value='7';select.dispatchEvent(new Event('change',{bubbles:true}));})()");
  js("document.querySelector('.preset-row button.primary').click()");
  waitFor("!!document.querySelector('.coach-dialog[open]')");
  assertTrue(js("document.querySelector('.coach-dialog').textContent").contains("Canal 7"));
  js("document.querySelector('.coach-dialog button.primary').click()");
  waitFor("!document.querySelector('.coach-dialog') && document.body.textContent.includes('Preset appliqué.')");
  JSONObject scene=api("/api/library",new JSONObject().put("kind","scene").put("name","Android scene test").put("complete",true));
  assertEquals(2,scene.getJSONObject("data").getInt("version"));
  JSONObject values=scene.getJSONObject("data").getJSONObject("values");
  assertEquals(0,values.getInt("/headamp/07/phantom"));
  assertEquals(.5,values.getDouble("/ch/07/mix/fader"),.00001);
  reload();
  js("document.querySelector('button[title=\"Sauvegarder ou rappeler une scène\"]').click()");
  waitFor("document.body.textContent.includes('Android scene test') && document.body.textContent.includes('Android imported preset')");
  assertEquals("true",js("document.documentElement.scrollWidth <= window.innerWidth+2"));
 }
 // Actual UDP sockets inside Android. No PC or physical mixer participates.
 static final class Mixer implements AutoCloseable{
  final DatagramSocket socket;final Thread worker;volatile boolean running=true;volatile int writes;final Map<String,Object> values=new ConcurrentHashMap<>();
  Mixer()throws Exception{this("XR18");}
  Mixer(String model)throws Exception{socket=new DatagramSocket(10024,InetAddress.getByName("127.0.0.1"));worker=new Thread(()->{while(running)try{byte[] data=new byte[8192];DatagramPacket packet=new DatagramPacket(data,data.length);socket.receive(packet);ByteBuffer b=ByteBuffer.wrap(data,0,packet.getLength()).order(ByteOrder.BIG_ENDIAN);String address=string(b),tags=string(b);Object value=null;if(tags.length()>1){char t=tags.charAt(1);if(t=='s')value=string(b);else if(t=='f')value=b.getFloat();else if(t=='i')value=b.getInt();}
   byte[] reply;
   if(address.equals("/info")||address.equals("/xinfo"))reply=message(address,"127.0.0.1","Android fixture",model,"1.18");
   else if(address.equals("/xremote")||address.startsWith("/subscribe"))continue;
   else{if(value!=null){values.put(address,value);writes++;}Object current=values.getOrDefault(address,address.endsWith("/config/name")?"":0f);reply=message(address,current);}
   socket.send(new DatagramPacket(reply,reply.length,packet.getAddress(),packet.getPort()));
  }catch(Exception e){if(running)throw new RuntimeException(e);}},"Android-OSC-fixture");worker.start();}
  static String string(ByteBuffer b){ByteArrayOutputStream out=new ByteArrayOutputStream();byte c;while((c=b.get())!=0)out.write(c);while(b.position()%4!=0)b.get();return new String(out.toByteArray(),StandardCharsets.UTF_8);}
  static void str(ByteArrayOutputStream b,String s)throws Exception{b.write(s.getBytes(StandardCharsets.UTF_8));b.write(0);while(b.size()%4!=0)b.write(0);}
  static byte[] message(String address,Object...args)throws Exception{ByteArrayOutputStream out=new ByteArrayOutputStream();str(out,address);String tags=",";for(Object value:args)tags+=value instanceof String?"s":value instanceof Integer?"i":"f";str(out,tags);for(Object value:args){if(value instanceof String)str(out,(String)value);else out.write(ByteBuffer.allocate(4).order(ByteOrder.BIG_ENDIAN).putInt(value instanceof Integer?(Integer)value:Float.floatToIntBits(((Number)value).floatValue())).array());}return out.toByteArray();}
  public void close()throws Exception{running=false;socket.close();worker.join(2000);}
 }
}
