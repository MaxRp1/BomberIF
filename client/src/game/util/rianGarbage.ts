import { RIAN_GC_FLASH_MS, RIAN_SPRITE_ID } from '#/rian'
import type { Bomb } from '~/game/entities/bomb'
import type { GameState } from '~/game/entities/state'

// Descarte sem detonar: não chama Bomb.detonate, não cria blast,
// não dispara cascata, nem aplica dano aos jogadores.
export function discardArmedBombs(state:GameState,onlyId?:string):number {
  let removed=0
  // Snapshot: remover de Map enquanto percorre a lista original é seguro.
  const bombs=[...state.entities.entities.values()].filter((entity):entity is Bomb=>{
    const bomb=entity as Partial<Bomb>
    return bomb.armed===true && typeof bomb.detonate==='function' &&
      typeof bomb.getAxes==='function' &&
      (onlyId===undefined||bomb.id===onlyId)
  })

  for(const bomb of bombs) {
    // Do lado do proprietário Bomb.player referencia o Player real.
    // Réplicas remotas não têm Bomb.player: nunca creditam em dobro.
    if(bomb.player?.myself)bomb.player.bombs++
    bomb.armed=false
    bomb.detonated=false
    bomb.moving=false
    bomb.flinging=false
    bomb.holding=false

    for(const holder of state.players.players){
      if(holder.bombId===bomb.id){
        holder.bombId=''
        holder.holding=0
      }
    }

    // Algumas bombas locais ficam na grade como 'O'; bombas
    // arremessadas/chutadas podem estar só no mapa de entidades.
    for(const row of state.blocks.blocks){
      for(let col=0;col<row.length;col++){
        const block=row[col]
        if(block?.t==='O' && block.id===bomb.id)row[col]=null
      }
    }

    state.entities.remove(bomb)
    removed++
  }
  return removed
}

// A limpeza é global, visível para todos; o Rian responsável recebe
// um breve efeito de varredura, sem cobrir as informações da arena.
export function drawRianGarbage(context:CanvasRenderingContext2D,state:GameState,now:number):void {
  const caster=state.players.players.find(p=>
    p.spriteId===RIAN_SPRITE_ID&&now<p.rianFlashUntil
  )
  if(!caster)return
  const remaining=Math.max(0,(caster.rianFlashUntil-now)/RIAN_GC_FLASH_MS)
  context.save()
  context.globalAlpha=remaining*0.48
  context.fillStyle='#5bffce'
  const scanY=Math.floor((1-remaining)*208)
  context.fillRect(16,scanY,208,3)
  context.fillRect(16,scanY+5,208,1)
  context.globalAlpha=remaining
  context.font='bold 9px monospace'
  context.textAlign='center'
  context.fillStyle='#ceffee'
  context.fillText('GC // MEMORIA LIMPA',120,15)
  context.restore()
}
