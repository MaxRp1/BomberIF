import { revealLeo } from '~/leo'
import { combatFieldImpact } from '~/combatSocket'
import type { Server } from 'socket.io'
import type { Socket } from '~/extends'
import { registerDefeat } from '~/ranking'
import { clearBacktrackingForSocket } from '~/backtracking'
import { fieldTerrain, destroyFieldTerrain } from '~/flex'
import {
  FIELD_STAGE,FIELD_FIRST_WARNING_MS,FIELD_WARNING_MS,FIELD_STEP_MS,FIELD_STUN_MS,
  FIELD_OVERTIME_MS,FieldAxes,FieldPlan,FieldImpactDTO,FieldWarningDTO,
  fieldPhase,fieldInterval,fieldCell,fieldPlayerCell,sameFieldCell,rainPlan,rollingPlan
} from '#/field'

interface FieldRound {
  playerIds:string[]
  startedAt:number|null
  timers:Set<ReturnType<typeof setTimeout>>
  sequence:number
  phase:number
  nextKind:'rain'|'roll'
}
const rounds=new Map<string,FieldRound>()
export function stopFieldRound(roomId:string):void {
  const round=rounds.get(roomId)
  if(round)for(const timer of round.timers)clearTimeout(timer)
  rounds.delete(roomId)
}
export function initializeFieldRound(roomId:string,stage:number,playerIds:string[]):void {
  stopFieldRound(roomId)
  if(stage!==FIELD_STAGE||!playerIds.length)return
  rounds.set(roomId,{playerIds:[...playerIds],startedAt:null,timers:new Set(),sequence:0,phase:0,nextKind:'rain'})
}
function later(roomId:string,round:FieldRound,ms:number,fn:()=>void){
  const timer=setTimeout(()=>{
    round.timers.delete(timer)
    if(rounds.get(roomId)===round)fn()
  },Math.max(0,ms))
  round.timers.add(timer)
}
function players(io:Server,roomId:string,round:FieldRound):Socket[]{
  return round.playerIds.map(id=>io.sockets.sockets.get(id) as Socket|undefined)
    .filter((p):p is Socket=>!!p&&p.connected&&p.rooms.has(roomId)&&p.data.roomId===roomId)
}
export function startFieldWhenReady(io:Server,roomId:string):void {
  const round=rounds.get(roomId)
  if(!round||round.startedAt!==null)return
  const peers=players(io,roomId,round)
  if(peers.length!==round.playerIds.length||peers.some(p=>p.data.backtrackRoundReady!==true))return
  round.startedAt=Date.now()
  later(roomId,round,FIELD_FIRST_WARNING_MS,()=>wave(io,roomId,round))
  // Aviso visual de prorrogação em tempos reais desde o ready coletivo.
  for(const ms of [FIELD_OVERTIME_MS,90000,120000]){
    later(roomId,round,ms,()=>announcePhase(io,roomId,round))
  }
}
function announcePhase(io:Server,roomId:string,round:FieldRound){
  const phase=fieldPhase(Date.now()-(round.startedAt??Date.now()))
  if(phase<=round.phase)return
  round.phase=phase
  io.to(roomId).emit('field_overtime',{roomId,level:phase})
}
// Resolve cada impacto no servidor a partir das últimas posições recebidas.
// A física das bombas continua no cliente, como as explosões existentes.
function impact(io:Server,roomId:string,round:FieldRound,id:number,step:number,plan:FieldPlan,
                cells:FieldAxes[],alreadyStunned:Set<number>,done:boolean){
  const destroyed:FieldImpactDTO['destroyed']=[]
  const grid=fieldTerrain(roomId)
  if(!grid)return
  const valid=cells.filter(a=>fieldCell(grid,a)!==undefined&&fieldCell(grid,a)?.t!=='I')
  for(const a of valid){
    const revision=destroyFieldTerrain(roomId,a)
    if(revision!==null)destroyed.push({a,revision})
  }
  const victims=players(io,roomId,round).filter(p=>p.data.alive===true&&
    valid.some(a=>sameFieldCell(a,fieldPlayerCell(p.data.playerX,p.data.playerY))))
  const killed:Socket[]=[],stunned:number[]=[]
  for(const p of victims){
    if(plan.kind==='rain'){
      // Impacto ambiental: não consome a vida extra nem a proteção de bombas.
      p.data.alive=false
      clearBacktrackingForSocket(p)
      killed.push(p)
    }else if(!alreadyStunned.has(p.data.index)){
      alreadyStunned.add(p.data.index)
      p.data.stunnedUntil=Math.max(p.data.stunnedUntil??0,Date.now()+FIELD_STUN_MS)
      p.data.backtrackPending=null
      revealLeo(io,p,'stun')
      stunned.push(p.data.index)
    }
  }
  const dto:FieldImpactDTO={roomId,id,step,kind:plan.kind,cells:valid,side:plan.side,destroyed,
    killed:killed.map(p=>p.data.index),stunned,done}
  // Todos veem a mesma lista de vítimas antes do resultado/placar.
  io.to(roomId).emit('field_impact',dto)
  for(const p of killed){
    if(registerDefeat(io,p))io.to(roomId).emit('kl',{p:p.data.index})
  }
  combatFieldImpact(roomId,dto)
}
function wave(io:Server,roomId:string,round:FieldRound){
  const grid=fieldTerrain(roomId)
  if(!grid||!players(io,roomId,round).some(p=>p.data.alive===true)){stopFieldRound(roomId);return}
  const start=Date.now(),elapsed=start-(round.startedAt??start)
  announcePhase(io,roomId,round)
  const plan=round.nextKind==='rain'?rainPlan(grid,elapsed):rollingPlan(grid)??rainPlan(grid,elapsed)
  round.nextKind=round.nextKind==='rain'?'roll':'rain'
  const id=++round.sequence
  const again=()=>{if(rounds.get(roomId)===round)
    later(roomId,round,Math.max(0,start+fieldInterval(Date.now()-(round.startedAt??start))-Date.now()),()=>wave(io,roomId,round))}
  if(!plan.cells.length){again();return}
  const warning:FieldWarningDTO={...plan,roomId,id,warningMs:FIELD_WARNING_MS}
  io.to(roomId).emit('field_warning',warning)
  const stunned=new Set<number>()
  if(plan.kind==='rain'){
    later(roomId,round,FIELD_WARNING_MS,()=>{
      impact(io,roomId,round,id,0,plan,plan.cells,stunned,true)
      again()
    })
    return
  }
  const advance=(step:number)=>{
    const a=plan.cells[step],current=fieldTerrain(roomId)
    if(!current){stopFieldRound(roomId);return}
    const cell=fieldCell(current,a)
    const blocked=cell===undefined||cell?.t==='I'
    const done=blocked||cell?.t==='D'||step===plan.cells.length-1
    impact(io,roomId,round,id,step,plan,blocked?[]:[a],stunned,done)
    if(rounds.get(roomId)!==round)return
    if(done)again()
    else later(roomId,round,FIELD_STEP_MS,()=>advance(step+1))
  }
  later(roomId,round,FIELD_WARNING_MS,()=>advance(0))
}
