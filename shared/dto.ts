import type { MapChoice } from './mapSelection'

export type SIDES = 'U'|'L'|'D'|'R' // player side: up, left, down, right

export interface BlockDTO {
  b ?: 1|2|3|4|5|6|7|8|9 // bonus item id (IHM = 9)
  mutation ?: 'normal'|'buff'|'virus' // IDs 2/3/4/5/6/7/8/9 no Lab: 50% normal, 25% buff, 25% vírus
  t  : 'D'|'I'         // block type: destructible or indestructible
  x  : number          // block x position
  y  : number          // block y position
  flexVersion ?: number // edição de terreno: revisão para evitar confirmação atrasada
}

export interface CallAnswerDTO {
  answer   : RTCSessionDescriptionInit
  socketId : string
}

export interface CallOfferDTO {
  offer    : RTCSessionDescriptionInit
  socketId : string
}

export interface DisconnectedDTO {
  socketId : string
}

export interface FlingBombDTO {
  roomId?:string // obrigatório em pedidos de combate v1
  i : string // bomb id
  p : number // player index
  s : SIDES  // bomb side
  x : number // player x position
  y : number // player y position
  r ?: number // Alcance efetivo após o arremesso
}

// Tecla E, botão LB/L1 ou botão na tela -> servidor.
export interface StunFireDTO {
  s: SIDES
}

/** Joselice (sprite 6): cura sincronizada e autorizada pelo servidor. */
export interface JoseliceCleanseApplyDTO {
  roomId: string
  p: number
  cooldownMs: number
}
export interface JoseliceCleanseRejectDTO {
  reason: 'cooldown'|'unavailable'
  remainingMs?: number
}

/** Valkenedy: o cliente solicita, o servidor oferece a posição histórica,
 * e a confirmação só é enviada após validar colisões no mapa local. */
export interface BacktrackOfferDTO {
  token: number
  x: number
  y: number
}
export interface BacktrackConfirmDTO {
  token: number
}
export interface BacktrackApplyDTO {
  roomId: string
  p: number
  x: number
  y: number
  epoch: number
  cooldownMs: number
}
export interface BacktrackRejectDTO {
  reason: 'unavailable'|'no_history'|'too_far'|'not_safe'|'cooldown'|'busy'
  remainingMs?: number
}

// Disparo autorizado pelo servidor -> todos na partida.
export interface StunShotDTO {
  i: string
  p: number
  s: SIDES
  x: number
  y: number
}

// Colisão identificada pelo cliente do lançador -> servidor.
export interface StunHitDTO {
  i: string
  target: number
}

// Efeito confirmado pelo servidor -> todos os jogadores.
export interface StunApplyDTO {
  i: string
  p: number
}

export interface SlowFloorDTO {
  axes: [number, number]
}

export interface GameStateDTO {
  combatProtocol?: 1 // cliente e servidor devem usar a mesma versão
  blast  : number
  blocks : (BlockDTO|null)[][]
  bomb   : number
  bonus  : number
  slowFloors : SlowFloorDTO[]
  stage  : number

}

export interface HoldBombDTO {
  roomId?:string // obrigatório em pedidos de combate v1
  i : string // bomb id
  p : number // player index
  mutation ?: 'buff'|'virus' // Modificador de velocidade do carregador
}

// Cliente comunica somente a posição do IHM: o servidor valida o item,
// escolhe o alvo entre os vivos e registra a eliminação.
export interface IhmPickupDTO {
  a : [number, number]
}

// Morte confirmada pelo servidor; evita depender do cliente sorteado.
export interface IhmResultDTO {
  p : number
}

export interface IceCandidateDTO {
  candidate : RTCIceCandidate
  socketId  : string
}

export interface JoinRoomDTO {
  fillRoom : boolean
  stage?: MapChoice
}

export interface KillDTO {
  p : number // player index
}

// Emitido pelo servidor para que todos vejam Frank perder sua vida extra.
export interface FrankLifeUsedDTO {
  roomId : string
  p      : number // índice real do Frank, derivado do socket
}

// Dados de cada integrante do lobby; o socketId evita confundir apelidos iguais.
// A escolha padrão é null: o servidor sorteia um sprite por rodada.
export interface CharacterSelectionDTO {
  sprite: number|null
}

export interface LobbyReadyDTO {
  ready: boolean
}

export interface LobbyPlayerDTO extends UserDTO {
  socketId       : string
  wins           : number
  selectedSprite : number|null
  ready          : boolean
}

export interface LobbyDTO {
  lobbyId : string
  players : LobbyPlayerDTO[]
  hostId?: string|null
  mapSelection?: {stage:MapChoice}|null
}

// Atualização incremental do placar após um resultado confirmado pelo servidor.
export interface LobbyWinsUpdateDTO {
  lobbyId  : string
  socketId : string
  wins     : number
}

export interface MoveBombDTO {
  roomId?:string // obrigatório em pedidos de combate v1
  i : string // bomb id
  p : number // índice de quem CHUTOU (não necessariamente dono da bomba)
  s : SIDES  // direção do chute
  k ?: 'buff'|'virus' // modo do chute mutado, quando houver
}

// A explosão antecipada é emitida só pelo jogador que chutou.
export interface KickImpactDTO {
  i : string
  x : number
  y : number
}

export interface KickStunDTO {
  p : number // jogador que chutou uma bomba com debuff
}

export interface MoveDTO {
  roomId?:string // obrigatório em pedidos de combate v1
  h : 0|1    // if player is holding
  m : 0|1    // if player is moving
  p : number // player index
  s : SIDES  // player side
  x : number // player x position
  y : number // player y position
  v ?: number // modificador total de velocidade, inclusive Grafo, para clientes remotos
  q ?: number // geração de movimento após o Backtracking; descarta pacotes antigos
  snapshot?: true // somente posição intermediária descartável; transições e ações não usam
}

export interface NullifyBlockDTO {
  roomId?:string // obrigatório em pedidos de combate v1
  a : [number, number] // block axes
  revision?: number // revisão do bloco que originou o item
}

// Confirmação de coleta emitida apenas pelo servidor. A identidade,
// a revisão e o tipo do item vêm da grade e do socket do coletor.
export interface BonusCollectedDTO {
  roomId: string
  a: [number,number]
  p: number
  sequence: number
  revision: number
  b: NonNullable<BlockDTO['b']>
  mutation?: BlockDTO['mutation']
}

export interface RianGcApplyDTO {
  roomId: string
  p: number
  epoch: number
  cooldownMs: number
  bombIds: string[]
}
export interface RianGcRejectDTO {
  reason: 'unavailable'|'cooldown'|'empty'
  detail?: 'stunned'|'not-ready'
  remainingMs?: number
}
export interface RianBombRejectDTO {
  id: string
}

// Um item realmente coletado (validado pela grade do servidor) é
// replicado UMA vez para cada Adriano vivo, sem reemitir eventos de coleta.
export interface AdrianoCacheShareDTO {
  roomId: string
  collector: number
  sequence: number
  b: 1|2|3|4|5|6|7|8
  mutation: 'normal'|'buff'
}

export interface FlexEditRequestDTO {
  expected: 'place'|'remove'
}
export interface FlexTerrainDestroyedDTO {
  a: [number,number]
  revision: number
}
export interface FlexEditApplyDTO {
  roomId: string
  p: number
  a: [number,number]
  mode: 'place'|'remove'
  revision: number
  cooldownMs: number
}
export interface FlexEditRejectDTO {
  reason: 'unavailable'|'blocked'|'occupied'|'cooldown'
  remainingMs?: number
}

export interface AdrianaRotationDTO {
  roomId: string
  p: number
  activeMs: number
  readyInMs: number
  reason?: 'unavailable'|'cooldown'|'stunned'|'not-ready'
}

export interface PlaceBombDTO {
  roomId?:string // obrigatório em pedidos de combate v1
  victorFuseMs ?: number // sorteado pelo servidor uma vez por bomba de Victor
  diagonal ?: boolean // definido pelo servidor ao colocar a bomba
  gcEpoch ?: number // geração da limpeza de Rian: rejeita PB atrasado
  a : [number, number] // bomb axes
  i : string           // bomb id
  p : number           // player index
  r : number           // bomb reach
  x : number           // bomb x position
  y : number           // bomb y position
}

export interface PlayerDTO extends UserDTO {
  sprite : number
  wins?: number
}

export interface WinsUpdateDTO {
  p: number
  wins: number
}

// Um resultado autoritativo por rodada, enviado para todos os participantes.
// O nome e o sprite do vencedor são os sorteados no início desta partida.
export interface RoundResultDTO {
  roomId  : string
  outcome : 'victory' | 'draw' | 'abandoned' | 'solo'
  winner ?: {
    index  : number
    nick   : string|null
    sprite : number
  }
}

export interface StartGameDTO {
  roomId  : string
  players : PlayerDTO[]
  state   : GameStateDTO
}

export interface UserDTO {
  nick : string|null
}