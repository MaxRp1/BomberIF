import { ADRIANO_SPRITE_ID } from '#/adrianoCache'
import type { AdrianoCacheShareDTO } from '#/dto'
import type { GameState } from '~/game/entities/state'
import { applyAdrianoCache } from './adrianoCache'

function fixture(id:number=ADRIANO_SPRITE_ID,stage=1) {
  const player={
    active:true,spriteId:id,index:0,bombs:1,bombReach:2,
    linearVirusUntil:0,hold:false,holdMutation:null,
    holdSpeedBuffSuppressed:false,kick:false,kickMutation:'normal',
    speed:1,baseSpeed:1,boostedUntil:0,
    firewallMode:null,firewallUntil:0,collidable:true,
    graphNotice:null,graphNoticeUntil:0,cacheFlashUntil:0,cacheBonusCount:0,
    pingEffect:{pickups:0,storedPercent:0,activePercent:0,activeUntil:0},
    applyPingBonus:jest.fn(),applySignalBonus:jest.fn()
  }
  const entities:{id:string}[]=[]
  const state={
    stage:{name:stage},
    players:{myself:player},
    entities:{add:(e:{id:string})=>entities.push(e)}
  } as unknown as GameState
  const dto=(b:AdrianoCacheShareDTO['b'],mutation:AdrianoCacheShareDTO['mutation']='normal'):AdrianoCacheShareDTO=>({
    roomId:'test',collector:1,sequence:1,b,mutation
  })
  return {state,player,entities,dto}
}

describe('Adriano — Cache Compartilhado',()=>{
  test('recebe bombas extras e alcance de vários adversários, sem penalidade',()=>{
    const {state,player,dto}=fixture()
    expect(applyAdrianoCache(state,dto(1))).toBe(true)
    expect(applyAdrianoCache(state,dto(2,'buff'))).toBe(true)
    expect(player.bombs).toBe(2)
    expect(player.bombReach).toBe(5)
    expect(player.cacheBonusCount).toBe(2)
  })
  test('não duplica a coleta própria nem benefícios de outro sprite',()=>{
    const {state,player,dto}=fixture()
    expect(applyAdrianoCache(state,{...dto(1),collector:0})).toBe(false)
    expect(player.bombs).toBe(1)
    player.spriteId=1 // Rian não recebe Cache Compartilhado
    expect(applyAdrianoCache(state,dto(1))).toBe(false)
  })
  test('rejeita vírus e itens negativos normais',()=>{
    const {state,player,dto}=fixture()
    expect(applyAdrianoCache(state,{...dto(2),mutation:'virus' as any})).toBe(false)
    expect(applyAdrianoCache(state,dto(6))).toBe(false)
    expect(applyAdrianoCache(state,dto(8))).toBe(false)
    expect(player.cacheBonusCount).toBe(0)
  })
  test('copia Sinal Bom, Download Turbo e Grafo buff sem inversão',()=>{
    const {state,player,dto}=fixture()
    expect(applyAdrianoCache(state,dto(5,'buff'))).toBe(true)
    expect(applyAdrianoCache(state,dto(6,'buff'))).toBe(true)
    expect(applyAdrianoCache(state,dto(8,'buff'))).toBe(true)
    expect(player.applyPingBonus).toHaveBeenCalledWith(1,'buff')
    expect(player.applySignalBonus).toHaveBeenCalledWith(1,'buff')
    expect(player.boostedUntil).toBeGreaterThan(Date.now())
    expect((player as any).invertedUntil).toBeUndefined()
  })
  test('Firewall mantém buff se chegar uma variante normal depois',()=>{
    const {state,player,dto,entities}=fixture()
    expect(applyAdrianoCache(state,dto(7,'buff'))).toBe(true)
    expect(player.firewallMode).toBe('buff')
    expect(player.collidable).toBe(false)
    expect(applyAdrianoCache(state,dto(7,'normal'))).toBe(true)
    expect(player.firewallMode).toBe('buff')
    expect(entities.length).toBe(1)
  })
  test('habilidades de segurar e chutar são compartilhadas sem downgrade',()=>{
    const {state,player,dto}=fixture()
    expect(applyAdrianoCache(state,dto(3,'buff'))).toBe(true)
    expect(applyAdrianoCache(state,dto(4,'buff'))).toBe(true)
    expect(applyAdrianoCache(state,dto(3,'normal'))).toBe(true)
    expect(applyAdrianoCache(state,dto(4,'normal'))).toBe(true)
    expect(player.hold).toBe(true)
    expect(player.holdMutation).toBe('buff')
    expect(player.kick).toBe(true)
    expect(player.kickMutation).toBe('buff')
  })
})
