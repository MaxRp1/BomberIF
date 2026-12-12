import type { MapChoice } from '#/mapSelection'
import type { BacktrackPoint } from '#/backtracking'
import type { SIDES } from '#/dto'

// Oferta privada do servidor, compartilhada com o módulo de Backtracking.
export interface BacktrackPendingOffer {
  token: number
  at: number
  roomId: string
  point: BacktrackPoint
}

export interface PlayerDTO {
  index     : number
  isPairing : boolean
  lobbyId   : string
  nick      : string
  roomId    : string
  p: number
  wins: number
  spriteId: number
  selectedSprite: number|null
  isReady: boolean
  mapPreview?: MapChoice
  playerX: number
  playerY: number
  alive: boolean
  frankLifeUsed: boolean
  skillReadyAt: number
  // Estado de rodada: ainda não existe quando o socket está no lobby.
  gameStage?: number
  combatAuthority?: boolean

  // Valkenedy: histórico, oferta de retorno, geração e recarga.
  backtrackRoundReady?: boolean
  backtrackPending?: BacktrackPendingOffer | null
  backtrackHistory?: BacktrackPoint[]
  backtrackWalls?: {x:number;y:number}[]
  backtrackHolding?: boolean
  backtrackHoldingUntil?: number
  backtrackEpoch?: number
  backtrackNextToken?: number
  backtrackReadyAt?: number

  // Flex, Joselice, Rian e Adriana.
  flexFacing?: SIDES
  flexSkillReadyAt?: number
  joseliceSkillReadyAt?: number
  rianGcReadyAt?: number
  adrianaRotationUntil?: number
  adrianaReadyAt?: number
  leoActiveUntil?: number
  leoReadyAt?: number
  stunnedUntil: number
  // Autorizações temporárias do chute buff, privadas do servidor.
  pendingKickImpacts?: Set<string>
}

