import { COMBAT_PROTOCOL_VERSION } from '#/combat'
import type { MapChoice } from '#/mapSelection'
import io from 'socket.io-client'
import { BacktrackConfirmDTO, CallAnswerDTO, CallOfferDTO, CharacterSelectionDTO, FlingBombDTO, HoldBombDTO, IceCandidateDTO, IhmPickupDTO, JoinRoomDTO, KickImpactDTO, KillDTO, LobbyReadyDTO, MoveDTO, MoveBombDTO, NullifyBlockDTO, PlaceBombDTO, StunFireDTO, StunHitDTO, UserDTO } from '#/dto'
import { SERVER_URL } from '~/constants'

// Preserva fallback polling na primeira conexão e lembra upgrade bem-sucedido.
export const socket = io(SERVER_URL, { rememberUpgrade: true, auth:{combatProtocol:COMBAT_PROTOCOL_VERSION} })
let combatRoomId:string|undefined
export function setCombatRoom(roomId?:string){combatRoomId=roomId}
function roundPayload<T extends object>(dto:T):T&{roomId?:string}{return combatRoomId?{...dto,roomId:combatRoomId}:dto}
function maySendCombat(){return !combatRoomId||socket.connected}
export function emitCombatForfeit(roomId:string){
  if(socket.connected&&combatRoomId===roomId)socket.emit('combat_forfeit',{roomId})
}

let movementEpoch = 0
let garbageEpoch = 0
export function setGarbageEpoch(epoch:number):void {
  if(Number.isSafeInteger(epoch)&&epoch>=0)garbageEpoch=epoch
}
export function emitAdrianaRotationRequest():void {
  socket.emit('adriana_rotation_request')
}

export function emitRianGcRequest():void {
  socket.emit('rian_gc_request')
}
export function emitRianBombResolved(id:string):void {
  socket.emit('rian_bomb_resolved',id)
}
export function setMovementEpoch(epoch:number):void {
  movementEpoch=Number.isSafeInteger(epoch)&&epoch>=0?epoch:0
}

export function emitFlexEditRequest(expected:'place'|'remove'):void {
  socket.emit('flex_edit_request',{expected})
}
export function emitFlexTerrainDestroyed(a:[number,number],revision:number):void {
  socket.emit('flex_terrain_destroyed',{a,revision})
}

export function emitJoseliceCleanseRequest():void {
  socket.emit('joselice_cleanse_request')
}

export function emitBacktrackRequest():void {
  socket.emit('backtrack_request')
}
export function emitBacktrackConfirm(dto:BacktrackConfirmDTO):void {
  socket.emit('backtrack_confirm',dto)
}
export function emitBacktrackCancel(dto:BacktrackConfirmDTO):void {
  socket.emit('backtrack_cancel',dto)
}

export function emitCallAnswer (dto:CallAnswerDTO) {
  socket.emit('call_answer', dto)
}

export function emitCallOffer (dto:CallOfferDTO) {
  socket.emit('call_offer', dto)
}

export function emitChangeLobby (lobbyId:string) {
  socket.emit('change_lobby', lobbyId)
}

export function emitCreateLobby () {
  socket.emit('create_lobby')
}

export function emitExitPairing () {
  console.log(
    '[CLIENT] exit_pairing',
    'socket:', socket.id,
    'connected:', socket.connected
  )

  if(socket.connected)socket.emit('exit_pairing')
}

export function emitFlingBomb (dto:FlingBombDTO) {
  if(maySendCombat())socket.emit('fb', roundPayload(dto))
}

export function emitHoldBomb (dto:HoldBombDTO) {
  if(maySendCombat())socket.emit('hb', roundPayload(dto))
}

export function emitIceCandidate (dto:IceCandidateDTO) {
  socket.emit('ice_candidate', dto)
}

// A escolha de quem morre é exclusiva do servidor.
export function emitIhmPickup (dto:IhmPickupDTO) {
  socket.emit('ihm_pickup', dto)
}

export function emitLobbyMapPreview(stage:MapChoice){
  socket.emit('lobby_map_preview',{stage})
}

export function emitJoinRoom (dto:JoinRoomDTO) {
  socket.emit('join_room', dto)
}

export function emitSelectCharacter(dto: CharacterSelectionDTO) {
  socket.emit('select_character', dto)
}

export function emitLobbyReady(dto: LobbyReadyDTO) {
  socket.emit('lobby_ready', dto)
}

// O próprio Frank comunica que consumiu a vida extra; o servidor valida.
export function emitFrankLifeUsed () {
  socket.emit('frank_life_used')
}

export function emitKill (dto:KillDTO) {
  socket.emit('kl', dto)
}

// Posição crítica: parada, mudança de direção e atualização antes de
// uma ação validada pelo servidor (especialmente a coleta nb do PR #26).
export function emitMove (dto:MoveDTO) {
  const payload={...dto,q:movementEpoch}
  delete payload.snapshot
  if(maySendCombat())socket.emit('mv', roundPayload(payload))
}

// Apenas snapshots intermediários são descartáveis. Não trocar emitMove
// por volatile genericamente: uma coleta precisa receber a posição primeiro.
export function emitMovementSnapshot(dto:MoveDTO) {
  if(dto.m!==1) return emitMove(dto)
  if(maySendCombat())socket.volatile.emit('mv',roundPayload({...dto,q:movementEpoch,snapshot:true}))
}

// O impacto só é anunciado por quem iniciou o chute buff.
export function emitKickImpact (dto:KickImpactDTO) {
  socket.emit('kick_impact', dto)
}

export function emitMoveBomb (dto:MoveBombDTO) {
  if(maySendCombat())socket.emit('mb', roundPayload(dto))
}

export function emitNullifyBlock (dto:NullifyBlockDTO) {
  if(maySendCombat())socket.emit('nb', roundPayload(dto))
}

export function emitPlaceBomb (dto:PlaceBombDTO) {
  if(maySendCombat())socket.emit('pb',roundPayload({...dto,gcEpoch:garbageEpoch}))
}

export function emitReady () {
  socket.emit('ready')
}

export function emitSetUser (dto:UserDTO) {
  socket.emit('set_user', dto)
}
// O servidor decide se o disparo é permitido (sprite, cooldown, stun).
export function emitStunFire(dto: StunFireDTO) {
  socket.emit('stun_fire', dto)
}

// Apenas o proprietário do projétil relata uma colisão com adversário.
export function emitStunHit(dto: StunHitDTO) {
  socket.emit('stun_hit', dto)
}
