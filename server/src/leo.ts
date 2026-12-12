import type { Server } from 'socket.io'
import type { Socket } from '~/extends'
import { LEO_SPRITE_ID,leoWindow,leoEnd } from '#/leo'
import type { LeoStateDTO,LeoEndReason } from '#/leo'

export function resetLeo(socket:Socket){
  socket.data.leoActiveUntil=0
  socket.data.leoReadyAt=0
}
function state(socket:Socket,now:number):LeoStateDTO{
  return {roomId:socket.data.roomId,p:socket.data.index,
    activeMs:Math.max(0,(socket.data.leoActiveUntil??0)-now),
    readyInMs:Math.max(0,(socket.data.leoReadyAt??0)-now)}
}
export function onLeoIncognito(io:Server,socket:Socket,dto:{roomId:string},now=Date.now()){
  const roomId=socket.data.roomId,room=io.sockets.adapter.rooms.get(roomId)
  if(!dto||dto.roomId!==roomId)return
  const reject=(reason:LeoStateDTO['reason'])=>socket.emit('leo_reject',{...state(socket,now),reason})
  if(!room||!room.has(socket.id)||!socket.connected||!socket.rooms.has(roomId)||
     socket.data.spriteId!==LEO_SPRITE_ID||socket.data.alive!==true||
     !Number.isInteger(socket.data.index))return reject('unavailable')
  if((socket.data.stunnedUntil??0)>now)return reject('stunned')
  if(socket.data.backtrackRoundReady!==true||[...room].some(id=>
    (io.sockets.sockets.get(id) as Socket|undefined)?.data.backtrackRoundReady!==true))
    return reject('not-ready')
  if(socket.data.backtrackHolding&&(socket.data.backtrackHoldingUntil??0)>now)return reject('holding')
  if(now<(socket.data.leoReadyAt??0))return reject('cooldown')
  const w=leoWindow(now)
  socket.data.leoActiveUntil=w.activeUntil
  socket.data.leoReadyAt=w.readyAt
  io.to(roomId).emit('leo_state',state(socket,now))
}
// Expiração natural por prazo absoluto; encerramento antecipado é confirmado
// antes de retransmitir a ação. Não cria timers que sobrevivam à rodada.
export function revealLeo(io:Server,socket:Socket,reason:LeoEndReason,now=Date.now()):boolean{
  if(socket.data.spriteId!==LEO_SPRITE_ID||(socket.data.leoActiveUntil??0)<=now)return false
  const w=leoEnd(socket.data.leoActiveUntil??0,socket.data.leoReadyAt??0,now)
  socket.data.leoActiveUntil=w.activeUntil
  socket.data.leoReadyAt=w.readyAt
  io.to(socket.data.roomId).emit('leo_state',{...state(socket,now),reason})
  return true
}
