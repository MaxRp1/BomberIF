import assert from 'node:assert/strict'
import test from 'node:test'
import type { Server } from 'socket.io'
import type { Socket } from '../src/extends'
import type { BlockDTO,GameStateDTO,PlaceBombDTO,StartGameDTO } from '../../shared/dto'
import { combatProtocolCompatible,combatRoomMatches } from '../../shared/combat'
import type { CombatUpdateDTO } from '../../shared/combat'
import { initializeCombatRoom,combatBombIds,onCombatForfeit } from '../src/combatSocket'
import { initializeFlexBoard,fieldTerrain,onFlexBlockDestroyed } from '../src/flex'
import { beginRankingRound,cancelRankingRound } from '../src/ranking'
import { initializeRianRound,clearRianRound,onRianBombResolved,onRianGarbageCollect } from '../src/rian'
import { onReady } from '../src/manager'
import { onHoldBomb,onFlingBomb,onPlaceBomb,onKill,onFrankLifeUsed,onKickImpact,onNullifyBlock,onMove } from '../src/game'
import { SUDDEN_DEATH_START_MS,suddenDeathCells,wallFallMs } from '../../shared/suddenDeath'

function withClock(run:(advance:(time:number)=>void)=>void){
  const realNow=Date.now,realInterval=global.setInterval,realClear=global.clearInterval
  let now=0
  const callbacks=new Map<object,()=>void>()
  Date.now=()=>now
  global.setInterval=((fn:()=>void)=>{const token={unref(){}}
    callbacks.set(token,fn);return token}) as unknown as typeof setInterval
  global.clearInterval=((token:object)=>callbacks.delete(token)) as unknown as typeof clearInterval
  try{run(time=>{now=time;for(const fn of [...callbacks.values()])fn()})}
  finally{Date.now=realNow;global.setInterval=realInterval;global.clearInterval=realClear}
}
function fixture(roomId:string,sprites=[10,1],stage=2){
  const events:{room:string;name:string;dto:any}[]=[]
  const peers=sprites.map((sprite,index)=>{
    const id=roomId+'-'+index
    return {id,connected:true,rooms:new Set([roomId,id]),
      data:{roomId,index,spriteId:sprite,alive:true,playerX:index===0?17:209,playerY:9,
        backtrackRoundReady:false,backtrackEpoch:0,gameStage:stage,stunnedUntil:0,frankLifeUsed:false,rianGcReadyAt:0},
      emit:(name:string,dto:any)=>events.push({room:id,name,dto})
    } as unknown as Socket
  })
  const io={sockets:{sockets:new Map(peers.map(p=>[p.id,p])),adapter:{rooms:new Map([[roomId,new Set(peers.map(p=>p.id))]])}},
    to:(room:string)=>{const emit=(name:string,dto:any)=>events.push({room,name,dto});return {emit,volatile:{emit}}}
  } as unknown as Server
  const blocks:(BlockDTO|null)[][]=Array.from({length:11},()=>Array(13).fill(null))
  blocks[0][1]={t:'D',x:32,y:16,b:2}
  const state:GameStateDTO={blocks,stage,blast:0,bomb:0,bonus:0,slowFloors:[]}
  const dto:StartGameDTO={roomId,state,players:sprites.map((sprite,index)=>({sprite,nick:'P'+index}))}
  initializeFlexBoard(roomId,state);initializeRianRound(roomId)
  beginRankingRound(roomId,peers.map(p=>p.id),state)
  initializeCombatRoom(io,dto)
  const ready=()=>peers.forEach(p=>onReady(io,p))
  const bomb=(id:string,epoch=0):PlaceBombDTO=>({roomId,i:id,p:99,r:999,x:208,y:176,a:[10,12],gcEpoch:epoch})
  const updates=()=>events.filter(e=>e.name==='combat_update').map(e=>e.dto as CombatUpdateDTO)
  const cleanup=()=>{cancelRankingRound(roomId);clearRianRound(roomId)}
  return {roomId,events,peers,io,dto,ready,bomb,updates,cleanup}
}
test('handlers v1 exigem prontidão coletiva e não aceitam coordenadas/alcance forjados',()=>{
  withClock(advance=>{
    const f=fixture('authority')
    try{
      const p=f.peers[0];assert.equal(f.dto.state.combatProtocol,1)
      onReady(f.io,p);onPlaceBomb(f.io,p,f.bomb('before'))
      assert.deepEqual(combatBombIds(f.roomId),[])
      onReady(f.io,f.peers[1]);onPlaceBomb(f.io,p,f.bomb('A'))
      const pb=f.events.find(e=>e.name==='pb')!.dto
      assert.deepEqual({a:pb.a,x:pb.x,y:pb.y,r:pb.r,p:pb.p},{a:[0,0],x:16,y:16,r:2,p:0})
      onPlaceBomb(f.io,p,f.bomb('A'));onPlaceBomb(f.io,p,f.bomb('B'))
      assert.deepEqual(combatBombIds(f.roomId),['A'])
      assert.equal(f.updates().flatMap(u=>u.bombs).length,1)
      advance(2999);assert.equal(f.updates().flatMap(u=>u.blasts).length,0)
    }finally{f.cleanup()}
  })
})
test('cliente não confirma impacto, derrota, vida extra, terreno ou resolução de bomba',()=>{
  withClock(advance=>{
    const f=fixture('forged')
    try{
      f.ready();const p=f.peers[0];onPlaceBomb(f.io,p,f.bomb('A'))
      onKickImpact(f.io,p,{i:'A',x:208,y:176});onKill(f.io,p,{p:0})
      onFrankLifeUsed(f.io,p);onFlexBlockDestroyed(p,{a:[0,1],revision:0});onRianBombResolved(p,'A')
      assert.equal(p.data.alive,true);assert.equal(p.data.frankLifeUsed,false)
      assert.equal(fieldTerrain(f.roomId)?.[0][1]?.t,'D');assert.deepEqual(combatBombIds(f.roomId),['A'])
      assert.equal(f.events.filter(e=>['kl','kick_impact','frank_life_used'].includes(e.name)).length,0)
      advance(3000)
      assert.deepEqual(f.updates().flatMap(u=>u.frank),[0])
      assert.equal(p.data.frankLifeUsed,true)
      assert.equal(f.events.filter(e=>e.name==='frank_life_used').length,1)
      advance(3500);assert.equal(f.updates().flatMap(u=>u.blasts).length,1)
      assert.deepEqual(f.updates().flatMap(u=>u.stock).map(s=>s.available),[0,1])
    }finally{f.cleanup()}
  })
})
test('destruição confirmada revela power-up somente após 600ms e coleta uma vez',()=>{
  withClock(advance=>{
    const f=fixture('reveal')
    try{
      f.ready();const p=f.peers[0];onPlaceBomb(f.io,p,f.bomb('A'))
      p.data.playerX=65;p.data.playerY=57;advance(3000)
      assert.deepEqual(f.updates().flatMap(u=>u.destroyed),[{a:[0,1],revision:0}])
      assert.equal(fieldTerrain(f.roomId)?.[0][1]?.t,'D')
      advance(3599);p.data.playerX=33;p.data.playerY=9
      onNullifyBlock(f.io,p,{roomId:f.roomId,a:[0,1],revision:0});assert.equal(f.events.filter(e=>e.name==='nb').length,0)
      advance(3600);assert.equal(fieldTerrain(f.roomId)?.[0][1]?.t,'B')
      onNullifyBlock(f.io,p,{roomId:f.roomId,a:[0,1],revision:0});onNullifyBlock(f.io,p,{roomId:f.roomId,a:[0,1],revision:0})
      assert.equal(f.events.filter(e=>e.name==='nb').length,1)
      onPlaceBomb(f.io,p,f.bomb('B'))
      assert.equal(f.events.filter(e=>e.name==='pb').at(-1)?.dto.r,3)
    }finally{f.cleanup()}
  })
})
test('Rian cancela o registro real; época anterior não ressuscita bomba',()=>{
  withClock(advance=>{
    const f=fixture('gc')
    try{
      f.ready();onPlaceBomb(f.io,f.peers[0],f.bomb('A'))
      onRianGarbageCollect(f.io,f.peers[1])
      assert.deepEqual(f.updates().flatMap(u=>u.canceled),['A'])
      assert.deepEqual(f.events.find(e=>e.name==='rian_gc_apply')?.dto.bombIds,['A'])
      assert.deepEqual(combatBombIds(f.roomId),[])
      onPlaceBomb(f.io,f.peers[0],f.bomb('STALE',0))
      advance(3000);assert.equal(f.updates().flatMap(u=>u.blasts).length,0)
      onPlaceBomb(f.io,f.peers[0],f.bomb('NEW',1));assert.deepEqual(combatBombIds(f.roomId),['NEW'])
    }finally{f.cleanup()}
  })
})
test('salas isoladas e ranking encerrado não executam timers antigos',()=>{
  withClock(advance=>{
    const a=fixture('isolated-a'),b=fixture('isolated-b')
    try{
      a.ready();b.ready();onPlaceBomb(a.io,a.peers[0],a.bomb('same'));onPlaceBomb(b.io,b.peers[0],b.bomb('same'))
      a.cleanup();advance(3000)
      assert.equal(a.updates().flatMap(u=>u.blasts).length,0)
      assert.equal(b.updates().flatMap(u=>u.blasts).length,1)
      assert.ok(b.updates().every(u=>u.roomId===b.roomId))
      assert.equal(combatBombIds(a.roomId),undefined)
    }finally{a.cleanup();b.cleanup()}
  })
})
test('morte súbita confirma parede, cancela bomba e elimina sem gastar Frank',()=>{
  withClock(advance=>{
    const f=fixture('wall')
    try{
      f.ready();advance(SUDDEN_DEATH_START_MS)
      const warning=f.events.find(e=>e.name==='combat_wall')!.dto
      assert.deepEqual(warning.a,[0,0]);assert.equal(warning.landed,false)
      onPlaceBomb(f.io,f.peers[0],f.bomb('A'))
      advance(Math.ceil(SUDDEN_DEATH_START_MS+wallFallMs([0,0])))
      assert.equal(fieldTerrain(f.roomId)?.[0][0]?.t,'I')
      assert.deepEqual(f.updates().flatMap(u=>u.canceled),['A'])
      assert.equal(f.peers[0].data.alive,false);assert.equal(f.peers[0].data.frankLifeUsed,false)
      assert.equal(f.events.filter(e=>e.name==='combat_wall').at(-1)?.dto.landed,true)
    }finally{f.cleanup()}
  })
})
test('ordem dos dois anéis, sem duplicatas, reproduz a grade original',()=>{
  const a=suddenDeathCells()
  assert.equal(a.length,80);assert.equal(new Set(a.map(x=>x.join(','))).size,80)
  assert.deepEqual(a[0],[0,0]);assert.deepEqual(a[43],[1,0]);assert.deepEqual(a[44],[1,1])
  assert.deepEqual(a.at(-1),[2,1])
})
test('movimento retransmite estado de carregamento do servidor, não o h forjado',()=>{
  withClock(()=>{
    const f=fixture('movement')
    try{
      f.ready();const p=f.peers[0]
      onMove(f.io,p,{roomId:f.roomId,h:1,m:0,p:99,s:'D',x:17,y:9,q:0})
      assert.equal(f.events.find(e=>e.name==='mv')?.dto.h,0)
      assert.equal(f.events.find(e=>e.name==='mv')?.dto.p,0)
    }finally{f.cleanup()}
  })
})

test('versão incompatível e comandos de outra rodada não são aceitos',()=>{
  assert.equal(combatProtocolCompatible(1),true)
  for(const v of [undefined,null,0,2,'1'])assert.equal(combatProtocolCompatible(v),false)
  assert.equal(combatRoomMatches('room',{roomId:'room'}),true)
  for(const v of [undefined,null,{},'room',{roomId:'old'}])assert.equal(combatRoomMatches('room',v),false)
  withClock(()=>{
    const f=fixture('identity')
    try{
      f.ready();const p=f.peers[0]
      onPlaceBomb(f.io,p,{...f.bomb('old'),roomId:'old'})
      onMove(f.io,p,{roomId:'old',h:0,m:0,p:0,s:'D',x:209,y:169})
      onCombatForfeit(p,{roomId:'old',p:1})
      assert.equal(p.data.alive,true);assert.equal(p.data.playerX,17);assert.deepEqual(combatBombIds(f.roomId),[])
      onCombatForfeit(p,{roomId:f.roomId,p:1})
      assert.equal(p.data.alive,false);assert.equal(f.peers[1].data.alive,true)
      assert.equal(f.events.filter(e=>e.name==='kl').length,1)
    }finally{f.cleanup()}
  })
})
test('Léo só revela depois de ação válida; pedidos bloqueados conservam invisibilidade',()=>{
  withClock(advance=>{
    const f=fixture('leo-v1',[13,1])
    try{
      f.ready();advance(100);const p=f.peers[0]
      p.data.leoActiveUntil=10100;p.data.leoReadyAt=40100
      onHoldBomb(f.io,p,{roomId:f.roomId,i:'missing',p:0})
      onFlingBomb(f.io,p,{roomId:f.roomId,i:'missing',p:0,s:'R',x:0,y:0})
      onPlaceBomb(f.io,p,{...f.bomb('stale'),roomId:'old'})
      assert.equal(p.data.leoActiveUntil,10100)
      onPlaceBomb(f.io,p,f.bomb('valid'))
      const reveal=f.events.findIndex(e=>e.name==='leo_state'),pb=f.events.findIndex(e=>e.name==='pb')
      assert.ok(reveal>=0&&reveal<pb);assert.equal(p.data.leoActiveUntil,0);assert.equal(p.data.leoReadyAt,30100)
    }finally{f.cleanup()}
  })
})
