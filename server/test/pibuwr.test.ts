import assert from 'node:assert/strict'
import test from 'node:test'
import type { Server } from 'socket.io'
import type { Socket } from '../src/extends'
import type { BlockDTO,GameStateDTO } from '../../shared/dto'
import { SPRITES } from '../../shared/constants'
import { PIBUWR_SPRITE_ID,PIBUWR_WINDUP_MS,PIBUWR_STEP_MS,PIBUWR_RECHARGE_MS,
  availableCharges,consumeCharge,waveCell } from '../../shared/pibuwr'
import { initializePibuwrRound,clearPibuwrRound,onPibuwrAttack,pibuwrPreparing,updatePibuwrPickup } from '../src/pibuwr'
import { initializeFlexBoard,clearFlexBoard,fieldTerrain,onFlexBlockDestroyed } from '../src/flex'
import { onMove,onNullifyBlock,onPlaceBomb,onHoldBomb,onFlingBomb } from '../src/game'

interface Event {event:string;data:any}
function fixture(name:string,stage=0,blocks?: (BlockDTO|null)[][]){
  const roomId='pibuwr-'+name,events:Event[]=[],privateEvents:Event[]=[]
  const player={id:'owner',connected:true,rooms:new Set([roomId]),
    data:{roomId,index:0,spriteId:PIBUWR_SPRITE_ID,alive:true,backtrackRoundReady:true,
      playerX:49,playerY:57,flexFacing:'R',gameStage:stage,stunnedUntil:0},
    emit:(event:string,data:any)=>privateEvents.push({event,data})} as unknown as Socket
  const other={id:'other',connected:true,rooms:new Set([roomId]),
    data:{roomId,index:1,spriteId:10,alive:true,backtrackRoundReady:true,playerX:129,playerY:57}} as unknown as Socket
  const io={sockets:{adapter:{rooms:new Map([[roomId,new Set([player.id,other.id])]])},
    sockets:new Map([[player.id,player],[other.id,other]])},
    to:(target:string)=>{assert.equal(target,roomId);return {emit:(event:string,data:any)=>events.push({event,data})}}
  } as unknown as Server
  const grid=blocks??Array.from({length:11},()=>Array(13).fill(null))
  const state:GameStateDTO={blocks:grid,stage,blast:0,bomb:0,bonus:0,slowFloors:[]}
  initializeFlexBoard(roomId,state)
  initializePibuwrRound(roomId,[player,other])
  return {roomId,player,other,io,events,privateEvents,
    attack:(requestId=1)=>onPibuwrAttack(io,player,{roomId,requestId,s:'R'}),
    clean:()=>{clearPibuwrRound(roomId);clearFlexBoard(roomId)}}
}
const grid=():(BlockDTO|null)[][]=>Array.from({length:11},()=>Array(13).fill(null))
const prep=(f:ReturnType<typeof fixture>)=>f.events.find(e=>e.event==='pibuwr_prepare')?.data
const steps=(f:ReturnType<typeof fixture>)=>f.events.filter(e=>e.event==='pibuwr_step').map(e=>e.data)
const release=(f:ReturnType<typeof fixture>)=>f.events.find(e=>e.event==='pibuwr_release')?.data

test('Pibuwr é o sprite 12; onda usa quatro direções e ignora a casa de origem',()=>{
  assert.equal(PIBUWR_SPRITE_ID,12);assert.ok(SPRITES>PIBUWR_SPRITE_ID)
  assert.deepEqual(waveCell([3,2],'R',2),[3,4])
  assert.deepEqual(waveCell([3,2],'L',2),[3,0])
  assert.deepEqual(waveCell([3,2],'U',2),[1,2])
  assert.deepEqual(waveCell([3,2],'D',2),[5,2])
})

test('cargas retornam individualmente e Bomba Extra aumenta capacidade sem zerar recargas',()=>{
  const a=consumeCharge(1,[],1000)!
  assert.deepEqual(a,[1000+PIBUWR_RECHARGE_MS])
  assert.equal(consumeCharge(1,a,1100),null)
  const b=consumeCharge(2,a,1500)!
  assert.equal(availableCharges(2,b,3999),0)
  assert.equal(availableCharges(2,b,4000),1)
  assert.equal(availableCharges(2,b,4500),2)
})

test('preparação, movimento bloqueado e onda progressiva destroem bloco com revisão',t=>{
  t.mock.timers.enable({apis:['setTimeout','Date'],now:1000})
  const blocks=grid()
  blocks[3][4]={t:'D',x:80,y:64,b:1}
  const f=fixture('progress',0,blocks)
  try{
    f.attack()
    assert.equal(prep(f).reach,2)
    assert.equal(prep(f).windupMs,PIBUWR_WINDUP_MS)
    assert.deepEqual(prep(f).recoverInMs,[3000])
    assert.equal(pibuwrPreparing(f.player),true)
    onMove(f.io,f.player,{p:0,h:0,m:1,s:'D',x:65,y:73})
    assert.equal(f.player.data.playerX,49)
    t.mock.timers.tick(499)
    assert.equal(steps(f).length,0)
    t.mock.timers.tick(1)
    assert.equal(release(f).cancelled,false)
    assert.deepEqual(steps(f).map(e=>e.a),[[3,3]])
    t.mock.timers.tick(PIBUWR_STEP_MS)
    assert.deepEqual(steps(f).map(e=>e.a),[[3,3],[3,4]])
    assert.equal(steps(f)[1].destroyedRevision,0)
    assert.equal(fieldTerrain(f.roomId)?.[3][4]?.t,'B')
    t.mock.timers.tick(100)
    assert.equal(steps(f).length,2)
    assert.equal(pibuwrPreparing(f.player),false)
  }finally{f.clean()}
})

test('paredes, bordas e destrutíveis interrompem a propagação',t=>{
  t.mock.timers.enable({apis:['setTimeout','Date'],now:1000})
  const blocks=grid();blocks[3][4]={t:'I',x:80,y:64}
  const f=fixture('wall',0,blocks)
  try{
    updatePibuwrPickup(f.player,2,'normal')
    f.attack();t.mock.timers.tick(500);t.mock.timers.tick(100)
    assert.deepEqual(steps(f).map(e=>e.a),[[3,3]])
    assert.equal(fieldTerrain(f.roomId)?.[3][4]?.t,'I')
    t.mock.timers.tick(1000)
    assert.equal(steps(f).length,1)
  }finally{f.clean()}
})

test('coleta confirmada de Bomba Extra aumenta a capacidade uma vez, sem spoof de carga',t=>{
  t.mock.timers.enable({apis:['setTimeout','Date'],now:1000})
  const blocks=grid();blocks[3][2]={t:'D',x:48,y:64,b:1}
  const f=fixture('bonus',0,blocks)
  try{
    onFlexBlockDestroyed(f.player,{a:[3,2],revision:0})
    onNullifyBlock(f.io,f.player,{a:[3,2],revision:0})
    onNullifyBlock(f.io,f.player,{a:[3,2],revision:0})
    assert.equal(f.events.filter(e=>e.event==='nb').length,1)
    f.attack()
    assert.equal(prep(f).capacity,2)
    t.mock.timers.tick(500);t.mock.timers.tick(100)
    f.attack(2)
    t.mock.timers.tick(500);t.mock.timers.tick(100)
    f.attack(3)
    assert.equal(f.privateEvents.at(-1)?.data.reason,'charging')
    t.mock.timers.tick(1800)
    f.attack(4)
    assert.equal(f.events.filter(e=>e.event==='pibuwr_prepare').length,3)
  }finally{f.clean()}
})

test('Função Linear aplica +1/+3 e vírus bloqueia alcance por 10s',t=>{
  t.mock.timers.enable({apis:['setTimeout','Date'],now:1000})
  const f=fixture('linear',1)
  try{
    updatePibuwrPickup(f.player,2,'buff')
    updatePibuwrPickup(f.player,2,'normal')
    updatePibuwrPickup(f.player,2,'virus')
    f.attack()
    assert.equal(prep(f).reach,0)
    t.mock.timers.tick(500)
    assert.equal(steps(f).length,0)
    t.mock.timers.tick(9500)
    f.attack(2)
    assert.equal(f.events.filter(e=>e.event==='pibuwr_prepare').at(-1)?.data.reach,6)
  }finally{f.clean()}
})

test('pedidos repetidos, sprite errado, direção divergente, stun e sala antiga são rejeitados',t=>{
  t.mock.timers.enable({apis:['setTimeout','Date'],now:1000})
  const f=fixture('invalid')
  try{
    onPibuwrAttack(f.io,f.player,{roomId:'outra',requestId:1,s:'R'})
    onPibuwrAttack(f.io,f.player,{roomId:f.roomId,requestId:1,s:'L'})
    assert.equal(f.privateEvents.at(-1)?.data.reason,'blocked')
    f.player.data.stunnedUntil=2000;f.attack(2)
    assert.equal(f.privateEvents.at(-1)?.data.reason,'unavailable')
    f.player.data.stunnedUntil=0;f.player.data.spriteId=8;f.attack(3)
    assert.equal(f.privateEvents.at(-1)?.data.reason,'unavailable')
    f.player.data.spriteId=PIBUWR_SPRITE_ID;f.attack(4);f.attack(4)
    assert.equal(f.events.filter(e=>e.event==='pibuwr_prepare').length,1)
    assert.equal(pibuwrPreparing(f.player),true)
  }finally{f.clean()}
})

test('stun ou morte antes de liberar cancela ataque; recarga continua',t=>{
  t.mock.timers.enable({apis:['setTimeout','Date'],now:1000})
  const f=fixture('cancel')
  try{
    f.attack();f.player.data.stunnedUntil=3000
    t.mock.timers.tick(500)
    assert.equal(release(f).cancelled,true)
    assert.equal(steps(f).length,0)
    f.player.data.stunnedUntil=0;f.attack(2)
    assert.equal(f.privateEvents.at(-1)?.data.reason,'charging')
    t.mock.timers.tick(2500);f.attack(3);f.player.data.alive=false
    t.mock.timers.tick(500)
    assert.equal(f.events.filter(e=>e.event==='pibuwr_release').at(-1)?.data.cancelled,true)
    assert.equal(steps(f).length,0)
  }finally{f.clean()}
})

test('fim da rodada cancela timers; Pibuwr não coloca, pega ou arremessa bombas',t=>{
  t.mock.timers.enable({apis:['setTimeout','Date'],now:1000})
  const f=fixture('cleanup')
  try{
    onPlaceBomb(f.io,f.player,{a:[3,2],i:'bomb',p:0,r:2,x:48,y:64,gcEpoch:0})
    onHoldBomb(f.io,f.player,{i:'bomb',p:0})
    onFlingBomb(f.io,f.player,{i:'bomb',p:0,s:'R',x:49,y:57})
    assert.equal(f.events.length,0)
    f.attack();clearPibuwrRound(f.roomId);t.mock.timers.tick(3000)
    assert.equal(f.events.length,1)
    assert.equal(pibuwrPreparing(f.player),false)
  }finally{f.clean()}
})
