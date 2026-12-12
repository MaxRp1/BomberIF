import { combatBombIds,combatCancelAll,combatActionAllowed } from '~/combatSocket'
import type { Server } from 'socket.io'
import type { Socket } from '~/extends'
import type { PlaceBombDTO, RianGcApplyDTO, RianGcRejectDTO } from '#/dto'
import {
  RIAN_GC_COOLDOWN_MS, RIAN_SPRITE_ID,
  canGarbageCollect, isFreshGarbageEpoch
} from '#/rian'
import { clearFlexBombTracking } from '~/flex'

interface RegisteredBomb {
  ownerSocketId: string
}
interface RianRound {
  epoch: number
  bombs: Map<string,RegisteredBomb>
}
const rounds=new Map<string,RianRound>()

export function initializeRianRound(roomId:string):void {
  rounds.set(roomId,{epoch:0,bombs:new Map()})
}

export function clearRianRound(roomId:string):void {
  rounds.delete(roomId)
}

// A bomba continua sendo simulada localmente. O registro no servidor
// permite ao Garbage Collector validar a existência de bombas ativas.
// A geração impede que um PB antigo crie bombas fantasmas após a limpeza.
export function registerRianBomb(socket:Socket,dto:PlaceBombDTO):boolean {
  const roomId=socket.data.roomId
  const round=rounds.get(roomId)
  if(!round||!socket.connected||!socket.rooms.has(roomId)||
     socket.data.alive!==true||socket.data.backtrackRoundReady!==true||
     typeof dto?.i!=='string'||!dto.i||dto.i.length>64||
     !isFreshGarbageEpoch(dto.gcEpoch,round.epoch)||
     round.bombs.has(dto.i)) {
    if(typeof dto?.i==='string'&&dto.i)socket.emit('rian_bomb_reject',{id:dto.i})
    return false
  }
  round.bombs.set(dto.i,{ownerSocketId:socket.id})
  return true
}

export function acceptCombatEpoch(socket:Socket,dto:PlaceBombDTO):boolean {
  const round=rounds.get(socket.data.roomId)
  if(round&&socket.connected&&socket.rooms.has(socket.data.roomId)&&isFreshGarbageEpoch(dto?.gcEpoch,round.epoch))return true
  if(typeof dto?.i==='string')socket.emit('rian_bomb_reject',{id:dto.i})
  return false
}
export function onRianBombResolved(socket:Socket,id:unknown):void {
  if(socket.data.combatAuthority)return
  const roomId=socket.data.roomId
  const round=rounds.get(roomId)
  if(!round||!socket.rooms.has(roomId)||typeof id!=='string')return
  const bomb=round.bombs.get(id)
  if(bomb?.ownerSocketId===socket.id)round.bombs.delete(id)
}

function reject(socket:Socket,reason:RianGcRejectDTO['reason'],remainingMs?:number,detail?:RianGcRejectDTO['detail']):void{
  const dto:RianGcRejectDTO={reason}
  if(detail)dto.detail=detail
  if(remainingMs!==undefined)dto.remainingMs=Math.max(0,remainingMs)
  socket.emit('rian_gc_reject',dto)
}

export function onRianGarbageCollect(io:Server,socket:Socket):void{
  const now=Date.now(),roomId=socket.data.roomId
  const room=io.sockets.adapter.rooms.get(roomId)
  const round=rounds.get(roomId)
  if(!room||!round||!room.has(socket.id)||!socket.connected||
     !socket.rooms.has(roomId)||socket.data.spriteId!==RIAN_SPRITE_ID||
     socket.data.alive!==true||!Number.isInteger(socket.data.index)) {
    reject(socket,'unavailable')
    return
  }
  if((socket.data.stunnedUntil??0)>now){
    reject(socket,'unavailable',undefined,'stunned')
    return
  }
  if(socket.data.backtrackRoundReady!==true||Array.from(room).some(id=>{
    const peer=io.sockets.sockets.get(id) as Socket|undefined
    return !peer||peer.data.backtrackRoundReady!==true
  })){
    reject(socket,'unavailable',undefined,'not-ready')
    return
  }
  const readyAt=socket.data.rianGcReadyAt??0
  if(now<readyAt){
    reject(socket,'cooldown',readyAt-now)
    return
  }
  if(socket.data.combatAuthority&&!combatActionAllowed(socket,now)){reject(socket,'unavailable');return}
  const ids=socket.data.combatAuthority?(combatBombIds(roomId)??[]):[...round.bombs.keys()]
  if(!canGarbageCollect(ids.length>0)){
    reject(socket,'empty')
    return
  }

  const removedIds=ids
  round.bombs.clear()
  round.epoch++
  // Recurso de Flex: permitir criar blocos sobre as casas de bombas
  // removidas imediatamente, mesmo antes do timer original expirar.
  clearFlexBombTracking(roomId)
  for(const id of room){
    const peer=io.sockets.sockets.get(id) as Socket|undefined
    peer?.data.pendingKickImpacts?.clear()
  }
  socket.data.rianGcReadyAt=now+RIAN_GC_COOLDOWN_MS
  const dto:RianGcApplyDTO={
    roomId,p:socket.data.index,epoch:round.epoch,
    cooldownMs:RIAN_GC_COOLDOWN_MS,bombIds:removedIds
  }
  if(socket.data.combatAuthority)combatCancelAll(roomId,now)
  io.to(roomId).emit('rian_gc_apply',dto)
}
