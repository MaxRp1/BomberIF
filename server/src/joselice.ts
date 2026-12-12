import { combatCleanse } from '~/combatSocket'
import type { Server } from 'socket.io'
import { JOSELICE_CLEANSE_COOLDOWN_MS, JOSELICE_SPRITE_ID } from '#/joselice'
import type { JoseliceCleanseApplyDTO, JoseliceCleanseRejectDTO } from '#/dto'
import type { Socket } from '~/extends'

// Todas as confirmações partem do servidor. O cliente não escolhe
// a vítima nem o tempo de recarga, e pode solicitar mesmo atordoado.
export function onJoseliceCleanse(io:Server, socket:Socket):void {
  const roomId=socket.data.roomId
  const now=Date.now()
  if (!roomId || !socket.connected || !socket.rooms.has(roomId) ||
      socket.data.spriteId!==JOSELICE_SPRITE_ID ||
      socket.data.alive!==true ||
      socket.data.backtrackRoundReady!==true ||
      !Number.isInteger(socket.data.index)) {
    const rejected:JoseliceCleanseRejectDTO={reason:'unavailable'}
    socket.emit('joselice_cleanse_reject',rejected)
    return
  }

  const readyAt=socket.data.joseliceSkillReadyAt ?? 0
  if (now<readyAt) {
    const rejected:JoseliceCleanseRejectDTO={
      reason:'cooldown',
      remainingMs:readyAt-now
    }
    socket.emit('joselice_cleanse_reject',rejected)
    return
  }

  // A cura do stun entra em vigor ANTES de notificar a sala. Kick e
  // Mamedes compartilham stunnedUntil no servidor, portanto ambos
  // são liberados sem qualquer dependência de validação do navegador.
  socket.data.stunnedUntil=0
  if(socket.data.combatAuthority)combatCleanse(socket,now)
  socket.data.joseliceSkillReadyAt=now+JOSELICE_CLEANSE_COOLDOWN_MS
  const dto:JoseliceCleanseApplyDTO={
    roomId,
    p:socket.data.index,
    cooldownMs:JOSELICE_CLEANSE_COOLDOWN_MS
  }
  io.to(roomId).emit('joselice_cleanse_apply',dto)
}
