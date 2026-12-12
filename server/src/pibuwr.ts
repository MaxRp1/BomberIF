import type { Server } from 'socket.io'
import type { Socket } from '~/extends'
import type { BlockDTO } from '#/dto'
import { applyLinearPickup,effectiveBombReach } from '#/virus'
import { PIBUWR_SPRITE_ID, PIBUWR_WINDUP_MS, PIBUWR_STEP_MS,
  PIBUWR_INITIAL_CAPACITY, PIBUWR_INITIAL_REACH,
  activeRecoveries,consumeCharge,waveCell } from '#/pibuwr'
import type { PibuwrRequestDTO,PibuwrPrepareDTO,PibuwrRejectDTO,
  PibuwrReleaseDTO,PibuwrStepDTO,PibuwrChargeDTO,WaveAxes } from '#/pibuwr'
import { destroyFieldTerrain,fieldTerrain } from '~/flex'
import { TILE_SIZE } from '#/constants'
import { combatWaveImpact,combatActionAllowed } from '~/combatSocket'

interface Guitar {
  capacity:number;recoveries:number[];baseReach:number;virusUntil:number
  lastRequest:number;preparing:string|null
}
interface Round {
  players:Map<string,Guitar>;timers:Set<ReturnType<typeof setTimeout>>
}
const rounds=new Map<string,Round>()
let nextAttack=0

export function clearPibuwrRound(roomId:string):void{
  const round=rounds.get(roomId)
  if(!round)return
  for(const timer of round.timers)clearTimeout(timer)
  rounds.delete(roomId)
}
export function initializePibuwrRound(roomId:string,players:Socket[]):void{
  clearPibuwrRound(roomId)
  const guitars=new Map<string,Guitar>()
  for(const p of players)if(p.data.spriteId===PIBUWR_SPRITE_ID){
    guitars.set(p.id,{capacity:PIBUWR_INITIAL_CAPACITY,recoveries:[],
      baseReach:PIBUWR_INITIAL_REACH,virusUntil:0,lastRequest:0,preparing:null})
  }
  if(guitars.size)rounds.set(roomId,{players:guitars,timers:new Set()})
}
function guitar(socket:Socket){return rounds.get(socket.data.roomId)?.players.get(socket.id)}
export function pibuwrPreparing(socket:Socket):boolean{return !!guitar(socket)?.preparing}
export function updatePibuwrPickup(socket:Socket,b:NonNullable<BlockDTO['b']>,
  mutation:BlockDTO['mutation'],now=Date.now()):void{
  const g=guitar(socket)
  if(!g||socket.data.spriteId!==PIBUWR_SPRITE_ID)return
  if(b===1)g.capacity++
  if(b===2){
    const next=applyLinearPickup(g,socket.data.gameStage??0,mutation,now)
    g.baseReach=next.baseReach;g.virusUntil=next.virusUntil
  }
}
function chargeStatus(g:Guitar|undefined,now:number):PibuwrChargeDTO{
  return {capacity:g?.capacity??PIBUWR_INITIAL_CAPACITY,
    recoverInMs:activeRecoveries(g?.recoveries??[],now).map(at=>at-now)}
}
function schedule(round:Round,roomId:string,fn:()=>void,ms:number){
  const timer=setTimeout(()=>{
    round.timers.delete(timer)
    if(rounds.get(roomId)===round)fn()
  },ms)
  round.timers.add(timer)
}
function validOwner(io:Server,socket:Socket,roomId:string){
  return socket.connected&&socket.rooms.has(roomId)&&socket.data.roomId===roomId&&
    socket.data.spriteId===PIBUWR_SPRITE_ID&&socket.data.alive===true&&Number.isInteger(socket.data.index)&&
    socket.data.backtrackRoundReady===true&&io.sockets.adapter.rooms.get(roomId)?.has(socket.id)
}

// Apenas o servidor define origem, direção, alcance, cargas e terreno.
// O pedido não possui coordenadas, raio ou alvo definidos pelo navegador.
export function onPibuwrAttack(io:Server,socket:Socket,dto:PibuwrRequestDTO){
  const roomId=socket.data.roomId,now=Date.now(),round=rounds.get(roomId),g=guitar(socket)
  if(!dto||dto.roomId!==roomId||!Number.isSafeInteger(dto.requestId)||dto.requestId<1)return
  const reject=(reason:PibuwrRejectDTO['reason'])=>{
    const result:PibuwrRejectDTO={roomId,requestId:dto.requestId,reason,...chargeStatus(g,now)}
    socket.emit('pibuwr_reject',result)
  }
  if(!round||!g||!validOwner(io,socket,roomId)||!['U','D','L','R'].includes(dto.s))return reject('unavailable')
  if(dto.requestId<=g.lastRequest)return
  g.lastRequest=dto.requestId
  const room=io.sockets.adapter.rooms.get(roomId)!
  if(g.preparing||(socket.data.stunnedUntil??0)>now||
     [...room].some(id=>(io.sockets.sockets.get(id) as Socket|undefined)?.data.backtrackRoundReady!==true))
    return reject('unavailable')
  // A direção é confirmada pelo mv normal enviado imediatamente antes.
  if(dto.s!==(socket.data.flexFacing??'D'))return reject('blocked')
  const x=socket.data.playerX,y=socket.data.playerY
  const origin:WaveAxes=[Math.floor(y/TILE_SIZE),Math.floor((x-1)/TILE_SIZE-.5)]
  const terrain=fieldTerrain(roomId)
  const originCell=terrain?.[origin[0]]?.[origin[1]]
  if(!Number.isFinite(x)||!Number.isFinite(y)||originCell===undefined||originCell?.t==='I'||originCell?.t==='D')
    return reject('blocked')
  if(socket.data.combatAuthority&&!combatActionAllowed(socket,now))return reject('unavailable')
  const recovery=consumeCharge(g.capacity,g.recoveries,now)
  if(!recovery)return reject('charging')
  g.recoveries=recovery
  const id='pibuwr-'+(++nextAttack)
  g.preparing=id
  const s=dto.s,p=socket.data.index,reach=Math.max(0,Math.min(13,effectiveBombReach(g,now)))
  const prep:PibuwrPrepareDTO={roomId,requestId:dto.requestId,id,p,s,origin,x,y,reach,
    windupMs:PIBUWR_WINDUP_MS,...chargeStatus(g,now)}
  io.to(roomId).emit('pibuwr_prepare',prep)

  schedule(round,roomId,()=>{
    if(g.preparing!==id)return
    g.preparing=null
    const cancelled=!validOwner(io,socket,roomId)||(socket.data.stunnedUntil??0)>Date.now()
    const release:PibuwrReleaseDTO={roomId,id,p,cancelled}
    io.to(roomId).emit('pibuwr_release',release)
    if(cancelled||reach===0)return
    // Cada passo consulta o terreno vivo. Um bloco criado pelo Flex
    // durante o percurso pode bloquear a onda, mesmo após o disparo.
    function advance(step:number){
      if(step>reach)return
      const a=waveCell(origin,s,step)
      const cell=fieldTerrain(roomId)?.[a[0]]?.[a[1]]
      if(cell===undefined||cell?.t==='I')return
      const impact:PibuwrStepDTO={roomId,id,p,s,step,a}
      if(cell?.t==='D'){
        const revision=destroyFieldTerrain(roomId,a)
        if(revision===null)return
        impact.destroyedRevision=revision
      }
      io.to(roomId).emit('pibuwr_step',impact)
      if(socket.data.combatAuthority&&impact.destroyedRevision===undefined)combatWaveImpact(roomId,a,p)
      if(impact.destroyedRevision===undefined&&step<reach)
        schedule(round!,roomId,()=>advance(step+1),PIBUWR_STEP_MS)
    }
    advance(1)
  },PIBUWR_WINDUP_MS)
}
