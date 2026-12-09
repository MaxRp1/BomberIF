import assert from 'node:assert/strict'
import test from 'node:test'
import { FLEX_EDIT_COOLDOWN_MS, FLEX_SPRITE_ID, flexBlockDTO, flexEditForCell, flexFrontCell, flexTargetOverlapsPlayer } from '../../shared/flex'
import { initializeFlexBoard, onFlexBlockDestroyed, onFlexBombPlaced, onFlexBonusPicked, onFlexEdit } from '../src/flex'
import type { Server } from 'socket.io'
import type { Socket } from '../src/extends'
import type { BlockDTO, GameStateDTO } from '../../shared/dto'
import { onNullifyBlock } from '../src/game'

function makeState():GameStateDTO {
  const blocks:(BlockDTO|null)[][]=Array.from({length:11},()=>Array(13).fill(null))
  blocks[3][3]={t:'D',x:64,y:64,b:2}
  blocks[4][4]={t:'I',x:80,y:80}
  blocks[2][2]={t:'D',x:48,y:48}
  return {blast:0,bomb:0,bonus:0,stage:0,slowFloors:[],blocks}
}
// O servidor agora confere contato com o item antes de validá-lo.
// Esta função simula chegar até o bônus, coletá-lo e voltar à
// posição inicial para continuar testando a habilidade de Flex.
function pickup(f:ReturnType<typeof setup>,axes:[number,number]) {
  const x=f.socket.data.playerX,y=f.socket.data.playerY
  f.socket.data.playerX=(axes[1]+1)*16
  f.socket.data.playerY=(axes[0]+1)*16-7
  const received=onFlexBonusPicked(f.socket,axes)
  f.socket.data.playerX=x
  f.socket.data.playerY=y
  return received
}

function setup(name:string){
  const roomId='flex-'+name
  const events:{event:string;data:any}[]=[]
  const broadcasts:{event:string;data:any}[]=[]
  const socket={
    id:'flex-1',connected:true,rooms:new Set([roomId]),
    data:{roomId,index:0,spriteId:FLEX_SPRITE_ID,alive:true,
      playerX:49,playerY:57,flexFacing:'R',backtrackRoundReady:true,
      stunnedUntil:0,flexSkillReadyAt:0},
    emit:(event:string,data:any)=>events.push({event,data})
  } as unknown as Socket
  const other={
    id:'other',connected:true,rooms:new Set([roomId]),
    data:{roomId,index:1,spriteId:8,alive:true,
      playerX:209,playerY:169,backtrackRoundReady:true,stunnedUntil:0}
  } as unknown as Socket
  const members=new Set([socket.id,other.id])
  const sockets=new Map([[socket.id,socket],[other.id,other]])
  const io={
    sockets:{adapter:{rooms:new Map([[roomId,members]])},sockets},
    to:(room:string)=>({emit:(event:string,data:any)=>{assert.equal(room,roomId);broadcasts.push({event,data})}})
  } as unknown as Server
  initializeFlexBoard(roomId,makeState())
  return {roomId,socket,other,events,broadcasts,io}
}

test('Flex é sprite 7 e recarga tem 15 segundos',()=>{
  assert.equal(FLEX_SPRITE_ID,7)
  assert.equal(FLEX_EDIT_COOLDOWN_MS,15000)
})

test('identifica a célula exatamente à frente nas quatro direções e bordas',()=>{
  assert.deepEqual(flexFrontCell(49,57,'R'),{row:3,column:3})
  assert.deepEqual(flexFrontCell(49,57,'L'),{row:3,column:1})
  assert.deepEqual(flexFrontCell(49,57,'U'),{row:2,column:2})
  assert.deepEqual(flexFrontCell(49,57,'D'),{row:4,column:2})
  assert.equal(flexFrontCell(17,9,'L'),null)
  assert.equal(flexFrontCell(209,169,'D'),null)
  assert.equal(flexFrontCell(NaN,9,'R'),null)
})

test('bloco D remove, vazio coloca, I e bônus não são editáveis',()=>{
  assert.equal(flexEditForCell('D'),'remove')
  assert.equal(flexEditForCell(null),'place')
  assert.equal(flexEditForCell('I'),null)
  assert.equal(flexEditForCell('B'),null)
  assert.deepEqual(flexBlockDTO(3,3,2),{t:'D',x:64,y:64,flexVersion:2})
})

test('o servidor remove o destrutível e revela o power-up existente',()=>{
  const f=setup('remove')
  onFlexEdit(f.io,f.socket,{expected:'remove'})
  assert.equal(f.broadcasts.length,1)
  assert.deepEqual(f.broadcasts[0],{event:'flex_edit_apply',data:{
    roomId:f.roomId,p:0,a:[3,3],mode:'remove',revision:1,cooldownMs:15000
  }})
  assert.ok(f.socket.data.flexSkillReadyAt>Date.now())
  f.socket.data.flexSkillReadyAt=0
  onFlexEdit(f.io,f.socket,{expected:'remove'})
  assert.equal(f.events.at(-1)?.data.reason,'blocked')
})

test('após coletar bônus, cria um bloco normal sem item e com revisão incrementada',()=>{
  const f=setup('pickup')
  onFlexEdit(f.io,f.socket,{expected:'remove'})
  pickup(f,[3,3])
  f.socket.data.flexSkillReadyAt=0
  onFlexEdit(f.io,f.socket,{expected:'place'})
  assert.equal(f.broadcasts.length,2)
  assert.deepEqual(f.broadcasts[1].data,{
    roomId:f.roomId,p:0,a:[3,3],mode:'place',revision:2,cooldownMs:15000
  })
})

test('destruição por explosão e revisões antigas não apagam bloco novo',()=>{
  const f=setup('revisions')
  onFlexBlockDestroyed(f.socket,{a:[3,3],revision:0})
  pickup(f,[3,3])
  onFlexEdit(f.io,f.socket,{expected:'place'})
  assert.equal(f.broadcasts.at(-1)?.data.mode,'place')
  onFlexBlockDestroyed(f.socket,{a:[3,3],revision:0})
  f.socket.data.flexSkillReadyAt=0
  onFlexEdit(f.io,f.socket,{expected:'remove'})
  assert.equal(f.broadcasts.at(-1)?.data.mode,'remove')
  onFlexBlockDestroyed(f.socket,{a:[3,3],revision:1})
  f.socket.data.flexSkillReadyAt=0
  onFlexEdit(f.io,f.socket,{expected:'place'})
  assert.equal(f.broadcasts.at(-1)?.data.mode,'place')
  assert.equal(f.broadcasts.at(-1)?.data.revision,3)
})

test('não pode editar parede I nem atravessar a borda',()=>{
  const f=setup('walls')
  f.socket.data.playerX=65
  f.socket.data.playerY=73
  f.socket.data.flexFacing='R'
  onFlexEdit(f.io,f.socket,{expected:'remove'})
  assert.equal(f.events.at(-1)?.data.reason,'blocked')
  f.socket.data.playerX=17
  f.socket.data.playerY=9
  f.socket.data.flexFacing='L'
  onFlexEdit(f.io,f.socket,{expected:'remove'})
  assert.equal(f.events.at(-1)?.data.reason,'blocked')
  assert.equal(f.broadcasts.length,0)
})

test('não coloca bloco sobre adversário ou próprio jogador',()=>{
  const f=setup('player')
  f.socket.data.flexFacing='L' // célula [3,1], vazia
  f.other.data.playerX=33
  f.other.data.playerY=57
  onFlexEdit(f.io,f.socket,{expected:'place'})
  assert.equal(f.events.at(-1)?.data.reason,'occupied')
  assert.equal(f.socket.data.flexSkillReadyAt,0)
  f.other.data.playerX=209
  f.other.data.playerY=169
  onFlexEdit(f.io,f.socket,{expected:'place'})
  assert.equal(f.broadcasts.at(-1)?.data.mode,'place')
  assert.equal(flexTargetOverlapsPlayer(3,1,33,57),true)
})

test('não coloca bloco sobre bomba conhecida pelo servidor',()=>{
  const f=setup('bomb')
  f.socket.data.flexFacing='L'
  onFlexBombPlaced(f.socket,'bomb-1',[3,1])
  onFlexEdit(f.io,f.socket,{expected:'place'})
  assert.equal(f.events.at(-1)?.data.reason,'occupied')
  assert.equal(f.broadcasts.length,0)
})

test('repetições durante recarga são rejeitadas sem nova edição',()=>{
  const f=setup('cooldown')
  onFlexEdit(f.io,f.socket,{expected:'remove'})
  onFlexEdit(f.io,f.socket,{expected:'remove'})
  assert.equal(f.broadcasts.length,1)
  assert.equal(f.events.at(-1)?.data.reason,'cooldown')
  assert.ok(f.events.at(-1)?.data.remainingMs>0)
})

test('recusa pedidos de sprites rivais, mortos, atordoados ou desconectados',()=>{
  const f=setup('security')
  const scenarios=[
    ()=>{f.socket.data.spriteId=2},
    ()=>{f.socket.data.spriteId=FLEX_SPRITE_ID;f.socket.data.alive=false},
    ()=>{f.socket.data.alive=true;f.socket.data.stunnedUntil=Date.now()+2000},
    ()=>{f.socket.data.stunnedUntil=0;f.socket.data.backtrackRoundReady=false},
    ()=>{f.socket.data.backtrackRoundReady=true;f.socket.connected=false}
  ]
  for(const mutate of scenarios){
    mutate()
    onFlexEdit(f.io,f.socket,{expected:'remove'})
    assert.equal(f.events.at(-1)?.data.reason,'unavailable')
  }
  assert.equal(f.broadcasts.length,0)
})

test('a edição só inicia quando todos estão prontos e reinicia a cada rodada',()=>{
  const f=setup('ready')
  f.other.data.backtrackRoundReady=false
  onFlexEdit(f.io,f.socket,{expected:'remove'})
  assert.equal(f.events.at(-1)?.data.reason,'unavailable')
  f.other.data.backtrackRoundReady=true
  onFlexEdit(f.io,f.socket,{expected:'remove'})
  assert.equal(f.broadcasts.length,1)
  initializeFlexBoard(f.roomId,makeState())
  f.socket.data.flexSkillReadyAt=0
  onFlexEdit(f.io,f.socket,{expected:'remove'})
  assert.equal(f.broadcasts.length,2)
  assert.equal(f.broadcasts.at(-1)?.data.revision,1)
})

test('estado desatualizado do terreno não consome a habilidade',()=>{
  const f=setup('stale')
  onFlexEdit(f.io,f.socket,{expected:'place'})
  assert.equal(f.events.at(-1)?.data.reason,'blocked')
  assert.equal(f.socket.data.flexSkillReadyAt,0)
  assert.equal(f.broadcasts.length,0)
})


test('power-up revelado pelo Flex exige a revisão nova e confirma coleta única para a sala',()=>{
  const f=setup('pickup-revision')
  onFlexEdit(f.io,f.socket,{expected:'remove'})
  const revision=f.broadcasts[0].data.revision
  assert.equal(revision,1)
  f.socket.data.playerX=65
  f.socket.data.playerY=57
  onNullifyBlock(f.io,f.socket,{a:[3,3],revision:0})
  assert.equal(f.broadcasts.length,1,'revisão antiga não pode consumir o item')
  f.socket.data.gameStage=0
  onNullifyBlock(f.io,f.socket,{a:[3,3],revision})
  assert.deepEqual(f.broadcasts[1],{event:'nb',data:{
    roomId:f.roomId,a:[3,3],p:0,sequence:1,revision:1,b:2,mutation:undefined
  }})
  f.other.data.playerX=65
  f.other.data.playerY=57
  const count=f.broadcasts.length
  onNullifyBlock(f.io,f.other,{a:[3,3],revision})
  assert.equal(f.broadcasts.length,count,'nenhum outro jogador pode coletar novamente')
})
