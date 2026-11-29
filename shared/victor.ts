// Rock de Garagem: cada bomba recebe um tempo-base próprio, sorteado pelo servidor.
import type { PlaceBombDTO } from './dto'

export const VICTOR_SPRITE_ID = 5
export const VICTOR_FUSE_OPTIONS_MS = [1500, 2000, 3000, 4000, 4500] as const
export type VictorFuseMs = typeof VICTOR_FUSE_OPTIONS_MS[number]

export function rollVictorFuse(random:()=>number = Math.random):VictorFuseMs {
  const index = Math.floor(random() * VICTOR_FUSE_OPTIONS_MS.length)
  return VICTOR_FUSE_OPTIONS_MS[index] ?? 3000
}

export function isVictorFuseMs(value:unknown):value is VictorFuseMs {
  return VICTOR_FUSE_OPTIONS_MS.some(ms=>ms===value)
}

export function confirmedVictorFuse(value:unknown):VictorFuseMs {
  return isVictorFuseMs(value) ? value : 3000
}

// O sprite efetivo vem do socket, nunca do DTO enviado pelo cliente.
export function stampVictorFuse(dto:PlaceBombDTO,sprite:number,random:()=>number = Math.random):void {
  if(sprite===VICTOR_SPRITE_ID)dto.victorFuseMs=rollVictorFuse(random)
  else delete dto.victorFuseMs
}

export function bombFuseDuration(baseMultiplier:number,actionMultiplier:number,victorFuseMs?:VictorFuseMs):number {
  return (victorFuseMs ?? 3000 * baseMultiplier) * actionMultiplier
}
