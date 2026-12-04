import assert from 'node:assert/strict'
import test from 'node:test'
import type { Server } from 'socket.io'
import type { Socket } from '../src/extends'
import { RIAN_GC_COOLDOWN_MS, RIAN_SPRITE_ID, isFreshGarbageEpoch } from '../../shared/rian'
import { clearRianRound, initializeRianRound, onRianBombResolved, onRianGarbageCollect, registerRianBomb } from '../src/rian'
import { onPlaceBomb } from '../src/game'
import type { PlaceBombDTO } from '../../shared/dto'

function setup(name:string) {
  const roomId='rian-test-'+name
  const events:{from:string;event:string;dto:any}[]=[]
  const create=(id:string,index:number,spriteId:number)=>{
    const socket={
      id,connected:true,rooms:new Set([roomId]),
      data:{roomId,index,spriteId,alive:true,backtrackRoundReady:true,
        stunnedUntil:0,rianGcReadyAt:0,pendingKickImpacts:new Set(['old'])},
      emit:(event:string,dto:any)=>events.push({from:id,event,dto})
    } as unknown as Socket
    return socket
  }
  const rian=create('rian',0,RIAN_SPRITE_ID)
  const other=create('other',1,8)
  const sockets=new Map([[rian.id,rian],[other.id,other]])
  const room=new Set([rian.id,other.id])
  const io={
    sockets:{adapter:{rooms:new Map([[roomId,room]])},sockets},
    to:(target:string)=>({
      emit:(event:string,dto:any)=>{
        assert.equal(target,roomId)
        events.push({from:'room',event,dto})
      }
    })
  } as unknown as Server
  initializeRianRound(roomId)
  const bomb=(id:string,owner:Socket=other,epoch=0):PlaceBombDTO=>({
    i:id,p:owner.data.index,r:2,x:64,y:64,a:[3,3],gcEpoch:epoch
  })
  return {roomId,rian,other,io,events,bomb}
}

test('Rian é o sprite 1 e o Garbage Collector tem recarga de 25s',()=>{
  assert.equal(RIAN_SPRITE_ID,1)
  assert.equal(RIAN_GC_COOLDOWN_MS,25000)
})

test('não consome habilidade se não há bombas ativas',()=>{
  const f=setup('empty')
  onRianGarbageCollect(f.io,f.rian)
  assert.equal(f.events.at(-1)?.dto.reason,'empty')
  assert.equal(f.rian.data.rianGcReadyAt,0)
  assert.equal(f.events.some(e=>e.from==='room'),false)
  clearRianRound(f.roomId)
})

test('remove TODAS as bombas da sala e inicia os 25s só após confirmação',()=>{
  const f=setup('global')
  assert.equal(registerRianBomb(f.rian,f.bomb('B1',f.rian)),true)
  assert.equal(registerRianBomb(f.other,f.bomb('B2')),true)
  const before=Date.now()
  onRianGarbageCollect(f.io,f.rian)
  const applied=f.events.find(e=>e.event==='rian_gc_apply')
  assert.ok(applied)
  assert.deepEqual(applied?.dto,{
    roomId:f.roomId,p:0,epoch:1,cooldownMs:25000,bombIds:['B1','B2']
  })
  assert.ok(f.rian.data.rianGcReadyAt>=before+25000)
  assert.equal(f.rian.data.pendingKickImpacts.size,0)
  assert.equal(f.other.data.pendingKickImpacts.size,0)
  clearRianRound(f.roomId)
})

test('segundo uso durante recarga é rejeitado mesmo com bomba nova',()=>{
  const f=setup('cooldown')
  registerRianBomb(f.other,f.bomb('B1'))
  onRianGarbageCollect(f.io,f.rian)
  assert.equal(registerRianBomb(f.other,f.bomb('B2',f.other,1)),true)
  onRianGarbageCollect(f.io,f.rian)
  assert.equal(f.events.filter(e=>e.event==='rian_gc_apply').length,1)
  assert.equal(f.events.at(-1)?.dto.reason,'cooldown')
  assert.ok(f.events.at(-1)?.dto.remainingMs>0)
  clearRianRound(f.roomId)
})

test('pacotes PB de gerações anteriores são rejeitados sem ressuscitar bombas',()=>{
  const f=setup('late')
  registerRianBomb(f.other,f.bomb('B1'))
  onRianGarbageCollect(f.io,f.rian)
  assert.equal(registerRianBomb(f.other,f.bomb('OLD',f.other,0)),false)
  assert.equal(f.events.at(-1)?.event,'rian_bomb_reject')
  assert.deepEqual(f.events.at(-1)?.dto,{id:'OLD'})
  assert.equal(registerRianBomb(f.other,f.bomb('NEW',f.other,1)),true)
  f.rian.data.rianGcReadyAt=0
  onRianGarbageCollect(f.io,f.rian)
  assert.deepEqual(f.events.at(-1)?.dto.bombIds,['NEW'])
  assert.equal(f.events.at(-1)?.dto.epoch,2)
  clearRianRound(f.roomId)
})

test('detonação normal remove apenas a bomba pertencente ao autor',()=>{
  const f=setup('owner')
  registerRianBomb(f.rian,f.bomb('A',f.rian))
  registerRianBomb(f.other,f.bomb('B'))
  onRianBombResolved(f.other,'A') // não é dono
  onRianBombResolved(f.rian,'A') // dono
  onRianGarbageCollect(f.io,f.rian)
  assert.deepEqual(f.events.at(-1)?.dto.bombIds,['B'])
  clearRianRound(f.roomId)
})

test('bloqueia personagem errado, morto, atordoado, não pronto ou desconectado',()=>{
  const f=setup('security')
  registerRianBomb(f.other,f.bomb('B'))
  const cases=[
    ()=>{f.rian.data.spriteId=8},
    ()=>{f.rian.data.spriteId=RIAN_SPRITE_ID;f.rian.data.alive=false},
    ()=>{f.rian.data.alive=true;f.rian.data.stunnedUntil=Date.now()+1000},
    ()=>{f.rian.data.stunnedUntil=0;f.rian.data.backtrackRoundReady=false},
    ()=>{f.rian.data.backtrackRoundReady=true;f.rian.connected=false}
  ]
  for(const change of cases){
    change()
    onRianGarbageCollect(f.io,f.rian)
    assert.equal(f.events.at(-1)?.dto.reason,'unavailable')
  }
  assert.equal(f.events.filter(e=>e.event==='rian_gc_apply').length,0)
  clearRianRound(f.roomId)
})

test('aguarda todos os membros da sala estarem prontos',()=>{
  const f=setup('ready')
  registerRianBomb(f.other,f.bomb('B'))
  f.other.data.backtrackRoundReady=false
  onRianGarbageCollect(f.io,f.rian)
  assert.equal(f.events.at(-1)?.dto.reason,'unavailable')
  f.other.data.backtrackRoundReady=true
  onRianGarbageCollect(f.io,f.rian)
  assert.equal(f.events.at(-1)?.event,'rian_gc_apply')
  clearRianRound(f.roomId)
})

test('nova rodada zera gerações e permite recarga novamente',()=>{
  const f=setup('round')
  registerRianBomb(f.other,f.bomb('A'))
  onRianGarbageCollect(f.io,f.rian)
  initializeRianRound(f.roomId)
  f.rian.data.rianGcReadyAt=0
  assert.equal(registerRianBomb(f.other,f.bomb('B')),true)
  onRianGarbageCollect(f.io,f.rian)
  assert.equal(f.events.at(-1)?.dto.epoch,1)
  assert.deepEqual(f.events.at(-1)?.dto.bombIds,['B'])
  clearRianRound(f.roomId)
})

test('geração inicial aceita PB legado; após limpeza exige versão nova',()=>{
  assert.equal(isFreshGarbageEpoch(undefined,0),true)
  assert.equal(isFreshGarbageEpoch(undefined,1),false)
  assert.equal(isFreshGarbageEpoch(0,0),true)
  assert.equal(isFreshGarbageEpoch(0,1),false)
  assert.equal(isFreshGarbageEpoch(1,1),true)
})

test('integração: handler PB não retransmite bombas de geração anterior',()=>{
  const f=setup('pb-handler')
  onPlaceBomb(f.io,f.other,f.bomb('BEFORE',f.other,0))
  assert.equal(f.events.filter(e=>e.event==='pb').length,1)
  onRianGarbageCollect(f.io,f.rian)
  const count=f.events.filter(e=>e.event==='pb').length
  onPlaceBomb(f.io,f.other,f.bomb('STALE',f.other,0))
  assert.equal(f.events.filter(e=>e.event==='pb').length,count)
  assert.equal(f.events.at(-1)?.event,'rian_bomb_reject')
  onPlaceBomb(f.io,f.other,f.bomb('AFTER',f.other,1))
  assert.equal(f.events.filter(e=>e.event==='pb').length,count+1)
  clearRianRound(f.roomId)
})


test('recusas por stun e rodada não pronta explicam o motivo e preservam recarga',()=>{
  const f=setup('reason')
  try {
    registerRianBomb(f.other,f.bomb('A'))
    f.rian.data.stunnedUntil=Date.now()+10000
    onRianGarbageCollect(f.io,f.rian)
    assert.equal(f.events.at(-1)?.dto.detail,'stunned')
    f.rian.data.stunnedUntil=0
    f.other.data.backtrackRoundReady=false
    onRianGarbageCollect(f.io,f.rian)
    assert.equal(f.events.at(-1)?.dto.detail,'not-ready')
    assert.equal(f.rian.data.rianGcReadyAt,0)
    f.other.data.backtrackRoundReady=true
    onRianGarbageCollect(f.io,f.rian)
    assert.equal(f.events.at(-1)?.event,'rian_gc_apply')
  } finally {clearRianRound(f.roomId)}
})
