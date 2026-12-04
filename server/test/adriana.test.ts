import assert from 'node:assert/strict'
import test from 'node:test'
import type { Server } from 'socket.io'
import type { Socket } from '../src/extends'
import type { PlaceBombDTO } from '../../shared/dto'
import { ADRIANA_SPRITE_ID, rotationActive, rotationWindow, traceDiagonalBlast, diagonalHitsTile } from '../../shared/adriana'
import { onAdrianaRotation, stampAdrianaBomb } from '../src/adriana'
const empty=()=>Array.from({length:7},()=>Array<{t:string}|null>(7).fill(null))
const makeBomb=():PlaceBombDTO=>({a:[3,3],i:'B',p:0,r:3,x:64,y:64,gcEpoch:0})
function setup(){
  const roomId='adriana-test'
  const events:{event:string;dto:any}[]=[]
  function player(id:string,index:number,spriteId:number){
    return {id,connected:true,rooms:new Set([roomId]),
      data:{roomId,index,spriteId,alive:true,backtrackRoundReady:true,stunnedUntil:0,adrianaRotationUntil:0,adrianaReadyAt:0},
      emit:(event:string,dto:any)=>events.push({event,dto})} as unknown as Socket
  }
  const adriana=player('adriana',0,ADRIANA_SPRITE_ID),other=player('other',1,5)
  const room=new Set([adriana.id,other.id])
  const io={sockets:{adapter:{rooms:new Map([[roomId,room]])},sockets:new Map([[adriana.id,adriana],[other.id,other]])},
    to:()=>({emit:(event:string,dto:any)=>events.push({event,dto})})} as unknown as Server
  return {io,adriana,other,events}
}
test('Adriana é sprite 3; Flex (7) não recebe rotação',()=>{
  assert.equal(ADRIANA_SPRITE_ID,3)
  assert.equal(rotationActive(7,9000,8999),false)
})
test('janela ativa 8s, recarga 15s a partir do fim',()=>{
  assert.deepEqual(rotationWindow(1000),{activeUntil:9000,readyAt:24000})
  assert.equal(rotationActive(ADRIANA_SPRITE_ID,9000,8999),true)
  assert.equal(rotationActive(ADRIANA_SPRITE_ID,9000,9000),false)
  assert.equal(rotationActive(5,9000,8999),false)
})
test('servidor confirma uma ativação e recusa novas antes de 23s',()=>{
  const f=setup()
  onAdrianaRotation(f.io,f.adriana,1000)
  assert.deepEqual(f.events[0].dto,{roomId:'adriana-test',p:0,activeMs:8000,readyInMs:23000})
  assert.equal(f.events[0].event,'adriana_rotation_apply')
  onAdrianaRotation(f.io,f.adriana,8999)
  onAdrianaRotation(f.io,f.adriana,9000)
  onAdrianaRotation(f.io,f.adriana,23999)
  assert.equal(f.events.filter(e=>e.event==='adriana_rotation_apply').length,1)
  onAdrianaRotation(f.io,f.adriana,24000)
  assert.equal(f.events.at(-1)?.event,'adriana_rotation_apply')
})
test('rejeita personagem errado, stun, morto e sala ainda não pronta',()=>{
  const f=setup()
  onAdrianaRotation(f.io,f.other,1000)
  f.adriana.data.stunnedUntil=2000
  onAdrianaRotation(f.io,f.adriana,1000)
  f.adriana.data.stunnedUntil=0
  f.adriana.data.alive=false
  onAdrianaRotation(f.io,f.adriana,1000)
  f.adriana.data.alive=true
  f.other.data.backtrackRoundReady=false
  onAdrianaRotation(f.io,f.adriana,1000)
  assert.equal(f.events.every(e=>e.event==='adriana_rotation_reject'),true)
  assert.equal(f.adriana.data.adrianaReadyAt,0)
})
test('cada bomba recebe padrão no instante da colocação',()=>{
  const f=setup()
  const before=makeBomb()
  before.diagonal=true
  stampAdrianaBomb(f.adriana,before,999)
  assert.equal(before.diagonal,false)
  onAdrianaRotation(f.io,f.adriana,1000)
  const first=makeBomb(),last=makeBomb(),after=makeBomb()
  stampAdrianaBomb(f.adriana,first,1000)
  stampAdrianaBomb(f.adriana,last,8999)
  stampAdrianaBomb(f.adriana,after,9000)
  assert.equal(first.diagonal,true)
  assert.equal(last.diagonal,true)
  assert.equal(after.diagonal,false)
  assert.equal(before.diagonal,false)
})
test('outro personagem não consegue forjar modo diagonal',()=>{
  const f=setup(),b=makeBomb()
  b.diagonal=true
  stampAdrianaBomb(f.other,b,1000)
  assert.equal(b.diagonal,undefined)
})
test('explosão X usa quatro diagonais, não eixos normais',()=>{
  const b=traceDiagonalBlast(empty(),[3,3],3)
  assert.equal(b.damage.length,9)
  assert.equal(diagonalHitsTile(b.damage,[1,1]),true)
  assert.equal(diagonalHitsTile(b.damage,[5,5]),true)
  assert.equal(diagonalHitsTile(b.damage,[3,4]),false)
  assert.equal(diagonalHitsTile(b.damage,[4,3]),false)
  assert.equal(diagonalHitsTile(b.damage,[0,0]),false)
})
test('bloco D encerra raio, sem dano atrás dele',()=>{
  const grid=empty()
  grid[2][2]={t:'D'}
  const b=traceDiagonalBlast(grid,[3,3],4)
  assert.deepEqual(b.destructible,[[2,2]])
  assert.equal(diagonalHitsTile(b.damage,[2,2]),false)
  assert.equal(diagonalHitsTile(b.damage,[1,1]),false)
})
test('parede I e bordas bloqueiam sem serem destruídas',()=>{
  const grid=empty()
  grid[2][2]={t:'I'}
  const b=traceDiagonalBlast(grid,[3,3],99)
  assert.equal(b.destructible.length,0)
  assert.equal(diagonalHitsTile(b.damage,[1,1]),false)
  assert.ok(b.damage.every(([r,c])=>r>=0&&r<7&&c>=0&&c<7))
  assert.deepEqual(traceDiagonalBlast(grid,[-1,0],3),{damage:[],destructible:[]})
})
test('bombas e bônus no raio não interrompem a cascata',()=>{
  const grid=empty()
  grid[4][4]={t:'O'}
  grid[5][5]={t:'B'}
  const b=traceDiagonalBlast(grid,[3,3],4)
  assert.equal(diagonalHitsTile(b.damage,[4,4]),true)
  assert.equal(diagonalHitsTile(b.damage,[5,5]),true)
  assert.equal(diagonalHitsTile(b.damage,[6,6]),true)
})
test('alcance zero preserva vírus e alcance um atinge só centro',()=>{
  assert.deepEqual(traceDiagonalBlast(empty(),[3,3],0),{damage:[],destructible:[]})
  assert.deepEqual(traceDiagonalBlast(empty(),[3,3],1).damage,[[3,3]])
})


test('motivo explícito em recusas de stun, rodada e cooldown',()=>{
  const f=setup()
  f.adriana.data.stunnedUntil=2000
  onAdrianaRotation(f.io,f.adriana,1000)
  assert.equal(f.events.at(-1)?.dto.reason,'stunned')
  f.adriana.data.stunnedUntil=0
  f.other.data.backtrackRoundReady=false
  onAdrianaRotation(f.io,f.adriana,1000)
  assert.equal(f.events.at(-1)?.dto.reason,'not-ready')
  f.other.data.backtrackRoundReady=true
  onAdrianaRotation(f.io,f.adriana,1000)
  onAdrianaRotation(f.io,f.adriana,1001)
  assert.equal(f.events.at(-1)?.dto.reason,'cooldown')
  assert.equal(f.adriana.data.adrianaReadyAt,24000)
})
