import type { SIDES } from './dto'

export const PIBUWR_SPRITE_ID=12
export const PIBUWR_WINDUP_MS=500
export const PIBUWR_STEP_MS=100
export const PIBUWR_RECHARGE_MS=3000
export const PIBUWR_INITIAL_CAPACITY=1
export const PIBUWR_INITIAL_REACH=2
export type WaveAxes=[number,number]
export const WAVE_DIRECTIONS:Record<SIDES,WaveAxes>={U:[-1,0],D:[1,0],L:[0,-1],R:[0,1]}

export function waveCell(origin:WaveAxes,side:SIDES,step:number):WaveAxes {
  const [dr,dc]=WAVE_DIRECTIONS[side]
  return [origin[0]+dr*step,origin[1]+dc*step]
}

// Cada carga tem seu próprio prazo. Filtrar pelo relógio evita timers por carga.
export function activeRecoveries(recoveries:number[],now:number):number[]{
  return recoveries.filter(at=>at>now)
}
export function availableCharges(capacity:number,recoveries:number[],now:number):number{
  return Math.max(0,capacity-activeRecoveries(recoveries,now).length)
}
export function consumeCharge(capacity:number,recoveries:number[],now:number):number[]|null{
  const active=activeRecoveries(recoveries,now)
  if(active.length>=capacity)return null
  return [...active,now+PIBUWR_RECHARGE_MS]
}

export interface PibuwrRequestDTO {roomId:string;requestId:number;s:SIDES}
export interface PibuwrChargeDTO {capacity:number;recoverInMs:number[]}
export interface PibuwrPrepareDTO extends PibuwrChargeDTO {
  roomId:string;requestId:number;id:string;p:number;s:SIDES
  origin:WaveAxes;x:number;y:number;reach:number;windupMs:number
}
export interface PibuwrRejectDTO extends PibuwrChargeDTO {
  roomId:string;requestId:number;reason:'unavailable'|'charging'|'blocked'
}
export interface PibuwrReleaseDTO {roomId:string;id:string;p:number;cancelled:boolean}
export interface PibuwrStepDTO {
  roomId:string;id:string;p:number;s:SIDES;step:number;a:WaveAxes
  // Destruição do servidor usa a revisão atual, como o Campo.
  destroyedRevision?:number
}
