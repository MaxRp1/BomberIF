// Fase 2: estado de combate derivado de coletas confirmadas pelo servidor.
// Nenhum dado de alcance, capacidade ou imunidade vem do DTO do jogador.
import type { BlockDTO } from '../../shared/dto'
import { FRANK_PROTECTION_MS, FRANK_SPRITE_ID, OVERCLOCK_DETONATION_MULTIPLIER } from '../../shared/constants'
import { ADRIANO_SPRITE_ID, cachePositivePickup } from '../../shared/adrianoCache'
import { JOSELICE_SPRITE_ID } from '../../shared/joselice'
import { INITIAL_BOMB_REACH, FIREWALL_EFFECT_DURATION_MS, applyLinearPickup,
  effectiveBombReach, firewallPickupMode, firewallExplosionImmune,
  holdPickupMutation, kickPickupMutation, canPickUpBomb, reachAfterFling } from '../../shared/virus'
import type { LinearMutation, LinearVirusState } from '../../shared/virus'
import { bombFuseDuration, rollVictorFuse, VICTOR_SPRITE_ID } from '../../shared/victor'
import { PIBUWR_SPRITE_ID } from '../../shared/pibuwr'
import type { VictorFuseMs } from '../../shared/victor'

export type CombatBonus = { b: NonNullable<BlockDTO['b']>; mutation?: BlockDTO['mutation'] }
export interface CombatPlayer {
  index: number
  sprite: number
  alive: boolean
  capacity: number
  armed: Set<string>
  linear: LinearVirusState
  hold: boolean
  holdMode: Exclude<LinearMutation,'normal'>|null
  kick: boolean
  kickMode: LinearMutation
  firewallMode: LinearMutation|null
  firewallUntil: number
  frankUsed: boolean
  protectedUntil: number
}
export type BombDamageResult = 'immune'|'extra-life'|'defeat'|'inactive'
export function createCombatPlayer(index:number,sprite:number):CombatPlayer {
  return {index,sprite,alive:true,capacity:1,armed:new Set(),linear:{baseReach:INITIAL_BOMB_REACH,virusUntil:0},
    hold:false,holdMode:null,kick:false,kickMode:'normal',firewallMode:null,firewallUntil:0,
    frankUsed:false,protectedUntil:0}
}
export function availableBombs(p:CombatPlayer):number {
  return Math.max(0,p.capacity-p.armed.size)
}
export function reserveBomb(p:CombatPlayer,id:string,now:number,random:()=>number=Math.random):
  {reach:number;fuseMs:number;victorFuseMs?:VictorFuseMs}|null {
  if(!p.alive||p.sprite===PIBUWR_SPRITE_ID||!id||p.armed.has(id)||availableBombs(p)<1)return null
  const victorFuseMs=p.sprite===VICTOR_SPRITE_ID?rollVictorFuse(random):undefined
  const fuseMs=bombFuseDuration(p.sprite===2?OVERCLOCK_DETONATION_MULTIPLIER:1,1,victorFuseMs)
  p.armed.add(id)
  return {reach:effectiveBombReach(p.linear,now),fuseMs,victorFuseMs}
}
export function releaseBomb(p:CombatPlayer,id:string):boolean {
  return p.armed.delete(id)
}
export function canHoldCombatBomb(p:CombatPlayer,owner:number):boolean {
  return p.alive&&p.hold&&canPickUpBomb(p.holdMode,p.index,owner)
}
export function combatFlingReach(p:CombatPlayer,reach:number):number {
  return reachAfterFling(p.holdMode,reach)
}

function applyBonus(p:CombatPlayer,stage:number,item:CombatBonus,now:number,cache:boolean):void {
  if(!p.alive)return
  switch(item.b){
    case 1: if(p.sprite!==PIBUWR_SPRITE_ID)p.capacity++;break
    case 2: p.linear=applyLinearPickup(p.linear,stage,item.mutation,now);break
    case 3: {
      if(p.sprite===PIBUWR_SPRITE_ID)break
      p.hold=true
      const mode=holdPickupMutation(stage,item.mutation)
      if(!cache||mode==='buff'||p.holdMode==='virus')p.holdMode=mode
      break
    }
    case 4: {
      p.kick=true
      const mode=kickPickupMutation(stage,item.mutation)
      if(!cache||mode==='buff'||p.kickMode==='virus')p.kickMode=mode
      break
    }
    case 7: {
      const mode=firewallPickupMode(stage,item.mutation)
      if(cache&&mode==='normal'&&p.firewallMode==='buff'&&now<p.firewallUntil)break
      p.firewallMode=mode
      p.firewallUntil=now+FIREWALL_EFFECT_DURATION_MS
      break
    }
    // Velocidade, inversão e IHM são tratados por outros módulos.
  }
}
// Chamar exclusivamente depois de consumir o item no tabuleiro, uma vez.
// Replicação passiva de Adriano mantém a regra de não reduzir buffs ativos.
export function applyCombatPickup(players:readonly CombatPlayer[],collector:number,stage:number,item:CombatBonus,now:number):void {
  const p=players.find(x=>x.index===collector&&x.alive)
  if(!p)return
  applyBonus(p,stage,item,now,false)
  const positive=cachePositivePickup(item.b,stage,item.mutation)
  if(!positive)return
  for(const peer of players)if(peer.index!==collector&&peer.sprite===ADRIANO_SPRITE_ID)
    applyBonus(peer,stage,positive,now,true)
}
export function cleanseCombatPenalties(p:CombatPlayer,now:number):boolean {
  if(!p.alive||p.sprite!==JOSELICE_SPRITE_ID)return false
  p.linear.virusUntil=0
  if(p.holdMode==='virus')p.holdMode=null
  if(p.kickMode==='virus')p.kickMode='normal'
  if(p.firewallMode==='virus'){
    if(now<p.firewallUntil)p.firewallMode='normal'
    else {p.firewallMode=null;p.firewallUntil=0}
  }
  return true
}
// Decisão somente para explosões. Mortes ambientais/IHM ignoram esta função.
// A mesma janela de explosão não gasta a vida extra e mata Frank em seguida.
export function applyBombDamage(p:CombatPlayer,now:number):BombDamageResult {
  if(!p.alive)return 'inactive'
  if(firewallExplosionImmune(p.firewallMode,p.firewallUntil,now)||now<p.protectedUntil)return 'immune'
  if(p.sprite===FRANK_SPRITE_ID&&!p.frankUsed){
    p.frankUsed=true;p.protectedUntil=now+FRANK_PROTECTION_MS;return 'extra-life'
  }
  p.alive=false
  return 'defeat'
}
