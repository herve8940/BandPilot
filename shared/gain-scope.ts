export const GAIN_TARGETS = ['main','sends','gate','compressor'] as const;
export type GainTarget = typeof GAIN_TARGETS[number];
export type GainScope = {targets:GainTarget[]; excluded:number[]};
export const defaultGainScope = ():GainScope => ({targets:[...GAIN_TARGETS],excluded:[]});

export function validateGainScope(input:unknown,channels:number):GainScope {
 if(input===undefined)return defaultGainScope();
 const scope=input as GainScope|null;
 if(!scope||!Array.isArray(scope.targets)||!Array.isArray(scope.excluded)||
    scope.targets.some(t=>!GAIN_TARGETS.includes(t))||new Set(scope.targets).size!==scope.targets.length||
    scope.excluded.some(ch=>!Number.isInteger(ch)||ch<1||ch>channels)||new Set(scope.excluded).size!==scope.excluded.length)
  throw Error('Sélection de compensation invalide.');
 return {targets:[...scope.targets],excluded:[...scope.excluded]};
}
