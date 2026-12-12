import type { BlastReach, TileAxes } from './chainReaction'
import type { SIDES } from './dto'

// Contrato de saída exclusivamente do servidor. O cliente não envia
// resultados de explosão, posições de impacto, vítimas ou revisões.
export const COMBAT_PROTOCOL_VERSION = 1 as const
export type CombatMotionMode='stationary'|'kick'|'buff-kick'|'held'|'fling'
export interface CombatBombDTO {
  id:string
  owner:number
  x:number
  y:number
  mode:CombatMotionMode
  side:SIDES
  holder?:number
  reach:number
  diagonal:boolean
  remainingMs:number
}
export interface CombatBlastDTO {
  id:string
  owner:number
  axes:TileAxes
  diagonal:boolean
  directions:BlastReach
  damage:TileAxes[]
  durationMs:number
}
export interface CombatTerrainDTO {a:TileAxes;revision:number}
export interface CombatWallDTO {roomId:string;index:number;a:TileAxes;fallMs:number;landed:boolean}
export interface CombatUpdateDTO {
  roomId:string
  sequence:number
  bombs:CombatBombDTO[]
  blasts:CombatBlastDTO[]
  destroyed:CombatTerrainDTO[]
  burned:CombatTerrainDTO[]
  canceled:string[]
  frank:number[]
  defeated:number[]
  stock:{p:number;available:number}[]
}
