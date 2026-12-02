import type {ConcertCheck} from '../shared/concert-check.js';
import type {XR18} from './xr18.js';
import type {RehearsalDesk} from './rehearsal-desk.js';

type Mixer=Pick<XR18,'status'|'isRehearsal'|'connectionId'|'readParameter'|'supports'>;
type Returns={running:boolean;port:number;addresses:readonly string[];clients:number;shares:readonly unknown[]};

/** Fresh mute read, no console parameters written. The rest is metadata for this manual snapshot. */
export async function concertCheck(
 mixer:Mixer,desktopDesk:Pick<RehearsalDesk,'state'>|null,returnsStatus:()=>Returns,
):Promise<ConcertCheck>{
 const initial=mixer.status(),generation=mixer.connectionId();
 const rawMain=initial.connected&&mixer.supports('/lr/mix/on')
  ?mixer.readParameter('/lr/mix/on').catch(()=>undefined):Promise.resolve(undefined);
 const reaper:Promise<ConcertCheck['reaper']>=desktopDesk?desktopDesk.state(undefined,false,undefined,true).then(({bridge,tabs,transport})=>({
  status:bridge,transport,tabs:tabs.map(({id,number,title,saved,current,fileKey})=>({id,number,title,saved,current,fileKey})),
 })).catch(()=>({status:'unknown',tabs:[]})):Promise.resolve({status:'unavailable',tabs:[]});
 const [value,reaperResult]=await Promise.all([rawMain,reaper]);
 const live=mixer.status(),valid=live.connected&&mixer.connectionId()===generation&&initial.mode===live.mode&&initial.model===live.model;
 const main=valid&&value===1?'on':valid&&value===0?'off':'unknown';

 // The return QR server is only exposed for the X-AIR/M-AIR family; active is not proof of patch/signal/Wi-Fi.
 const qr=live.profile.family==='xair'?returnsStatus():undefined;
 const returns:ConcertCheck['returns']=qr?{
  status:qr.running?'active':'stopped',localAddress:qr.running&&!!qr.port&&qr.addresses.length>0,
  prepared:qr.shares.length,connected:qr.running?qr.clients:0,
 }:{status:'unavailable',localAddress:false,prepared:0,connected:0};
 return {console:{model:live.model,mode:live.mode,connected:live.connected,main,rehearsal:mixer.isRehearsal()},reaper:reaperResult,returns};
}
