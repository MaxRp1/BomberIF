// Rian (aluno de BSI, sprite 1): Garbage Collector.
// Remove instantaneamente as bombas ainda armadas de TODA a sala, sem detonar.
export const RIAN_SPRITE_ID=1
export const RIAN_GC_COOLDOWN_MS=25000
export const RIAN_GC_FLASH_MS=900

// Usada por servidor e testes: não considera explosões em andamento.
export function canGarbageCollect(hasActiveBombs:boolean):boolean {
  return hasActiveBombs
}

export function isFreshGarbageEpoch(requested:unknown,current:number):boolean {
  return (requested===undefined && current===0) ||
    (Number.isSafeInteger(requested) && requested===current)
}
