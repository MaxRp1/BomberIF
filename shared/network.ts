import { MOVEMENT_SYNC_INTERVAL_MS } from './constants'
import type { MoveDTO } from './dto'

export type MovementState = Pick<MoveDTO,'m'|'s'|'h'>
export type MovementSendMode = 'none'|'snapshot'|'reliable'

// Primeiro pacote, parada, retomada, direção e estado de carregar bomba
// são transições confiáveis. A velocidade pode variar por quadro (vírus),
// por isso ela acompanha os snapshots sem disparar uma fila confiável.
export function movementSendMode(now:number,lastSentAt:number,
  previous:MovementState|null,next:MovementState):MovementSendMode {
  if(!previous||next.m===0||previous.m!==next.m||
     previous.s!==next.s||previous.h!==next.h)return 'reliable'
  return now-lastSentAt>=MOVEMENT_SYNC_INTERVAL_MS?'snapshot':'none'
}

export function isVolatileMovement(dto:Pick<MoveDTO,'m'|'snapshot'>):boolean {
  return dto.m===1&&dto.snapshot===true
}
