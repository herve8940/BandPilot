declare module 'multicast-dns' {
 import {EventEmitter} from 'node:events';
 export default function multicastDNS():EventEmitter & {destroy():void};
}
