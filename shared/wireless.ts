export type ReceiverKind='ulxd'|'ewdx'|'qlxd'|'slxd';
export type RadioBinding={kind:ReceiverKind;host:string;slot:number;channel:number;port?:number;service?:string};
export type RadioReading={battery:number|null;batteryMax:5|100;rssi:number|null;rfScale?:number};
export type FoundRadio={kind:'ewdx';host:string;port:number;service:string;name:string};
export const radioSlots=(kind:ReceiverKind)=>kind==='ulxd'?4:kind==='qlxd'?1:2;
export const lowRadioBattery=(r:RadioReading)=>r.battery!==null&&r.battery/r.batteryMax<=.2;
export type RadioStrip=RadioBinding&RadioReading;
export type RadioSnapshot={scope:string;strips:RadioStrip[]};
