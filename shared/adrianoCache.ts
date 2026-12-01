import type { BlockDTO } from './dto'
import { LABORATORY_STAGE, LinearMutation } from './virus'

/**
 * Adriano — Cache Compartilhado, habilidade PASSIVA.
 * O bônus positivo de QUALQUER jogador da sala também é entregue a
 * todos os Adrianos vivos, sem precisar estar perto do item.
 */
export const ADRIANO_SPRITE_ID=9

export type CacheBonusId = 1|2|3|4|5|6|7|8
export interface CacheBonus {
  b:CacheBonusId
  mutation:'normal'|'buff'
}

export function cachePositivePickup(
  bonus:BlockDTO['b'],
  stage:number,
  mutation:LinearMutation|undefined
):CacheBonus|null {
  if(!Number.isInteger(bonus)||bonus===undefined||bonus<1||bonus>8) return null
  const mode=stage===LABORATORY_STAGE ? (mutation??'normal') : 'normal'
  if(mode==='virus')return null
  // Sinal Ruim normal diminui a velocidade; Grafo normal inverte os
  // controles. IHM é ataque instantâneo, não um upgrade positivo.
  // Copiar o buff de Grafo aplica APENAS +50% velocidade, sem inversão.
  if(bonus===6 && mode!=='buff')return null
  if(bonus===8 && mode!=='buff')return null
  return {b:bonus as CacheBonusId,mutation:mode}
}
