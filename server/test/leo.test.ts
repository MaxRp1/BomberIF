import assert from 'node:assert/strict'
import test from 'node:test'
import type { Server } from 'socket.io'
import type { Socket } from '../src/extends'
import type { PlaceBombDTO } from '../../shared/dto'
import { LEO_SPRITE_ID,leoWindow,leoEnd,leoOpacity,characterSpritePath } from '../../shared/leo'
import { onLeoIncognito,revealLeo,resetLeo } from '../src/leo'
import { onPlaceBomb,onHoldBomb,onFlingBomb } from '../src/game'
import { initializeRianRound,clearRianRound } from '../src/rian'
function fixture(){
  const roomId='leo-test',events:{event:string;data:any;target:string}[]=[]
  const player=(id:string,index:number,spriteId:number)=>({
    id,connected:true,rooms:new Set([roomId]),data:{roomId,index,spriteId,alive:true,
      backtrackRoundReady:true,stunnedUntil:0,leoActiveUntil:0,leoReadyAt:0},
    emit:(event:string,data:any)=>events.push({event,data,target:id})
  } as unknown as Socket)
  const leo=player('leo',0,LEO_SPRITE_ID),guest=player('guest',1,8)
  const io={sockets:{adapter:{rooms:new Map([[roomId,new Set([leo.id,guest.id])]])},
    sockets:new Map([[leo.id,leo],[guest.id,guest]])},
    to:(target:string)=>({emit:(event:string,data:any)=>events.push({event,data,target})})
  } as unknown as Server
  return {roomId,events,leo,guest,io,
    activate:(now:number)=>onLeoIncognito(io,leo,{roomId},now)}
}
test('Guia Anônima: dez segundos e recarga de trinta depois do fim',()=>{
  assert.deepEqual(leoWindow(1000),{activeUntil:11000,readyAt:41000})
  assert.deepEqual(leoEnd(11000,41000,5000),{activeUntil:0,readyAt:35000})
  assert.deepEqual(leoEnd(11000,41000,11000),{activeUntil:11000,readyAt:41000})
})
test('opacidade é diferente por cliente, não muda outros personagens',()=>{
  assert.equal(leoOpacity(LEO_SPRITE_ID,true,true,11000,1000),.35)
  assert.equal(leoOpacity(LEO_SPRITE_ID,true,false,11000,1000),0)
  assert.equal(leoOpacity(LEO_SPRITE_ID,true,false,11000,11000),1)
  assert.equal(leoOpacity(LEO_SPRITE_ID,false,false,11000,1000),1)
  assert.equal(leoOpacity(12,true,false,11000,1000),1)
  assert.equal(characterSpritePath(LEO_SPRITE_ID),'/sprites/chars/13.webp')
  assert.equal(characterSpritePath(12),'/sprites/chars/12.png')
})
test('ativação confirmada a todos; recarga impede novo uso até 40s',()=>{
  const f=fixture();f.activate(1000)
  assert.deepEqual(f.events[0],{event:'leo_state',target:f.roomId,
    data:{roomId:f.roomId,p:0,activeMs:10000,readyInMs:40000}})
  f.activate(11000);f.activate(40999)
  assert.equal(f.events.at(-1)?.data.reason,'cooldown')
  assert.equal(f.events.at(-1)?.target,'leo')
  f.activate(41000)
  assert.equal(f.events.filter(e=>e.event==='leo_state').length,2)
})
test('encerramento por stun é único e recarga parte do instante real',()=>{
  const f=fixture();f.activate(1000)
  assert.equal(revealLeo(f.io,f.leo,'stun',4000),true)
  assert.equal(f.leo.data.leoReadyAt,34000)
  assert.equal(f.events.at(-1)?.data.activeMs,0)
  assert.equal(f.events.at(-1)?.data.readyInMs,30000)
  assert.equal(revealLeo(f.io,f.leo,'stun',5000),false)
  f.activate(33999);assert.equal(f.events.at(-1)?.event,'leo_reject')
  f.activate(34000);assert.equal(f.events.at(-1)?.event,'leo_state')
})
test('valida personagem, rodada, sala, vida, stun e bomba na mão',()=>{
  const f=fixture()
  onLeoIncognito(f.io,f.guest,{roomId:f.roomId},1000)
  assert.equal(f.events.at(-1)?.data.reason,'unavailable')
  onLeoIncognito(f.io,f.leo,{roomId:'outra'},1000)
  assert.equal(f.events.length,1)
  f.leo.data.alive=false;f.activate(1000)
  assert.equal(f.events.at(-1)?.data.reason,'unavailable')
  f.leo.data.alive=true;f.guest.data.backtrackRoundReady=false;f.activate(1000)
  assert.equal(f.events.at(-1)?.data.reason,'not-ready')
  f.guest.data.backtrackRoundReady=true;f.leo.data.stunnedUntil=2000;f.activate(1000)
  assert.equal(f.events.at(-1)?.data.reason,'stunned')
  f.leo.data.stunnedUntil=0;f.leo.data.backtrackHolding=true;f.leo.data.backtrackHoldingUntil=2000;f.activate(1000)
  assert.equal(f.events.at(-1)?.data.reason,'holding')
  assert.equal(f.leo.data.leoReadyAt,0)
})
test('PB rejeitado não revela; bomba registrada revela antes do eco e não reinicia duas vezes',t=>{
  t.mock.timers.enable({apis:['Date'],now:1000})
  const f=fixture();initializeRianRound(f.roomId)
  try{
    f.activate(1000)
    const bomb:PlaceBombDTO={a:[0,0],i:'b',p:0,r:2,x:16,y:16,gcEpoch:0}
    onPlaceBomb(f.io,f.leo,{...bomb,gcEpoch:99})
    assert.equal(f.leo.data.leoActiveUntil,11000)
    t.mock.timers.tick(2000)
    onPlaceBomb(f.io,f.leo,bomb)
    assert.deepEqual(f.events.slice(-2).map(e=>e.event),['leo_state','pb'])
    assert.equal(f.events.at(-2)?.data.reason,'bomb')
    assert.equal(f.leo.data.leoReadyAt,33000)
    onPlaceBomb(f.io,f.leo,bomb)
    assert.equal(f.leo.data.leoReadyAt,33000)
    assert.equal(f.events.filter(e=>e.event==='leo_state').length,2)
  }finally{clearRianRound(f.roomId)}
})
test('carregar e arremessar encerram; reset limpa janela para próxima rodada',t=>{
  t.mock.timers.enable({apis:['Date'],now:1000})
  const f=fixture();f.activate(1000)
  onHoldBomb(f.io,f.leo,{i:'b',p:0})
  assert.deepEqual(f.events.slice(-2).map(e=>e.event),['leo_state','hb'])
  assert.equal(f.events.at(-2)?.data.reason,'hold')
  resetLeo(f.leo);f.leo.data.backtrackHolding=false
  f.activate(1000)
  onFlingBomb(f.io,f.leo,{i:'b',p:0,s:'R',x:16,y:16})
  assert.deepEqual(f.events.slice(-2).map(e=>e.event),['leo_state','fb'])
  resetLeo(f.leo)
  assert.equal(f.leo.data.leoActiveUntil,0);assert.equal(f.leo.data.leoReadyAt,0)
})
