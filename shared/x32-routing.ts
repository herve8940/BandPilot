/** Internal mix routes only. Physical output patching, AES50 and preamp routes are different. */
export const X32_MATRIX_SOURCES=[...Array.from({length:16},(_,i)=>'/bus/'+(i+1)),'/lr','/main/m'] as const;
export const X32_ASSIGN_SOURCES=[...Array.from({length:32},(_,i)=>'/ch/'+String(i+1).padStart(2,'0')),...X32_MATRIX_SOURCES.slice(0,16)];
export const X32_MAIN_ASSIGN=/^\/(?:ch\/(?:0[1-9]|[12][0-9]|3[0-2])|bus\/(?:[1-9]|1[0-6]))\/mix\/(?:lr|mono|mlevel)$/;
export const X32_MATRIX_SEND=/^\/(?:bus\/(?:[1-9]|1[0-6])|lr|main\/m)\/mix\/0[1-6]\/(?:on|level)$/;
export const x32ConfirmedRoute=(address:string)=>X32_MAIN_ASSIGN.test(address)||X32_MATRIX_SEND.test(address);
