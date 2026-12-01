import {
  LinearMutation, PingEffectState, SignalMotion,
  initialSignalMotion
} from './virus'

// Joselice (coordenadora, sprite 6): remove TODOS os efeitos negativos
// ativos, sem reiniciar a rodada e sem apagar power-ups positivos.
export const JOSELICE_SPRITE_ID = 6
export const JOSELICE_CLEANSE_COOLDOWN_MS = 15000
export const JOSELICE_CLEANSE_FLASH_MS = 750

// Espelha apenas os campos necessários do Player; permite regressões puras
// sem instanciar canvas, imagens ou listeners do navegador.
export interface CleansableStatus {
  stunnedUntil: number
  mamedesStunUntil: number
  kickStunUntil: number
  kickStunStartedAt: number
  linearVirusUntil: number
  linearNotice: LinearMutation|null
  linearNoticeUntil: number
  invertedUntil: number
  invertedUntilDeath: boolean
  boostedUntil: number
  graphNotice: 'buff'|'virus'|null
  graphNoticeUntil: number
  holdMutation: Exclude<LinearMutation,'normal'>|null
  holdNotice: LinearMutation|null
  holdNoticeUntil: number
  holdSpeedBuffSuppressed: boolean
  kickMutation: LinearMutation
  kickNotice: 'buff'|'virus'|null
  kickNoticeUntil: number
  firewallMode: LinearMutation|null
  firewallUntil: number
  collidable: boolean
  signalMotion: SignalMotion
  signalNotice: 'buff'|'virus'|null
  signalNoticeUntil: number
  baseSpeed: number
  speed: number
  pingEffect: PingEffectState
  pingNoticeMode: 'buff'|'virus'|null
  pingNoticeUntil: number
  positivePingPickups: number
  positivePingPercent: number
  activePositivePingPercent: number
}

/**
 * Não desfaz coleta, morte, explosão, alterações anteriores do mapa nem
 * power-ups positivos já consumidos pelo vírus Download Limitado.
 * O efeito normal do Sinal Ruim é uma penalidade permanente de velocidade:
 * restaura-se no mínimo a velocidade inata, preservando melhorias atuais.
 */
export function cleanseAllPenalties(state:CleansableStatus, now:number):void {
  state.stunnedUntil=0
  state.mamedesStunUntil=0
  state.kickStunUntil=0
  state.kickStunStartedAt=0

  // Função Linear: remove apenas a supressão de alcance, mantém o raio
  // adquirido (inclusive o buff cumulativo +3).
  state.linearVirusUntil=0
  if (state.linearNotice==='virus') {
    state.linearNotice=null
    state.linearNoticeUntil=0
  }

  // Grafo: tanto a inversão normal quanto a permanente são penalidades.
  // Preserva boostedUntil (+50% de velocidade do buff).
  state.invertedUntil=0
  state.invertedUntilDeath=false
  if (state.graphNotice==='virus') {
    state.graphNotice=null
    state.graphNoticeUntil=0
  }

  // Troca de Dados: substitui o debuff de carregar/arremessar pelo modo
  // original. Se um buff foi suprimido pelo Download Limitado, restaura-o.
  if (state.holdMutation==='virus') state.holdMutation=null
  state.holdSpeedBuffSuppressed=false
  if (state.holdNotice==='virus') {
    state.holdNotice=null
    state.holdNoticeUntil=0
  }

  // Chute: remove o vírus persistente que atordoa e altera o temporizador.
  if (state.kickMutation==='virus') state.kickMutation='normal'
  if (state.kickNotice==='virus') {
    state.kickNotice=null
    state.kickNoticeUntil=0
  }

  // Firewall: a mutação ruim restringe o atravessamento; ao deferir,
  // ela se torna o Firewall normal pelo TEMPO RESTANTE, sem ampliar a duração.
  if (state.firewallMode==='virus' && now < state.firewallUntil) {
    state.firewallMode='normal'
    state.collidable=false
  } else if (state.firewallMode==='virus') {
    state.firewallMode=null
    state.firewallUntil=0
    state.collidable=true
  }

  // Download Limitado: encerra rampa de lentidão, não apaga Download Turbo.
  if (state.signalMotion.mode==='virus') {
    state.signalMotion=initialSignalMotion('normal')
  }
  if (state.signalNotice==='virus') {
    state.signalNotice=null
    state.signalNoticeUntil=0
  }
  state.speed=Math.max(state.baseSpeed,state.speed)

  // Ping Alto: remove TODO percentual negativo acumulado, inclusive
  // os efeitos ativados por uma bomba. As melhorias positivas anteriores
  // são preservadas por contadores próprios, sem criar buffs novos.
  const ping=state.pingEffect
  const positives=Math.max(0,state.positivePingPercent)
  state.pingEffect={
    ...ping,
    pickups:state.positivePingPickups,
    storedPercent:positives,
    activePercent:now < ping.activeUntil ? Math.max(0,state.activePositivePingPercent) : 0
  }
  if (state.pingNoticeMode==='virus') {
    state.pingNoticeMode=null
    state.pingNoticeUntil=0
  }
}
