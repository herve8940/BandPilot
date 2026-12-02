// One soundcheck pass. Limits apply to distinct GEQ bands, including stereo pairs.
export const RING_OUT={durationMs:60000,maxBands:6,cutDb:2} as const;
export type MonitorCut={hz:number;bandHz:number;beforeDb:number;afterDb:number};
export type MonitorPassState={active:boolean;cuts:MonitorCut[];backupId?:string;partial?:boolean};

export type MonitorReport={
 version:1;model:string;measuredAt:string;channel:number;buses:number[];position:string;partial:boolean;
 peaks:{hz:number;bandHz:number;prominenceDb:number}[];
};
