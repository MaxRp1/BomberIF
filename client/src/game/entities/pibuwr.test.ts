import type { Player } from './player'
import type { GameState } from './state'
import type { PibuwrPrepareDTO,PibuwrStepDTO } from '#/pibuwr'
import { applyPibuwrPrepare,applyPibuwrRelease,applyPibuwrStep,newPibuwrClient,pibuwrLocked,tickPibuwr } from './pibuwr'
import { initialPingEffect } from '#/virus'

function fixture(index=1){
  const guitarist={pibuwr:newPibuwrClient(),index:0,active:true,myself:index===0,
    x:49,y:57,side:'R',moving:1,movingSide:{},bombs:1,refreshMovement:jest.fn(),kill:jest.fn(),
    pingEffect:initialPingEffect()} as unknown as Player
  const victim={index:1,active:true,myself:index===1,x:64,y:57,kill:jest.fn()} as unknown as Player
  const entities=new Map()
  const cells=Array.from({length:11},()=>Array(13).fill(null))
  const state={roomId:'room',players:{players:[guitarist,victim],myself:index===0?guitarist:victim},
    blocks:{blocks:cells,destroyBlock:jest.fn()},entities:{entities,add:(e:any)=>entities.set(e.id,e)}} as unknown as GameState
  return {state,guitarist,victim,cells,entities,seen:new Set<string>()}
}
const prep:PibuwrPrepareDTO={roomId:'room',id:'wave',requestId:1,p:0,s:'R',
  origin:[3,2],x:49,y:57,reach:2,windupMs:500,capacity:1,recoverInMs:[3000]}
const step:PibuwrStepDTO={roomId:'room',id:'wave',p:0,s:'R',step:1,a:[3,3]}

test('preparação usa posição confirmada, congela e recarga só retorna após 3s',()=>{
  const f=fixture(0)
  applyPibuwrPrepare(f.guitarist,prep,1000)
  expect(pibuwrLocked(f.guitarist.pibuwr)).toBe(true)
  expect(f.guitarist.moving).toBe(0)
  expect(f.guitarist.bombs).toBe(0)
  applyPibuwrRelease(f.guitarist,{roomId:'room',id:'wave',p:0,cancelled:false},1500)
  expect(pibuwrLocked(f.guitarist.pibuwr)).toBe(false)
  expect(f.guitarist.refreshMovement).toHaveBeenCalled()
  tickPibuwr(f.guitarist,true,3999)
  expect(f.guitarist.bombs).toBe(0)
  tickPibuwr(f.guitarist,true,4000)
  expect(f.guitarist.bombs).toBe(1)
})

test('onda é letal no contato, usa proteção de explosão e não processa o mesmo passo duas vezes',()=>{
  const f=fixture()
  expect(applyPibuwrStep(f.state,step,f.seen)).toBe(true)
  expect(f.victim.kill).toHaveBeenCalledWith(true,'bomb')
  expect(applyPibuwrStep(f.state,step,f.seen)).toBe(false)
  expect(f.victim.kill).toHaveBeenCalledTimes(1)
})

test('dono não é atingido pela própria onda',()=>{
  const f=fixture(0)
  f.guitarist.x=64
  applyPibuwrStep(f.state,step,f.seen)
  expect(f.guitarist.kill).not.toHaveBeenCalled()
})

test('destruição usa revisão certa e não causa dano através do bloco',()=>{
  const f=fixture()
  f.cells[3][3]={t:'D',flexVersion:2,x:64,y:64,b:1}
  applyPibuwrStep(f.state,{...step,destroyedRevision:1},f.seen)
  expect(f.state.blocks.destroyBlock).not.toHaveBeenCalled()
  applyPibuwrStep(f.state,{...step,id:'other',destroyedRevision:2},f.seen)
  expect(f.state.blocks.destroyBlock).toHaveBeenCalledWith([3,3])
  expect(f.victim.kill).not.toHaveBeenCalled()
})

test('onda detona bomba armada na célula mas não confunde efeito com bomba',()=>{
  const f=fixture(),detonate=jest.fn(),other=jest.fn()
  f.entities.set('bomb',{id:'bomb',armed:true,getAxes:()=>[3,3],detonate})
  f.entities.set('other',{id:'other',armed:true,getAxes:()=>[3,4],detonate:other})
  applyPibuwrStep(f.state,step,f.seen)
  expect(detonate).toHaveBeenCalledWith(f.state)
  expect(other).not.toHaveBeenCalled()
})

test('timeout de resposta descongela controles sem gastar carga localmente',()=>{
  const f=fixture(0)
  f.guitarist.pibuwr!.pendingAt=1000
  tickPibuwr(f.guitarist,true,3501)
  expect(pibuwrLocked(f.guitarist.pibuwr)).toBe(false)
  expect(f.guitarist.bombs).toBe(1)
  expect(f.guitarist.refreshMovement).toHaveBeenCalled()
})

test('parede indestrutível local da morte súbita bloqueia a onda e os passos seguintes',()=>{
  const f=fixture()
  f.cells[3][3]={t:'I'}
  expect(applyPibuwrStep(f.state,step,f.seen)).toBe(false)
  f.victim.x=80
  expect(applyPibuwrStep(f.state,{...step,step:2,a:[3,4]},f.seen)).toBe(false)
  expect(f.victim.kill).not.toHaveBeenCalled()
})
