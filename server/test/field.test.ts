import assert from 'node:assert/strict'
import test from 'node:test'
import { FIELD_STAGE,FIELD_WARNING_MS,fieldPhase,fieldInterval,fieldPlayerCell,rainPlan,rollingPlan,rollPath } from '../../shared/field'
import { initializeFlexBoard,fieldTerrain,destroyFieldTerrain,clearFlexBoard } from '../src/flex'
import type { BlockDTO,GameStateDTO } from '../../shared/dto'
const grid=()=>Array.from({length:11},()=>Array<BlockDTO|null>(13).fill(null))
test('Campo é estágio zero e aviso de 1500ms',()=>{
  assert.equal(FIELD_STAGE,0);assert.equal(FIELD_WARNING_MS,1500)
})
test('intervalo normal varia de 7 a 12 segundos',()=>{
  assert.equal(fieldInterval(0,()=>0),7000)
  assert.equal(fieldInterval(59999,()=>0.99999),12000)
})
test('prorrogação muda nos limites 60/90/120 segundos',()=>{
  for(const [ms,phase,interval] of [[60000,1,7000],[90000,2,5000],[120000,3,3000]]){
    assert.equal(fieldPhase(ms-1),phase-1);assert.equal(fieldPhase(ms),phase)
    assert.equal(fieldInterval(ms),interval)
  }
})
test('chuva sorteia casas distintas, respeita paredes e protege nascimentos no início',()=>{
  const g=grid();g[0][2]={t:'I',x:48,y:16}
  const p=rainPlan(g,10000,()=>0.99)
  assert.equal(p.cells.length,3)
  assert.equal(new Set(p.cells.map(a=>a.join(','))).size,3)
  assert.ok(p.cells.every(([r,c])=>g[r][c]?.t!=='I'))
  const first=rainPlan(g,10000,()=>0)
  assert.deepEqual(first.cells,[[0,3]])
})
test('chuva pode atingir destrutíveis e não repete casas',()=>{
  const g=grid();g[0][2]={t:'D',x:48,y:16,b:2}
  assert.deepEqual(rainPlan(g,10000,()=>0).cells,[[0,2]])
})
test('trajetória horizontal para no primeiro destrutível',()=>{
  const g=grid();g[2][3]={t:'D',x:64,y:48}
  assert.deepEqual(rollPath(g,[2,0],'R'),[[2,0],[2,1],[2,2],[2,3]])
})
test('trajetória vertical respeita indestrutíveis e bordas',()=>{
  const g=grid();g[3][4]={t:'I',x:80,y:64}
  assert.deepEqual(rollPath(g,[0,4],'D'),[[0,4],[1,4],[2,4]])
  assert.deepEqual(rollPath(g,[0,4],'U'),[[0,4]])
  assert.deepEqual(rollPath(g,[3,4],'D'),[])
})
test('bola rasteira tem trajetória válida ou fallback quando não há corredor',()=>{
  const g=grid(),p=rollingPlan(g,()=>0)
  assert.equal(p?.kind,'roll');assert.equal(p?.side,'R');assert.equal(p?.cells.length,13)
  assert.equal(rollingPlan([[{t:'I',x:16,y:16}]],()=>0),null)
})
test('posição dos quatro spawns é convertida para a mesma grade do Player',()=>{
  assert.deepEqual(fieldPlayerCell(17,9),[0,0])
  assert.deepEqual(fieldPlayerCell(209,9),[0,12])
  assert.deepEqual(fieldPlayerCell(17,169),[10,0])
  assert.deepEqual(fieldPlayerCell(209,169),[10,12])
})
test('destruição do Campo usa o terreno do Flex, preserva bônus e não destrói I',()=>{
  const blocks=grid();blocks[0][2]={t:'D',x:48,y:16,b:2};blocks[1][1]={t:'I',x:32,y:32}
  const state:GameStateDTO={stage:0,blast:0,bomb:0,bonus:0,slowFloors:[],blocks}
  initializeFlexBoard('field-test',state)
  try{
    assert.equal(destroyFieldTerrain('field-test',[0,2]),0)
    assert.equal(fieldTerrain('field-test')?.[0][2]?.t,'B')
    assert.equal(destroyFieldTerrain('field-test',[0,2]),null)
    assert.equal(destroyFieldTerrain('field-test',[1,1]),null)
    assert.equal(destroyFieldTerrain('field-test',[-1,0]),null)
  }finally{clearFlexBoard('field-test')}
})

import type { Server } from 'socket.io'
import type { Socket } from '../src/extends'
import { initializeFieldRound,startFieldWhenReady,stopFieldRound } from '../src/field'
import { beginRankingRound,cancelRankingRound } from '../src/ranking'

function withFieldClock(run:(advance:(ms:number)=>void)=>void){
  let now=0,seq=0
  const pending=new Map<number,{at:number;fn:()=>void}>()
  const oldNow=Date.now,oldRandom=Math.random,oldSet=setTimeout,oldClear=clearTimeout
  Date.now=()=>now
  Math.random=()=>0
  globalThis.setTimeout=((fn:()=>void,ms=0)=>{
    const id=++seq;pending.set(id,{at:now+ms,fn});return id
  }) as unknown as typeof setTimeout
  globalThis.clearTimeout=((id:number)=>{pending.delete(id)}) as unknown as typeof clearTimeout
  const advance=(ms:number)=>{
    const end=now+ms
    while(true){
      const next=[...pending.entries()].sort((a,b)=>a[1].at-b[1].at)[0]
      if(!next||next[1].at>end)break
      now=next[1].at;pending.delete(next[0]);next[1].fn()
    }
    now=end
  }
  try{run(advance)}finally{
    Date.now=oldNow;Math.random=oldRandom
    globalThis.setTimeout=oldSet;globalThis.clearTimeout=oldClear
  }
}
function roundFixture(stage=0){
  const roomId='field-round',events:{event:string;data:any}[]=[]
  const makePlayer=(index:number,x:number,y:number)=>({
    id:'p'+index,connected:true,rooms:new Set([roomId]),
    data:{roomId,index,alive:true,backtrackRoundReady:false,playerX:x,playerY:y,
      spriteId:index===0?10:8,frankLifeUsed:false,stunnedUntil:0,nick:'P'+index,wins:0,lobbyId:''}
  } as unknown as Socket)
  const a=makePlayer(0,17,9),b=makePlayer(1,209,169)
  const peers=new Map([[a.id,a],[b.id,b]])
  const io={sockets:{sockets:peers,adapter:{rooms:new Map([[roomId,new Set(peers.keys())]])}},
    to:()=>({emit:(event:string,data:any)=>events.push({event,data})})} as unknown as Server
  const blocks=grid()
  const state:GameStateDTO={stage,blast:0,bomb:0,bonus:0,slowFloors:[],blocks}
  initializeFlexBoard(roomId,state)
  beginRankingRound(roomId,[a.id,b.id],state)
  initializeFieldRound(roomId,stage,[a.id,b.id])
  const ready=()=>{a.data.backtrackRoundReady=true;b.data.backtrackRoundReady=true;startFieldWhenReady(io,roomId)}
  const cleanup=()=>{stopFieldRound(roomId);cancelRankingRound(roomId);clearFlexBoard(roomId)}
  return {a,b,io,roomId,events,ready,cleanup}
}
test('somente Campo e somente após ready coletivo; primeiro aviso em 10s',()=>{
  withFieldClock(advance=>{
    const f=roundFixture()
    try{
      f.a.data.backtrackRoundReady=true
      startFieldWhenReady(f.io,f.roomId);advance(15000)
      assert.equal(f.events.length,0)
      f.ready();f.ready();advance(9999);assert.equal(f.events.length,0)
      advance(1);assert.equal(f.events.filter(e=>e.event==='field_warning').length,1)
      advance(1499);assert.equal(f.events.filter(e=>e.event==='field_impact').length,0)
      advance(1);assert.equal(f.events.filter(e=>e.event==='field_impact').length,1)
    }finally{f.cleanup()}
    for(const stage of [1,2]){
      const other=roundFixture(stage)
      try{other.ready();advance(130000);assert.equal(other.events.length,0)}finally{other.cleanup()}
    }
  })
})
test('chuva elimina Frank sem gastar vida extra, confirma antes do resultado e cancela eventos',()=>{
  withFieldClock(advance=>{
    const f=roundFixture()
    try{
      f.ready();advance(10000)
      const [r,c]=f.events.find(e=>e.event==='field_warning')!.data.cells[0]
      f.a.data.playerX=(c+1)*16+1;f.a.data.playerY=r*16+9
      advance(1500)
      const result=f.events.find(e=>e.event==='field_impact')!.data
      assert.deepEqual(result.killed,[0])
      assert.equal(f.a.data.alive,false);assert.equal(f.a.data.frankLifeUsed,false)
      advance(400)
      assert.equal(f.events.find(e=>e.event==='round_result')?.data.outcome,'victory')
      const count=f.events.length;advance(130000);assert.equal(f.events.length,count)
    }finally{f.cleanup()}
  })
})
test('bola rasteira alterna após chuva, atordoa uma vez e não mata',()=>{
  withFieldClock(advance=>{
    const f=roundFixture()
    try{
      f.ready();advance(17000)
      const warnings=f.events.filter(e=>e.event==='field_warning')
      assert.deepEqual(warnings.map(e=>e.data.kind),['rain','roll'])
      const [r,c]=warnings[1].data.cells[0]
      f.a.data.playerX=(c+1)*16+1;f.a.data.playerY=r*16+9
      advance(1500)
      const hit=f.events.find(e=>e.event==='field_impact'&&e.data.kind==='roll')!.data
      assert.deepEqual(hit.stunned,[0]);assert.deepEqual(hit.killed,[])
      assert.equal(f.a.data.stunnedUntil,20500);assert.equal(f.a.data.alive,true)
      const [nr,nc]=warnings[1].data.cells[1]
      f.a.data.playerX=(nc+1)*16+1;f.a.data.playerY=nr*16+9
      advance(100)
      assert.equal(f.events.filter(e=>e.event==='field_impact'&&e.data.stunned.includes(0)).length,1)
    }finally{f.cleanup()}
  })
})
test('prorrogação anuncia fases e encerramento remove timers pendentes',()=>{
  withFieldClock(advance=>{
    const f=roundFixture()
    try{
      // Jogadores fora da trajetória dos testes determinísticos para preservar a rodada.
      f.a.data.playerX=209;f.a.data.playerY=169
      f.b.data.playerX=209;f.b.data.playerY=153
      f.ready();advance(120000)
      assert.deepEqual(f.events.filter(e=>e.event==='field_overtime').map(e=>e.data.level),[1,2,3])
      cancelRankingRound(f.roomId)
      const count=f.events.length;advance(100000);assert.equal(f.events.length,count)
    }finally{f.cleanup()}
  })
})
