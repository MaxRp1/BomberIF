import type { Server } from 'socket.io'
import type { Socket } from '~/extends'
import type { AdrianaRotationDTO, PlaceBombDTO } from '#/dto'
import { ADRIANA_SPRITE_ID, rotationActive, rotationWindow } from '#/adriana'

// Servidor determina o padrão no instante de recebimento do PB.
export function stampAdrianaBomb(socket:Socket,dto:PlaceBombDTO,now=Date.now()):void {
  if(socket.data.spriteId===ADRIANA_SPRITE_ID)
    dto.diagonal=rotationActive(socket.data.spriteId,socket.data.adrianaRotationUntil,now)
  else delete dto.diagonal
}
export function onAdrianaRotation(io:Server,socket:Socket,now=Date.now()):void {
  const roomId=socket.data.roomId
  const room=io.sockets.adapter.rooms.get(roomId)
  const remaining=():AdrianaRotationDTO=>({
    roomId,p:socket.data.index,
    activeMs:Math.max(0,(socket.data.adrianaRotationUntil??0)-now),
    readyInMs:Math.max(0,(socket.data.adrianaReadyAt??0)-now)
  })
  if(!room||!room.has(socket.id)||!socket.connected||!socket.rooms.has(roomId)||
     socket.data.spriteId!==ADRIANA_SPRITE_ID||socket.data.alive!==true||
     !Number.isInteger(socket.data.index)){
    socket.emit('adriana_rotation_reject',{...remaining(),reason:'unavailable'})
    return
  }
  if((socket.data.stunnedUntil??0)>now){
    socket.emit('adriana_rotation_reject',{...remaining(),reason:'stunned'})
    return
  }
  if(socket.data.backtrackRoundReady!==true||Array.from(room).some(id=>{
    const peer=io.sockets.sockets.get(id) as Socket|undefined
    return !peer||peer.data.backtrackRoundReady!==true
  })){
    socket.emit('adriana_rotation_reject',{...remaining(),reason:'not-ready'})
    return
  }
  if(now<(socket.data.adrianaReadyAt??0)){
    socket.emit('adriana_rotation_reject',{...remaining(),reason:'cooldown'})
    return
  }
  const window=rotationWindow(now)
  socket.data.adrianaRotationUntil=window.activeUntil
  socket.data.adrianaReadyAt=window.readyAt
  const dto:AdrianaRotationDTO=remaining()
  io.to(roomId).emit('adriana_rotation_apply',dto)
}
