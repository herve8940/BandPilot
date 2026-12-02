export const isAndroid=typeof window!=='undefined'&&!!(window as unknown as {BandPilotAndroid?:unknown}).BandPilotAndroid;

export const hasWebMidi=()=>typeof navigator!=='undefined'&&typeof navigator.requestMIDIAccess==='function';
export const showMidiControls=()=>!isAndroid||hasWebMidi();
