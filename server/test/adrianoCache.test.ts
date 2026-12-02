import assert from 'node:assert/strict'
import test from 'node:test'
import type { Server } from 'socket.io'
import type { Socket } from '../src/extends'
import type { BlockDTO, GameStateDTO } from '../../shared/dto'
import { ADRIANO_SPRITE_ID, cachePositivePickup } from '../../shared/adrianoCache'
import { initializeFlexBoard, onFlexBlockDestroyed } from '../src/flex'
import { onNullifyBlock } from '../src/game'
import { beginRankingRound, cancelRankingRound } from '../src/ranking'

function fixture(name:string,bonus:NonNullable<BlockDTO['b']>,mutation:BlockDTO['mutation']='normal') {
  const roomId='cache-'+name
  const events:{name:string;dto:any}[]=[]
  const player={
    id:'collector',connected:true,rooms:new Set([roomId]),
    data:{
      roomId,index:0,spriteId:8,alive:true,backtrackRoundReady:true,
      playerX:65,playerY:57,gameStage:1
    }
  } as unknown as Socket
  const a1={
    id:'adriano-1',connected:true,rooms:new Set([roomId]),
    data:{roomId,index:1,spriteId:ADRIANO_SPRITE_ID,alive:true,backtrackRoundReady:true}
  } as unknown as Socket
  const a2={
    id:'adriano-2',connected:true,rooms:new Set([roomId]),
    data:{roomId,index:2,spriteId:ADRIANO_SPRITE_ID,alive:true,backtrackRoundReady:true}
  } as unknown as Socket
  const io={
    sockets:{
      adapter:{rooms:new Map([[roomId,new Set([player.id,a1.id,a2.id])]])},
      sockets:new Map([[player.id,player],[a1.id,a1],[a2.id,a2]])
    },
    to:()=>({emit:(name:string,dto:any)=>events.push({name,dto})})
  } as unknown as Server
  const blocks:(BlockDTO|null)[][]=Array.from({length:11},()=>Array(13).fill(null))
  blocks[3][3]={t:'D',x:64,y:64,b:bonus,mutation}
  const state={blocks,blast:0,bomb:0,bonus:0,stage:1,slowFloors:[]} as GameStateDTO
  initializeFlexBoard(roomId,state)
  onFlexBlockDestroyed(player,{a:[3,3],revision:0})
  return {roomId,io,player,a1,a2,events}
}

test('sprite do Adriano é 9 e nenhuma melhoria é compartilhada como vírus',()=>{
  assert.equal(ADRIANO_SPRITE_ID,9)
  for(let b=1;b<=9;b++) {
    assert.equal(cachePositivePickup(b as BlockDTO['b'],1,'virus'),null)
  }
})

test('benefícios normais são compartilhados, exceto itens com efeito negativo',()=>{
  for(const b of [1,2,3,4,5,7] as const)
    assert.deepEqual(cachePositivePickup(b,1,'normal'),{b,mutation:'normal'})
  assert.equal(cachePositivePickup(6,1,'normal'),null) // Sinal Ruim
  assert.equal(cachePositivePickup(8,1,'normal'),null) // Grafo
  assert.equal(cachePositivePickup(9,1,'buff'),null) // IHM é efeito eliminatório
})

test('buffs do Laboratório são transmitidos inclusive Download Turbo e Grafo',()=>{
  for(let b=1;b<=8;b++)
    assert.deepEqual(cachePositivePickup(b as BlockDTO['b'],1,'buff'),{b,mutation:'buff'})
  assert.equal(cachePositivePickup(6,0,'buff'),null) // fora do Lab, Sinal Ruim é negativo
  assert.deepEqual(cachePositivePickup(5,0,'buff'),{b:5,mutation:'normal'})
})

test('coleta válida compartilha um único evento com TODA a sala',()=>{
  const f=fixture('room',2,'buff')
  onNullifyBlock(f.io,f.player,{a:[3,3]})
  assert.equal(f.events.length,2)
  assert.equal(f.events[0].name,'nb')
  assert.deepEqual(f.events[0].dto,{roomId:f.roomId,a:[3,3],p:0,sequence:1,revision:0,b:2,mutation:'buff'})
  assert.equal(f.events[1].name,'adriano_cache_share')
  assert.deepEqual(f.events[1].dto,{
    roomId:f.roomId,collector:0,sequence:1,b:2,mutation:'buff'
  })
  // Uma coleta confirmada é única, mesmo com dois Adrianos na sala.
  onNullifyBlock(f.io,f.player,{a:[3,3]})
  assert.equal(f.events.length,2)
})

test('itens com vírus, Grafo normal, Sinal Ruim normal e IHM não replicam',()=>{
  for(const [name,b,mutation] of [
    ['virus',2,'virus'],
    ['bad-signal',6,'normal'],
    ['inversion',8,'normal'],
    ['ihm',9,'buff']
  ] as const) {
    const f=fixture(name,b,mutation)
    onNullifyBlock(f.io,f.player,{a:[3,3]})
    assert.deepEqual(f.events.map(x=>x.name),['nb'])
  }
})

test('rejeita evento falso fora de alcance, sem limpar item real',()=>{
  const f=fixture('far',1)
  f.player.data.playerX=209
  f.player.data.playerY=169
  onNullifyBlock(f.io,f.player,{a:[3,3]})
  assert.equal(f.events.length,0)
  f.player.data.playerX=65
  f.player.data.playerY=57
  onNullifyBlock(f.io,f.player,{a:[3,3]})
  assert.equal(f.events.length,2)
})

test('adriano coletando não cria recursão de eventos e mantém índice original',()=>{
  const f=fixture('adriano-owner',1)
  f.player.data.spriteId=ADRIANO_SPRITE_ID
  onNullifyBlock(f.io,f.player,{a:[3,3]})
  assert.equal(f.events[1].dto.collector,0)
  assert.equal(f.events.filter(e=>e.name==='adriano_cache_share').length,1)
})

test('rejeita coleta em partida encerrada, morto e posição inválida',()=>{
  const f=fixture('security',1)
  f.player.data.alive=false
  onNullifyBlock(f.io,f.player,{a:[3,3]})
  assert.equal(f.events.length,0)
  f.player.data.alive=true
  f.player.data.backtrackRoundReady=false
  onNullifyBlock(f.io,f.player,{a:[3,3]})
  assert.equal(f.events.length,0)
  f.player.data.backtrackRoundReady=true
  onNullifyBlock(f.io,f.player,{a:[99,99]})
  assert.equal(f.events.length,0)
})


test('coleta concorrente de dois jogadores concede uma confirmação e um cache',()=>{
  const f=fixture('race',2,'buff')
  f.a1.data.playerX=65
  f.a1.data.playerY=57
  onNullifyBlock(f.io,f.player,{a:[3,3],revision:0})
  onNullifyBlock(f.io,f.a1,{a:[3,3],revision:0})
  assert.deepEqual(f.events.map(e=>e.name),['nb','adriano_cache_share'])
  assert.equal(f.events[0].dto.p,0)
  assert.equal(f.events[1].dto.collector,0)
})

test('posição anterior fora do alcance e revisão inválida não consomem o item',()=>{
  const f=fixture('position',1)
  f.player.data.playerX=32
  onNullifyBlock(f.io,f.player,{a:[3,3],revision:0})
  assert.equal(f.events.length,0)
  f.player.data.playerX=65
  onNullifyBlock(f.io,f.player,{a:[3,3],revision:99})
  assert.equal(f.events.length,0)
  onNullifyBlock(f.io,f.player,{a:[3,3],revision:0})
  assert.equal(f.events.length,2)
  assert.equal(f.events[0].dto.b,1)
})


test('IHM do Lab resolve morte junto à confirmação e não pode ser coletado duas vezes',()=>{
  const f=fixture('ihm-confirmed',9,'normal')
  const blocks:(BlockDTO|null)[][]=Array.from({length:11},()=>Array(13).fill(null))
  blocks[3][3]={t:'D',x:64,y:64,b:9,mutation:'normal'}
  const state={blocks,blast:0,bomb:0,bonus:0,stage:1,slowFloors:[]} as GameStateDTO
  beginRankingRound(f.roomId,[f.player.id,f.a1.id,f.a2.id],state)
  try {
    onNullifyBlock(f.io,f.player,{a:[3,3],revision:0})
    assert.deepEqual(f.events.map(e=>e.name),['nb','ihm_result','kl'])
    assert.equal(f.player.data.alive,false)
    f.a1.data.playerX=65
    f.a1.data.playerY=57
    onNullifyBlock(f.io,f.a1,{a:[3,3],revision:0})
    assert.equal(f.events.length,3)
  } finally { cancelRankingRound(f.roomId) }
})
