import assert from 'node:assert/strict'
import test from 'node:test'
import type { Server } from 'socket.io'
import type { Socket } from '../src/extends'
import type { BlockDTO, GameStateDTO, MoveDTO, PlaceBombDTO } from '../../shared/dto'
import { MOVEMENT_SYNC_INTERVAL_MS } from '../../shared/constants'
import { movementSendMode, isVolatileMovement } from '../../shared/network'
import { ADRIANO_SPRITE_ID } from '../../shared/adrianoCache'
import { VALKENEDY_SPRITE_ID } from '../../shared/backtracking'
import { onMove, onPlaceBomb, onNullifyBlock } from '../src/game'
import { initializeRianRound, clearRianRound } from '../src/rian'
import { initializeFlexBoard, onFlexBlockDestroyed, clearFlexBoard } from '../src/flex'

interface Delivered { event:string; reliability:'reliable'|'volatile'; payload:any }
const movement=(overrides:Partial<MoveDTO>={}):MoveDTO=>({
  p:99,h:0,m:1,s:'R',x:65,y:57,...overrides
})
function fixture(name:string,sprite=8){
  const roomId='network-'+name
  const sent:Delivered[]=[]
  const player={id:'owner',connected:true,rooms:new Set([roomId]),data:{
    roomId,index:0,spriteId:sprite,alive:true,backtrackRoundReady:true,
    playerX:17,playerY:9,gameStage:1,stunnedUntil:0
  },emit:(event:string,payload:any)=>sent.push({event,payload,reliability:'reliable'})} as unknown as Socket
  const other={id:'peer',connected:true,rooms:new Set([roomId]),data:{
    roomId,index:1,spriteId:ADRIANO_SPRITE_ID,alive:true,backtrackRoundReady:true
  }} as unknown as Socket
  const io={
    sockets:{
      adapter:{rooms:new Map([[roomId,new Set([player.id,other.id])]])},
      sockets:new Map([[player.id,player],[other.id,other]])
    },
    to:(target:string)=>{
      assert.equal(target,roomId)
      return {
        emit:(event:string,payload:any)=>sent.push({event,payload,reliability:'reliable'}),
        volatile:{emit:(event:string,payload:any)=>sent.push({event,payload,reliability:'volatile'})}
      }
    }
  } as unknown as Server
  const blocks:(BlockDTO|null)[][]=Array.from({length:11},()=>Array(13).fill(null))
  blocks[3][3]={t:'D',x:64,y:64,b:2,mutation:'buff'}
  const state:GameStateDTO={blocks,stage:1,blast:0,bomb:0,bonus:0,slowFloors:[]}
  initializeFlexBoard(roomId,state)
  initializeRianRound(roomId)
  onFlexBlockDestroyed(player,{a:[3,3],revision:0})
  return {io,player,sent,roomId,cleanup:()=>{clearFlexBoard(roomId);clearRianRound(roomId)}}
}

test('intervalo de snapshots é 50 ms; simulação pode continuar a ~60 FPS',()=>{
  const m=movement()
  assert.equal(MOVEMENT_SYNC_INTERVAL_MS,50)
  assert.equal(movementSendMode(1000,0,null,m),'reliable')
  assert.equal(movementSendMode(1049,1000,m,m),'none')
  assert.equal(movementSendMode(1050,1000,m,m),'snapshot')
  assert.equal(movementSendMode(1066,1050,m,m),'none')
})

test('60 quadros de movimento contínuo não geram 60 mensagens',()=>{
  const m=movement()
  let count=0,last=-Infinity,previous:MoveDTO|null=null
  for(let frame=0;frame<60;frame++){
    const now=frame*17
    if(movementSendMode(now,last,previous,m)!=='none'){
      count++;last=now;previous=m
    }
  }
  assert.equal(count,20)
})

test('parada, retomada, direção e carregar bomba não aguardam throttle',()=>{
  const m=movement()
  assert.equal(movementSendMode(1001,1000,m,{...m,m:0}),'reliable')
  assert.equal(movementSendMode(1001,1000,{...m,m:0},m),'reliable')
  assert.equal(movementSendMode(1001,1000,m,{...m,s:'U'}),'reliable')
  assert.equal(movementSendMode(1001,1000,m,{...m,h:1}),'reliable')
})

test('somente snapshots marcados em movimento são descartáveis',()=>{
  assert.equal(isVolatileMovement(movement()),false)
  assert.equal(isVolatileMovement(movement({snapshot:true})),true)
  assert.equal(isVolatileMovement(movement({m:0,snapshot:true})),false)
})

test('servidor atualiza posição e retransmite snapshot como volatile',()=>{
  const f=fixture('snapshot')
  try{
    onMove(f.io,f.player,movement({snapshot:true}))
    assert.equal(f.player.data.playerX,65)
    assert.equal(f.player.data.playerY,57)
    assert.equal(f.sent[0].payload.p,0)
    assert.equal(f.sent[0].reliability,'volatile')
  } finally {f.cleanup()}
})

test('transições e clientes legados mantêm movimento confiável',()=>{
  const f=fixture('reliable')
  try{
    onMove(f.io,f.player,movement())
    onMove(f.io,f.player,movement({m:0,snapshot:true}))
    assert.deepEqual(f.sent.map(e=>[e.event,e.reliability]),[
      ['mv','reliable'],['mv','reliable']
    ])
  } finally {f.cleanup()}
})

test('coleta confirmada e Cache Compartilhado não dependem de snapshot descartável',()=>{
  const f=fixture('pickup')
  try{
    onNullifyBlock(f.io,f.player,{a:[3,3],revision:0})
    assert.equal(f.sent.length,0)
    onMove(f.io,f.player,movement())
    onNullifyBlock(f.io,f.player,{a:[3,3],revision:0})
    onNullifyBlock(f.io,f.player,{a:[3,3],revision:0})
    assert.deepEqual(f.sent.map(e=>[e.event,e.reliability]),[
      ['mv','reliable'],['nb','reliable'],['adriano_cache_share','reliable']
    ])
    assert.equal(f.sent[1].payload.p,0)
  } finally {f.cleanup()}
})

test('colocação de bomba continua confiável mesmo após snapshot',()=>{
  const f=fixture('bomb')
  try{
    onMove(f.io,f.player,movement({snapshot:true}))
    const bomb:PlaceBombDTO={a:[3,3],i:'bomb-1',p:99,r:2,x:64,y:64,gcEpoch:0}
    onPlaceBomb(f.io,f.player,bomb)
    assert.deepEqual(f.sent.map(e=>[e.event,e.reliability]),[
      ['mv','volatile'],['pb','reliable']
    ])
    assert.equal(f.sent[1].payload.p,0)
  } finally {f.cleanup()}
})

test('coordenadas inválidas, direção inválida e stun continuam bloqueados',()=>{
  const f=fixture('invalid')
  try{
    onMove(f.io,f.player,movement({snapshot:true,x:NaN}))
    onMove(f.io,f.player,movement({snapshot:true,x:999}))
    onMove(f.io,f.player,movement({snapshot:true,s:'X' as MoveDTO['s']}))
    f.player.data.stunnedUntil=Date.now()+1000
    onMove(f.io,f.player,movement({snapshot:true}))
    assert.equal(f.sent.length,0)
    assert.equal(f.player.data.playerX,17)
  } finally {f.cleanup()}
})

test('snapshot anterior ao Backtracking não sobrescreve nova geração',()=>{
  const f=fixture('epoch',VALKENEDY_SPRITE_ID)
  try{
    f.player.data.backtrackEpoch=1
    onMove(f.io,f.player,movement({q:0,snapshot:true}))
    assert.equal(f.sent.length,0)
    assert.equal(f.player.data.playerX,17)
    onMove(f.io,f.player,movement({q:1,snapshot:true}))
    assert.equal(f.sent.length,1)
    assert.equal(f.player.data.playerX,65)
  } finally {f.cleanup()}
})
