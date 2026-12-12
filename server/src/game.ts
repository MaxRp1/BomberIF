import { combatRoomMatches } from '#/combat'
import { revealLeo } from '~/leo'
import { LEO_SPRITE_ID } from '#/leo'
import { combatPlace,combatKick,combatHold,combatFling,combatPickup,combatOtherDefeat,combatActionAllowed,combatMovementAllowed } from '~/combatSocket'
import { acceptCombatEpoch } from '~/rian'
import { VICTOR_SPRITE_ID, stampVictorFuse } from '#/victor'
import { stampAdrianaBomb } from '~/adriana'
import { ADRIANA_SPRITE_ID } from '#/adriana'
import { Server } from 'socket.io'
import { FRANK_SPRITE_ID } from '#/constants'
import { KICK_VIRUS_STUN_MS, LABORATORY_STAGE } from '#/virus'
import { FlingBombDTO, FrankLifeUsedDTO, HoldBombDTO, IhmPickupDTO, IhmResultDTO, KickImpactDTO, KickStunDTO, KillDTO, MoveBombDTO, MoveDTO, NullifyBlockDTO, PlaceBombDTO } from '#/dto'
import { Socket } from '~/extends'
import { claimIhmPickup, registerDefeat } from '~/ranking'
import { backtrackingMoveEpochAllowed, clearBacktrackingForSocket, trackBacktrackingMove } from '~/backtracking'
import { onFlexBombPlaced, onFlexBonusPicked } from '~/flex'
import { cachePositivePickup } from '#/adrianoCache'
import { registerRianBomb } from '~/rian'
import type { AdrianoCacheShareDTO, BonusCollectedDTO } from '#/dto'
import { isVolatileMovement } from '#/network'
import { PIBUWR_SPRITE_ID } from '#/pibuwr'
import { pibuwrPreparing,updatePibuwrPickup } from '~/pibuwr'

function isStunned(socket: Socket) {
  return socket.data.stunnedUntil > Date.now()
}

export function onMove (io:Server, socket:Socket, dto:MoveDTO) {
  if (!dto || isStunned(socket) || pibuwrPreparing(socket)) return
  if(socket.data.combatAuthority&&(!combatRoomMatches(socket.data.roomId,dto)||!combatMovementAllowed(socket)))return
  if ((dto.m!==0&&dto.m!==1)||(dto.h!==0&&dto.h!==1)||!['U','D','L','R'].includes(dto.s)) return
  if(socket.data.spriteId===PIBUWR_SPRITE_ID&&dto.h!==0)return
  if (!Number.isFinite(dto.x) || !Number.isFinite(dto.y)) return
  if (dto.x < 0 || dto.x > 240 || dto.y < 0 || dto.y > 208) return
  if (!backtrackingMoveEpochAllowed(socket,dto.q) || socket.data.backtrackPending) return
  trackBacktrackingMove(socket,Date.now(),dto.x,dto.y)

  socket.data.playerX = dto.x
  socket.data.playerY = dto.y
  if (dto.s==='U'||dto.s==='D'||dto.s==='L'||dto.s==='R') socket.data.flexFacing=dto.s
  dto.p = socket.data.index
  if(socket.data.combatAuthority)dto.h=socket.data.backtrackHolding?1:0
  // Preserva a confiabilidade dos clientes legados e dos eventos críticos.
  // Somente snapshots marcados e com m=1 são descartáveis.
  const room=io.to(socket.data.roomId)
  if(isVolatileMovement(dto))room.volatile.emit('mv',dto)
  else room.emit('mv',dto)
}

export function onPlaceBomb (io:Server, socket:Socket, dto:PlaceBombDTO) {
  // Pibuwr nunca registra bombas próprias, inclusive por pedido forjado.
  if(socket.data.spriteId===PIBUWR_SPRITE_ID)return
  if(socket.data.combatAuthority){if(combatRoomMatches(socket.data.roomId,dto)&&acceptCombatEpoch(socket,dto))combatPlace(socket,dto);return}
  if (isStunned(socket)) {
    if((socket.data.spriteId===ADRIANA_SPRITE_ID||socket.data.spriteId===VICTOR_SPRITE_ID||socket.data.spriteId===LEO_SPRITE_ID) && typeof dto?.i==='string')
      socket.emit('rian_bomb_reject',{id:dto.i})
    return
  }
  if (!dto || !Array.isArray(dto.a)) return
  if (!registerRianBomb(socket,dto)) return
  revealLeo(io,socket,'bomb')
  stampAdrianaBomb(socket,dto)
  stampVictorFuse(dto,socket.data.spriteId)
  onFlexBombPlaced(socket,dto.i,dto.a,dto.victorFuseMs)
  dto.p = socket.data.index
  io.to(socket.data.roomId).emit('pb', dto)
}

export function onMoveBomb (io:Server, socket:Socket, dto:MoveBombDTO) {
  if(pibuwrPreparing(socket))return
  if(socket.data.combatAuthority){if(combatRoomMatches(socket.data.roomId,dto))combatKick(socket,dto);return}
  const roomId = socket.data.roomId
  if (!dto || typeof dto.i !== 'string' || !dto.i || !['U','D','L','R'].includes(dto.s)) return
  if (!roomId || !socket.connected || !socket.rooms.has(roomId)) return
  if (socket.data.alive !== true || isStunned(socket)) return

  const mode = dto.k === 'buff' || dto.k === 'virus' ? dto.k : undefined
  // Quem chuta pode não ser o dono original da bomba. O servidor
  // sempre atribui o índice correto ao evento, ignorando dto.p.
  const move:MoveBombDTO = {i:dto.i, p:socket.data.index, s:dto.s, k:mode}
  if (mode === 'buff') {
    if (!socket.data.pendingKickImpacts) socket.data.pendingKickImpacts = new Set<string>()
    socket.data.pendingKickImpacts.add(dto.i)
  }
  io.to(roomId).emit('mb', move)

  if (mode === 'virus') {
    // Registra o stun também no servidor: movimento/bombas ficam bloqueados
    // por 1 segundo, e a mesma indicação é enviada a todas as telas.
    socket.data.stunnedUntil = Math.max(
      socket.data.stunnedUntil ?? 0,
      Date.now() + KICK_VIRUS_STUN_MS
    )
    revealLeo(io,socket,'stun')
    const stun:KickStunDTO = {p:socket.data.index}
    io.to(roomId).emit('kick_stun', stun)
  }
}

// Apenas quem iniciou um chute buff pode anunciar o impacto da bomba.
// A autorização é de uso único e expira no início da próxima rodada.
export function onKickImpact (io:Server, socket:Socket, dto:KickImpactDTO) {
  if(socket.data.combatAuthority)return
  const roomId = socket.data.roomId
  if (!dto || typeof dto.i !== 'string' || !dto.i) return
  if (!roomId || !socket.connected || !socket.rooms.has(roomId)) return
  const pending: Set<string>|undefined = socket.data.pendingKickImpacts
  if (!pending?.has(dto.i)) return
  if (!Number.isFinite(dto.x) || !Number.isFinite(dto.y) ||
      dto.x < 16 || dto.x > 208 || dto.y < 16 || dto.y > 176 ||
      dto.x % 16 !== 0 || dto.y % 16 !== 0) return

  pending.delete(dto.i)
  io.to(roomId).emit('kick_impact', {i:dto.i, x:dto.x, y:dto.y} as KickImpactDTO)
}

export function onHoldBomb (io:Server, socket:Socket, dto:HoldBombDTO) {
  if(socket.data.combatAuthority){if(socket.data.spriteId!==PIBUWR_SPRITE_ID&&combatRoomMatches(socket.data.roomId,dto))combatHold(socket,dto);return}
  if (socket.data.spriteId===PIBUWR_SPRITE_ID||isStunned(socket)) return
  if(socket.data.spriteId===LEO_SPRITE_ID&&(!dto||typeof dto.i!=='string'||!dto.i||socket.data.alive!==true||!socket.data.backtrackRoundReady||!socket.rooms.has(socket.data.roomId)))return
  revealLeo(io,socket,'hold')
  socket.data.backtrackHolding=true
  // Bombas podem detonar enquanto são carregadas, sem evento de liberação.
  // Limite de segurança evita bloquear a habilidade para sempre.
  socket.data.backtrackHoldingUntil=Date.now()+4000
  dto.p = socket.data.index
  io.to(socket.data.roomId).emit('hb', dto)
}

export function onFlingBomb (io:Server, socket:Socket, dto:FlingBombDTO) {
  if(socket.data.combatAuthority){if(socket.data.spriteId!==PIBUWR_SPRITE_ID&&combatRoomMatches(socket.data.roomId,dto))combatFling(socket,dto);return}
  if (socket.data.spriteId===PIBUWR_SPRITE_ID||isStunned(socket)) return
  if(socket.data.spriteId===LEO_SPRITE_ID&&(!dto||typeof dto.i!=='string'||!dto.i||socket.data.alive!==true||!socket.data.backtrackRoundReady||!socket.rooms.has(socket.data.roomId)))return
  revealLeo(io,socket,'fling')
  socket.data.backtrackHolding=false
  socket.data.backtrackHoldingUntil=0
  dto.p = socket.data.index
  io.to(socket.data.roomId).emit('fb', dto)
}

export function onNullifyBlock (io:Server, socket:Socket, dto:NullifyBlockDTO) {
  if (!dto || !Array.isArray(dto.a) || dto.a.length!==2 || isStunned(socket)) return
  if(socket.data.combatAuthority&&(!combatRoomMatches(socket.data.roomId,dto)||!combatActionAllowed(socket)))return
  // O servidor só aceita a coleta de um bônus realmente REVELADO,
  // ainda presente no mapa, e próximo do próprio jogador que solicitou.
  const picked=onFlexBonusPicked(socket,dto.a,dto.revision)
  if(!picked)return
  // Upgrades do ataque alternativo são derivados da coleta exclusiva.
  updatePibuwrPickup(socket,picked.bonus.b,picked.bonus.mutation)
  const roomId=socket.data.roomId
  const confirmation:BonusCollectedDTO={
    roomId,a:dto.a,p:socket.data.index,sequence:picked.sequence,
    revision:picked.revision,b:picked.bonus.b,mutation:picked.bonus.mutation
  }
  if(socket.data.combatAuthority)combatPickup(socket,picked.bonus)
  io.to(roomId).emit('nb',confirmation)

  // O estágio é atribuído pelo servidor na criação da rodada.
  // Não assumir um mapa caso o socket ainda não tenha esse estado.
  const stage=socket.data.gameStage
  if(typeof stage!=='number')return
  // No Lab, a morte do IHM pertence à mesma coleta exclusiva. Não
  // esperar outra mensagem do navegador (o jogador pode já ter se movido).
  if(picked.bonus.b===9&&stage===LABORATORY_STAGE){
    onIhmPickup(io,socket,{a:dto.a})
    return
  }
  if(socket.data.combatAuthority&&picked.bonus.b===9){combatOtherDefeat(socket);return}
  const positive=cachePositivePickup(
    picked.bonus.b,stage,picked.bonus.mutation
  )
  if(!positive)return
  const share:AdrianoCacheShareDTO={
    roomId,collector:socket.data.index,sequence:picked.sequence,
    b:positive.b,mutation:positive.mutation
  }
  // Broadcast único: vários Adrianos recebem, mas o coletor não
  // aplica duas vezes o próprio item; cópias nunca geram outro 'nb'.
  io.to(roomId).emit('adriano_cache_share',share)
}

// A variante do IHM e o alvo da morte são decididos exclusivamente
// pelo servidor; o cliente transmite apenas a posição do item coletado.
export function onIhmPickup(io:Server, socket:Socket, dto:IhmPickupDTO, random:()=>number = Math.random) {
  const roomId = socket.data.roomId
  if (typeof roomId !== 'string' || !roomId) return
  if (!socket.connected || !socket.rooms.has(roomId)) return
  if (socket.data.alive !== true || isStunned(socket)) return
  if (!dto || !Array.isArray(dto.a) || dto.a.length !== 2) return

  const targetId = claimIhmPickup(
    roomId, socket.id, dto.a,
    socket.data.playerX, socket.data.playerY,
    random()
  )
  if (!targetId) return

  const target = io.sockets.sockets.get(targetId) as Socket | undefined
  if (!target || !target.connected || !target.rooms.has(roomId) ||
      target.data.roomId !== roomId || target.data.alive !== true) return

  if (!registerDefeat(io, target)) return
  target.data.alive = false
  clearBacktrackingForSocket(target)

  const result:IhmResultDTO = { p:target.data.index }
  // A vítima recebe confirmação direta inclusive se foi quem coletou.
  io.to(roomId).emit('ihm_result', result)
  io.to(roomId).emit('kl', { p:result.p })
}

// O navegador do Frank é responsável por detectar a colisão com a bomba,
// como já ocorre com as mortes. O servidor valida quem pode emitir o aviso,
// impede repetições e replica para todos os clientes da rodada.
export function onFrankLifeUsed(io: Server, socket: Socket) {
  if(socket.data.combatAuthority)return
  const roomId = socket.data.roomId
  if (typeof roomId !== 'string' || !roomId) return
  if (!socket.connected || !socket.rooms.has(roomId)) return
  if (!io.sockets.adapter.rooms.get(roomId)?.has(socket.id)) return
  if (socket.data.spriteId !== FRANK_SPRITE_ID) return
  if (socket.data.alive !== true || socket.data.frankLifeUsed === true) return

  socket.data.frankLifeUsed = true

  const notice: FrankLifeUsedDTO = { roomId, p: socket.data.index }
  io.to(roomId).emit('frank_life_used', notice)
}

export function onKill(
  io: Server,
  socket: Socket,
  dto: KillDTO
) {
  if(socket.data.combatAuthority)return
  // A identidade vem do socket, não do payload do navegador.
  if (!registerDefeat(io, socket)) return
  socket.data.alive = false
  clearBacktrackingForSocket(socket)

  dto.p = socket.data.index
  io.to(socket.data.roomId).emit('kl', { p: dto.p })
}

/* {
  "$GMObject":"",
  "%Name":"obj_client",
  "eventList":[
    {"$GMEvent":"","%Name":"","collisionObjectId":null,"eventNum":0,"eventType":0,"isDnD":false,"name":"","resourceType":"GMEvent","resourceVersion":"2.0",},
    {"$GMEvent":"","%Name":"","collisionObjectId":null,"eventNum":0,"eventType":3,"isDnD":false,"name":"","resourceType":"GMEvent","resourceVersion":"2.0",},
    {"$GMEvent":"","%Name":"","collisionObjectId":null,"eventNum":68,"eventType":7,"isDnD":false,"name":"","resourceType":"GMEvent","resourceVersion":"2.0",},
  ],
  "managed":true,
  "name":"obj_client",
  "overriddenProperties":[],
  "parent":{
    "name":"Objects",
    "path":"folders/Objects.yy",
  },
  "parentObjectId":null,
  "persistent":false,
  "physicsAngularDamping":0.1,
  "physicsDensity":0.5,
  "physicsFriction":0.2,
  "physicsGroup":1,
  "physicsKinematic":false,
  "physicsLinearDamping":0.1,
  "physicsObject":false,
  "physicsRestitution":0.1,
  "physicsSensor":false,
  "physicsShape":1,
  "physicsShapePoints":[],
  "physicsStartAwake":true,
  "properties":[],
  "resourceType":"GMObject",
  "resourceVersion":"2.0",
  "solid":false,
  "spriteId":null,
  "spriteMaskId":null,
  "visible":true,
} modo antigo de criar o obj do lobby */