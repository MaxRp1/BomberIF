import { combatProtocolCompatible,COMBAT_VERSION_ERROR } from '#/combat'
import { onCombatForfeit } from '~/combatSocket'
import { onLeoIncognito } from '~/leo'
import { onAdrianaRotation } from '~/adriana'
import { Server } from 'socket.io'
import { onFlingBomb, onFrankLifeUsed, onHoldBomb, onKickImpact, onKill, onMove, onMoveBomb, onNullifyBlock, onPlaceBomb } from '~/game'
import { changeLobby, createLobby, exitPairing, joinRoom, onDisconnect, onReady, previewLobbyMap, selectCharacter, sendToLobby, setLobbyReady, setUser } from '~/manager'
import { onStunFire, onStunHit } from '~/stun'
import { onBacktrackCancel, onBacktrackConfirm, onBacktrackRequest } from '~/backtracking'
import { onJoseliceCleanse } from '~/joselice'
import { onFlexBlockDestroyed, onFlexEdit } from '~/flex'
import { onRianBombResolved, onRianGarbageCollect } from '~/rian'
import { onPibuwrAttack } from '~/pibuwr'

export default function ioListener (io:Server) {

  // Versões antigas não podem entrar em rodadas cujo resultado não sabem aplicar.
  io.use((socket,next)=>{
    if(!combatProtocolCompatible(socket.handshake.auth?.combatProtocol))return next(new Error(COMBAT_VERSION_ERROR))
    next()
  })
  io.on('connection', socket => {

    ondev(() => {
      socket.onAny(event => {
        if (socket.eventNames().includes(event)) return
        const error = `${event} not found`
        console.error(error)
        socket.emit('error', error)
      })
    })

    socket.on('set_user',     user => setUser(io, socket, user))
    socket.on('create_lobby', () => createLobby(io, socket))
    socket.on('change_lobby', lobbyId => changeLobby(io, socket, lobbyId))
    socket.on('join_room',    dto => joinRoom(io, socket, dto))
    socket.on('lobby_map_preview', dto=>previewLobbyMap(io,socket,dto))
    socket.on('select_character', dto => selectCharacter(io, socket, dto))
    socket.on('lobby_ready', dto => setLobbyReady(io, socket, dto))
    socket.on('ready',        () => onReady(io, socket))
    // RTT de aplicação; não usa relógio sincronizado nem altera a rodada.
    socket.on('net_probe',(ack:unknown)=>{
      if(typeof ack==='function')ack()
    })
    socket.on('exit_pairing', () => exitPairing(io, socket))
    socket.on('disconnect',   () => onDisconnect(io, socket))

    socket.on('call_offer',    dto => sendToLobby(io, socket, 'call_offer', dto))
    socket.on('call_answer',   dto => sendToLobby(io, socket, 'call_answer', dto))
    socket.on('ice_candidate', dto => sendToLobby(io, socket, 'ice_candidate', dto))

    socket.on('mv', dto => onMove(io, socket, dto))
    socket.on('pb', dto => onPlaceBomb(io, socket, dto))
    socket.on('pibuwr_attack_request',dto=>onPibuwrAttack(io,socket,dto))
    socket.on('mb', dto => onMoveBomb(io, socket, dto))
    socket.on('kick_impact', dto => onKickImpact(io, socket, dto))
    socket.on('hb', dto => onHoldBomb(io, socket, dto))
    socket.on('fb', dto => onFlingBomb(io, socket, dto))
    socket.on('nb', dto => onNullifyBlock(io, socket, dto))
    socket.on('kl', dto => onKill(io, socket, dto))
    socket.on('combat_forfeit',dto=>onCombatForfeit(socket,dto))
    socket.on('frank_life_used', () => onFrankLifeUsed(io, socket))
    // Clientes antigos ainda podem emitir ihm_pickup; só a coleta nb pode consumir o item.
    socket.on('ihm_pickup', dto => onNullifyBlock(io, socket, dto))
    socket.on('stun_fire', dto => onStunFire(io, socket, dto))
    socket.on('stun_hit', dto => onStunHit(io, socket, dto))
    socket.on('backtrack_request', () => onBacktrackRequest(io,socket))
    socket.on('backtrack_confirm', dto => onBacktrackConfirm(io,socket,dto))
    socket.on('backtrack_cancel', dto => onBacktrackCancel(socket,dto))
    socket.on('joselice_cleanse_request', () => onJoseliceCleanse(io,socket))
    socket.on('flex_edit_request', dto => onFlexEdit(io,socket,dto))
    socket.on('flex_terrain_destroyed', dto => onFlexBlockDestroyed(socket,dto))
    socket.on('leo_request',dto=>onLeoIncognito(io,socket,dto))
    socket.on('adriana_rotation_request', () => onAdrianaRotation(io,socket))
    socket.on('rian_gc_request', () => onRianGarbageCollect(io,socket))
    socket.on('rian_bomb_resolved', id => onRianBombResolved(socket,id))

  })

}