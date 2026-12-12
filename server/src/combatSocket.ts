import type { Server } from 'socket.io'
import type { Socket } from '~/extends'
import type { StartGameDTO,PlaceBombDTO,MoveBombDTO,HoldBombDTO,FlingBombDTO } from '#/dto'
import type { CombatUpdateDTO,CombatWallDTO } from '#/combat'
import { COMBAT_PROTOCOL_VERSION,COMBAT_POLL_MS,combatRoomMatches } from '#/combat'
import { fieldPlayerCell } from '#/field'
import type { FieldImpactDTO } from '#/field'
import { suddenDeathCells,SUDDEN_DEATH_START_MS,wallFallMs } from '#/suddenDeath'
import { KICK_VIRUS_STUN_MS } from '#/virus'
import { CombatRound } from '~/combatRound'
import type { CombatPeer } from '~/combatRound'
import type { CombatBonus } from '~/combatInventory'
import { fieldTerrain,destroyCombatTerrain,finishCombatReveals,burnCombatBonus,landCombatWall,syncCombatBombPositions,clearFlexBoard } from '~/flex'
import { clearBacktrackingForSocket } from '~/backtracking'
import { registerDefeat } from '~/ranking'
import { revealLeo } from '~/leo'

interface Room {
  io:Server
  round:CombatRound
  playerIds:string[]
  startedAt?:number
  timer?:ReturnType<typeof setInterval>
  fieldId:number
  pushed:Set<string>
  wallIndex:number
  wallLandsAt?:number
}
const rooms=new Map<string,Room>()
const walls=suddenDeathCells()
const POLL_MS=COMBAT_POLL_MS
function sockets(room:Room):Socket[]{
  return room.playerIds.map(id=>room.io.sockets.sockets.get(id) as Socket|undefined)
    .filter((p):p is Socket=>!!p&&p.connected&&p.rooms.has(room.round.roomId)&&p.data.roomId===room.round.roomId)
}
function peer(p:Socket):CombatPeer{
  return {index:p.data.index,sprite:p.data.spriteId,x:p.data.playerX,y:p.data.playerY,
    alive:p.data.alive===true,stunnedUntil:p.data.stunnedUntil??0,rotationUntil:p.data.adrianaRotationUntil}
}
function peers(room:Room){return sockets(room).map(peer)}
function liveRoom(socket:Socket):Room|undefined{
  const room=rooms.get(socket.data.roomId)
  return room?.startedAt!==undefined&&socket.connected&&socket.rooms.has(room.round.roomId)&&
    room.playerIds.includes(socket.id)&&socket.data.backtrackRoundReady===true?room:undefined
}
export function initializeCombatRoom(io:Server,dto:StartGameDTO):void{
  closeCombatRoom(dto.roomId,false)
  const ids=[...(io.sockets.adapter.rooms.get(dto.roomId)??[])].filter(id=>io.sockets.sockets.has(id))
  const players=ids.map(id=>io.sockets.sockets.get(id) as Socket)
  for(const p of players)p.data.combatAuthority=true
  dto.state.combatProtocol=COMBAT_PROTOCOL_VERSION
  const room:Room={io,playerIds:ids,round:new CombatRound(dto.roomId,dto.state.stage,{
    grid:()=>fieldTerrain(dto.roomId)??[],
    destroy:(a,now)=>destroyCombatTerrain(dto.roomId,a,now),
    burn:a=>burnCombatBonus(dto.roomId,a)
  },players.map(peer),Date.now()),fieldId:0,pushed:new Set(),wallIndex:0}
  rooms.set(dto.roomId,room)
}
export function closeCombatRoom(roomId:string,clearTerrain=true):void{
  const r=rooms.get(roomId)
  if(!r)return
  rooms.delete(roomId)
  if(r.timer)clearInterval(r.timer)
  r.round.close()
  if(clearTerrain)clearFlexBoard(roomId)
}
export function startCombatWhenReady(io:Server,roomId:string):void{
  const r=rooms.get(roomId)
  if(!r||r.io!==io||r.startedAt!==undefined)return
  const p=sockets(r)
  if(p.length!==r.playerIds.length||p.some(s=>s.data.backtrackRoundReady!==true))return
  r.startedAt=Date.now()
  r.timer=setInterval(()=>tick(r,Date.now()),POLL_MS)
  r.timer.unref?.()
}
function stillOpen(r:Room){return rooms.get(r.round.roomId)===r}
function publish(r:Room,dto:CombatUpdateDTO|null):void{
  if(!stillOpen(r))return
  const roomId=r.round.roomId
  syncCombatBombPositions(roomId,r.round.bombPositions())
  const held=new Set(r.round.holderIds())
  for(const p of sockets(r)){
    p.data.backtrackHolding=held.has(p.data.index)
    p.data.backtrackHoldingUntil=p.data.backtrackHolding?Number.MAX_SAFE_INTEGER:0
  }
  if(!dto)return
  r.io.to(roomId).emit('combat_update',dto)
  const players=sockets(r)
  for(const i of dto.frank){
    const p=players.find(x=>x.data.index===i)
    if(!p||p.data.frankLifeUsed)continue
    p.data.frankLifeUsed=true
    r.io.to(roomId).emit('frank_life_used',{roomId,p:i})
  }
  defeat(r,players.filter(p=>p.data.alive===true&&dto.defeated.includes(p.data.index)))
}
function defeat(r:Room,victims:Socket[]){
  for(const p of victims){p.data.alive=false;clearBacktrackingForSocket(p)}
  for(const p of victims){
    r.io.to(r.round.roomId).emit('kl',{p:p.data.index})
    registerDefeat(r.io,p)
  }
}
function sendWall(r:Room,landed:boolean){
  const a=walls[r.wallIndex]
  if(!a)return
  const dto:CombatWallDTO={roomId:r.round.roomId,index:r.wallIndex,a,fallMs:wallFallMs(a),landed}
  r.io.to(r.round.roomId).emit('combat_wall',dto)
}
function advanceWalls(r:Room,now:number){
  if(r.startedAt===undefined||now<r.startedAt+SUDDEN_DEATH_START_MS||r.wallIndex>=walls.length)return
  const a=walls[r.wallIndex]
  if(r.wallLandsAt===undefined){sendWall(r,false);r.wallLandsAt=now+wallFallMs(a);return}
  if(now<r.wallLandsAt)return
  if(landCombatWall(r.round.roomId,a)){
    publish(r,r.round.cancelAt(a,now))
    sendWall(r,true)
    defeat(r,sockets(r).filter(p=>{
      const pos=fieldPlayerCell(p.data.playerX,p.data.playerY)
      return p.data.alive===true&&pos[0]===a[0]&&pos[1]===a[1]
    }))
  }
  r.wallIndex++;r.wallLandsAt=undefined
}
function tick(r:Room,now:number){
  if(!stillOpen(r))return
  finishCombatReveals(r.round.roomId,now)
  advanceWalls(r,now)
  if(stillOpen(r))publish(r,r.round.advance(now,peers(r)))
}
function beforeAction(socket:Socket,now:number):Room|undefined{
  const r=liveRoom(socket)
  if(!r)return
  tick(r,now)
  return stillOpen(r)&&socket.data.alive===true?r:undefined
}
export function combatActionAllowed(socket:Socket,now=Date.now()):boolean{
  return beforeAction(socket,now)!==undefined
}
export function combatMovementAllowed(socket:Socket):boolean{
  return liveRoom(socket)!==undefined&&socket.data.alive===true
}
export function combatPlace(socket:Socket,dto:PlaceBombDTO,now=Date.now()):void{
  const r=beforeAction(socket,now)
  const b=r?.round.place(peer(socket),dto?.i,now)
  if(!r||!b){if(typeof dto?.i==='string')socket.emit('rian_bomb_reject',{id:dto.i});return}
  revealLeo(r.io,socket,'bomb',now)
  // PB apenas para observabilidade; cliente v1 utiliza o lote confirmado.
  r.io.to(r.round.roomId).emit('pb',{i:b.id,p:b.owner,a:[Math.round(b.y/16)-1,Math.round(b.x/16)-1],
    x:b.x,y:b.y,r:b.reach,diagonal:b.diagonal,gcEpoch:dto.gcEpoch})
  publish(r,r.round.advance(now,peers(r)))
}
export function combatKick(socket:Socket,dto:MoveBombDTO,now=Date.now()):void{
  const r=beforeAction(socket,now)
  if(!r||!dto||!r.round.kick(peer(socket),dto.i,dto.s,now))return
  if(r.round.kickMode(socket.data.index)==='virus'){
    socket.data.stunnedUntil=Math.max(socket.data.stunnedUntil??0,now+KICK_VIRUS_STUN_MS)
    revealLeo(r.io,socket,'stun',now)
    r.io.to(r.round.roomId).emit('kick_stun',{p:socket.data.index})
  }
  publish(r,r.round.advance(now,peers(r)))
}
export function combatHold(socket:Socket,dto:HoldBombDTO,now=Date.now()):void{
  const r=beforeAction(socket,now)
  if(r&&dto&&r.round.hold(peer(socket),dto.i,now)){
    revealLeo(r.io,socket,'hold',now);publish(r,r.round.advance(now,peers(r)))
  }
}
export function combatFling(socket:Socket,dto:FlingBombDTO,now=Date.now()):void{
  const r=beforeAction(socket,now)
  if(r&&dto&&r.round.fling(peer(socket),dto.i,dto.s,now)){
    revealLeo(r.io,socket,'fling',now);publish(r,r.round.advance(now,peers(r)))
  }
}
export function combatPickup(socket:Socket,item:CombatBonus,now=Date.now()):void{
  const r=liveRoom(socket)
  if(r)r.round.pickup(peers(r),socket.data.index,item,now)
}
export function combatCleanse(socket:Socket,now=Date.now()):void{
  liveRoom(socket)?.round.cleanse(peer(socket),now)
}
export function combatBombIds(roomId:string):string[]|undefined{return rooms.get(roomId)?.round.bombIds()}
export function combatCancelAll(roomId:string,now=Date.now()):void{
  const r=rooms.get(roomId)
  if(r)publish(r,r.round.cancelAll(now))
}
export function combatFieldImpact(roomId:string,dto:FieldImpactDTO,now=Date.now()):void{
  const r=rooms.get(roomId)
  if(!r||r.startedAt===undefined)return
  if(r.fieldId!==dto.id){r.fieldId=dto.id;r.pushed.clear()}
  publish(r,r.round.fieldImpact(now,peers(r),dto.cells,dto.kind,dto.side,r.pushed))
}
export function combatDestinationSafe(socket:Socket,x:number,y:number,now=Date.now()):boolean{
  const r=beforeAction(socket,now)
  return !!r&&r.round.destinationSafe(socket.data.index,x,y,peers(r))
}
// Desistência explícita do próprio jogador: não aceita vítima ou causa arbitrária.
export function onCombatForfeit(socket:Socket,dto:unknown):void{
  if(!socket.data.combatAuthority||!combatRoomMatches(socket.data.roomId,dto))return
  const r=beforeAction(socket,Date.now())
  if(r)defeat(r,[socket])
}
export function combatOtherDefeat(socket:Socket):void{
  const r=liveRoom(socket)
  if(r&&socket.data.alive===true)defeat(r,[socket])
}

export function combatWaveImpact(roomId:string,a:[number,number],owner:number,now=Date.now()):void{
  const r=rooms.get(roomId)
  if(!r||r.startedAt===undefined)return
  // Avançar a física antes de consultar a célula tocada pela onda.
  tick(r,now)
  if(stillOpen(r))publish(r,r.round.waveImpact(now,peers(r),a,owner))
}
