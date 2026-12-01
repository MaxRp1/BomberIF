import type { AdrianoCacheShareDTO } from '#/dto'
import { ADRIANO_SPRITE_ID, cachePositivePickup } from '#/adrianoCache'
import { LABORATORY_STAGE, GRAPH_EFFECT_DURATION_MS, LINEAR_NOTICE_DURATION_MS, applyLinearPickup } from '#/virus'
import { PassFactory } from '~/game/entities/pass'
import type { GameState } from '~/game/entities/state'

export const CACHE_FLASH_DURATION_MS=1100

// Copia somente a melhoria de um item, não o evento de coleta.
// Não emite 'nb', não remove outro item da grade e não duplica o
// efeito de um item apanhado pelo próprio Adriano.
export function applyAdrianoCache(state:GameState,dto:AdrianoCacheShareDTO):boolean {
  const player=state.players.myself
  if(!player?.active || player.spriteId!==ADRIANO_SPRITE_ID ||
     player.index===dto.collector)return false
  const positive=cachePositivePickup(dto.b,state.stage.name,dto.mutation)
  if(!positive || dto.b!==positive.b || dto.mutation!==positive.mutation)return false
  const now=Date.now(), lab=state.stage.name===LABORATORY_STAGE
  switch(positive.b) {
    case 1: // Bomba Extra
      player.bombs++
      break
    case 2: { // Função Linear, +1 ou +3
      const next=applyLinearPickup(
        {baseReach:player.bombReach,virusUntil:player.linearVirusUntil},
        state.stage.name,positive.mutation,now
      )
      player.bombReach=next.baseReach
      player.linearVirusUntil=next.virusUntil
      break
    }
    case 3: // Troca de Dados, não reduzir um buff já em andamento
      player.hold=true
      if(lab&&positive.mutation==='buff'){
        player.holdMutation='buff'
        player.holdSpeedBuffSuppressed=false
      } else if(player.holdMutation==='virus') {
        player.holdMutation=null
      }
      break
    case 4: // Chute, preservar a variante mais forte existente
      player.kick=true
      if(lab&&positive.mutation==='buff')player.kickMutation='buff'
      else if(player.kickMutation==='virus')player.kickMutation='normal'
      break
    case 5: // Sinal Bom: +0,1 normal ou percentual positivo do Lab
      player.applyPingBonus(state.stage.name,positive.mutation)
      break
    case 6: // Sinal Ruim — só Download Turbo (+70%) é positivo
      player.applySignalBonus(state.stage.name,'buff')
      break
    case 7: { // Firewall: atravessa obstáculos; buff inclui imunidade
      const mode=lab&&positive.mutation==='buff'?'buff':'normal'
      if(mode==='normal'&&player.firewallMode==='buff'&&now<player.firewallUntil)break
      state.entities.add(PassFactory({state,mode}))
      break
    }
    case 8: // Grafo buff: só +50% de velocidade, SEM inversão
      player.boostedUntil=Math.max(player.boostedUntil,now+GRAPH_EFFECT_DURATION_MS)
      player.graphNotice='buff'
      player.graphNoticeUntil=now+LINEAR_NOTICE_DURATION_MS
      break
  }
  player.cacheFlashUntil=now+CACHE_FLASH_DURATION_MS
  player.cacheBonusCount++
  return true
}

export function drawAdrianoCache(context:CanvasRenderingContext2D,state:GameState,now:number):void {
  for(const p of state.players.players){
    if(p.spriteId!==ADRIANO_SPRITE_ID||!p.active||now>=p.cacheFlashUntil)continue
    const t=Math.max(0,(p.cacheFlashUntil-now)/CACHE_FLASH_DURATION_MS)
    context.save()
    context.globalAlpha=t
    context.strokeStyle='#a8f7ff'
    context.lineWidth=2
    context.strokeRect(Math.floor(p.x)-3,Math.floor(p.y)-3,23,33)
    context.fillStyle='#f4d98f'
    context.font='bold 8px monospace'
    context.textAlign='center'
    context.fillText('CACHE +',Math.floor(p.x)+8,Math.floor(p.y)-6)
    context.restore()
  }
}
