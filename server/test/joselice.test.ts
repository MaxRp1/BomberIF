import assert from 'node:assert/strict'
import test from 'node:test'
import { JOSELICE_CLEANSE_COOLDOWN_MS, JOSELICE_SPRITE_ID, cleanseAllPenalties } from '../../shared/joselice'
import type { CleansableStatus } from '../../shared/joselice'
import { initialSignalMotion, PING_FIRST_PICKUP_PERCENT } from '../../shared/virus'
import { onJoseliceCleanse } from '../src/joselice'
import type { Server } from 'socket.io'
import type { Socket } from '../src/extends'

function fixture() {
  const roomId='jose-room'
  const events:{event:string;data:any}[]=[]
  const broadcasts:{event:string;data:any}[]=[]
  const socket={
    connected:true,rooms:new Set([roomId]),
    data:{roomId,index:1,spriteId:JOSELICE_SPRITE_ID,alive:true,
      backtrackRoundReady:true,stunnedUntil:Date.now()+1000,joseliceSkillReadyAt:0},
    emit:(event:string,data:any)=>events.push({event,data})
  } as unknown as Socket
  const io={
    to:()=>({emit:(event:string,data:any)=>broadcasts.push({event,data})})
  } as unknown as Server
  return {socket,io,events,broadcasts}
}

function status():CleansableStatus {
  return {
    stunnedUntil:50000,mamedesStunUntil:50000,kickStunUntil:49999,kickStunStartedAt:45000,
    linearVirusUntil:54000,linearNotice:'virus' as const,linearNoticeUntil:51000,
    invertedUntil:60000,invertedUntilDeath:true,boostedUntil:62000,
    graphNotice:'virus' as const,graphNoticeUntil:60000,
    holdMutation:'virus' as const,holdNotice:'virus' as const,holdNoticeUntil:51000,
    holdSpeedBuffSuppressed:true,
    kickMutation:'virus' as const,kickNotice:'virus' as const,kickNoticeUntil:51000,
    firewallMode:'virus' as const,firewallUntil:53000,collidable:true,
    signalMotion:initialSignalMotion('virus'),signalNotice:'virus' as const,signalNoticeUntil:51000,
    baseSpeed:1,speed:0.9,
    pingEffect:{pickups:3,storedPercent:-40,activePercent:-40,activeUntil:53000},
    pingNoticeMode:'virus' as const,pingNoticeUntil:51000,
    positivePingPickups:1,positivePingPercent:40,activePositivePingPercent:40
  }
}

test('sprite 6 e cooldown são exatamente 15s',()=>{
  assert.equal(JOSELICE_SPRITE_ID,6)
  assert.equal(JOSELICE_CLEANSE_COOLDOWN_MS,15000)
})

test('cura retira todas as penalidades simultâneas, inclusive stun e vírus permanente',()=>{
  const p=status()
  cleanseAllPenalties(p,50000)
  assert.equal(p.stunnedUntil,0)
  assert.equal(p.mamedesStunUntil,0)
  assert.equal(p.kickStunUntil,0)
  assert.equal(p.kickStunStartedAt,0)
  assert.equal(p.linearVirusUntil,0)
  assert.equal(p.invertedUntil,0)
  assert.equal(p.invertedUntilDeath,false)
  assert.equal(p.holdMutation,null)
  assert.equal(p.kickMutation,'normal')
  assert.equal(p.signalMotion.mode,'normal')
  assert.equal(p.speed,1)
  assert.equal(p.holdSpeedBuffSuppressed,false)
  assert.equal(p.graphNotice,null)
  assert.equal(p.kickNotice,null)
  assert.equal(p.linearNotice,null)
  assert.equal(p.signalNotice,null)
  assert.equal(p.holdNotice,null)
  assert.equal(p.pingNoticeMode,null)
})

test('Firewall ruim vira Firewall normal pelo tempo restante, sem estender duração',()=>{
  const p=status()
  cleanseAllPenalties(p,50000)
  assert.equal(p.firewallMode,'normal')
  assert.equal(p.firewallUntil,53000)
  assert.equal(p.collidable,false)
  const expired=status()
  cleanseAllPenalties(expired,54000)
  assert.equal(expired.firewallMode,null)
  assert.equal(expired.firewallUntil,0)
  assert.equal(expired.collidable,true)
})

test('não apaga velocidade de Grafo, Sinal Bom, Download Turbo ou melhorias permanentes',()=>{
  const p=status()
  p.speed=1.4
  p.signalMotion=initialSignalMotion('buff')
  p.graphNotice='buff'
  p.holdMutation='buff'
  p.kickMutation='buff'
  p.linearNotice='buff'
  p.firewallMode='buff'
  p.firewallUntil=58000
  p.collidable=false
  cleanseAllPenalties(p,50000)
  assert.equal(p.speed,1.4)
  assert.equal(p.boostedUntil,62000)
  assert.equal(p.signalMotion.mode,'buff')
  assert.equal(p.holdMutation,'buff')
  assert.equal(p.kickMutation,'buff')
  assert.equal(p.graphNotice,'buff')
  assert.equal(p.linearNotice,'buff')
  assert.equal(p.firewallMode,'buff')
  assert.equal(p.firewallUntil,58000)
  assert.equal(p.collidable,false)
})

test('Ping Alto perde todos os negativos e preserva o saldo positivo, inclusive ativo',()=>{
  const p=status()
  cleanseAllPenalties(p,50000)
  assert.deepEqual(p.pingEffect,{
    pickups:1,storedPercent:40,activePercent:40,activeUntil:53000
  })
  const onlyVirus=status()
  onlyVirus.positivePingPickups=0
  onlyVirus.positivePingPercent=0
  onlyVirus.activePositivePingPercent=0
  cleanseAllPenalties(onlyVirus,50000)
  assert.deepEqual(onlyVirus.pingEffect,{
    pickups:0,storedPercent:0,activePercent:0,activeUntil:53000
  })
  const noActive=status()
  cleanseAllPenalties(noActive,54000)
  assert.equal(noActive.pingEffect.activePercent,0)
  assert.equal(noActive.pingEffect.storedPercent,PING_FIRST_PICKUP_PERCENT)
})

test('sem penalidades ativas, reativação é idempotente',()=>{
  const p=status()
  cleanseAllPenalties(p,50000)
  const old=JSON.stringify(p)
  cleanseAllPenalties(p,50000)
  assert.equal(JSON.stringify(p),old)
})

test('servidor permite curar mesmo atordoada e inicia 15s apenas quando confirma',()=>{
  const f=fixture()
  const before=Date.now()
  onJoseliceCleanse(f.io,f.socket)
  assert.equal(f.socket.data.stunnedUntil,0)
  assert.ok(f.socket.data.joseliceSkillReadyAt>=before+15000)
  assert.equal(f.broadcasts.length,1)
  assert.equal(f.broadcasts[0].event,'joselice_cleanse_apply')
  assert.deepEqual(f.broadcasts[0].data,{roomId:'jose-room',p:1,cooldownMs:15000})
  assert.equal(f.events.length,0)
})

test('repetir pedido no cooldown não libera a cura novamente',()=>{
  const f=fixture()
  onJoseliceCleanse(f.io,f.socket)
  f.socket.data.stunnedUntil=Date.now()+1000
  onJoseliceCleanse(f.io,f.socket)
  assert.equal(f.broadcasts.length,1)
  assert.equal(f.events[0].event,'joselice_cleanse_reject')
  assert.equal(f.events[0].data.reason,'cooldown')
  assert.ok(f.events[0].data.remainingMs>0)
  assert.ok(f.socket.data.stunnedUntil>0)
})

test('somente Joselice viva, na sala e pronta pode ativar a habilidade',()=>{
  const f=fixture()
  const disallowed=[
    ()=>{f.socket.data.spriteId=2},
    ()=>{f.socket.data.spriteId=6;f.socket.data.alive=false},
    ()=>{f.socket.data.alive=true;f.socket.data.backtrackRoundReady=false},
    ()=>{f.socket.data.backtrackRoundReady=true;f.socket.connected=false},
    ()=>{f.socket.connected=true;f.socket.rooms.delete('jose-room')}
  ]
  for(const change of disallowed) {
    change()
    onJoseliceCleanse(f.io,f.socket)
    assert.equal(f.events[f.events.length-1].data.reason,'unavailable')
  }
  assert.equal(f.broadcasts.length,0)
})

test('ciclo de rodada: recarga pode ser zerada no factory sem alterar outras habilidades',()=>{
  const f=fixture()
  onJoseliceCleanse(f.io,f.socket)
  f.socket.data.joseliceSkillReadyAt=0
  f.socket.data.stunnedUntil=Date.now()+1000
  onJoseliceCleanse(f.io,f.socket)
  assert.equal(f.broadcasts.length,2)
  assert.equal(f.socket.data.stunnedUntil,0)
})
