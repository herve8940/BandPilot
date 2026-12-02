import type {MixerModelId} from './mixer-models.js';
import type {RehearsalStatus,RehearsalTab} from './rehearsal-desk.js';

export const CONCERT_CHECK_ROUTE='/api/concert/check';
export type ConcertCheck={
 console:{
  model:MixerModelId;
  mode:'simulation'|'real';
  connected:boolean;
  main:'on'|'off'|'unknown';
  rehearsal:boolean;
 };
 reaper:{
  status:'unavailable'|'offline'|'update'|'ready'|'unknown';
  tabs:Pick<RehearsalTab,'id'|'number'|'title'|'saved'|'current'|'fileKey'>[];
  transport?:RehearsalStatus['transport'];
 };
 returns:{
  status:'unavailable'|'stopped'|'active';
  localAddress:boolean;
  prepared:number;
  connected:number;
 };
};
