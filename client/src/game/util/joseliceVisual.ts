import { JOSELICE_CLEANSE_FLASH_MS } from '#/joselice'
import { GameState } from '~/game/entities/state'

// Pequena animação retro de confirmação, vista por todos na sala.
export function drawJoseliceCleanse(
  context:CanvasRenderingContext2D,
  state:GameState,
  now:number
):void {
  for (const player of state.players.players) {
    if (!player.isJoselice || !player.active || now>=player.cleanseFlashUntil) continue
    const remaining=player.cleanseFlashUntil-now
    const progress=Math.max(0,Math.min(1,1-remaining/JOSELICE_CLEANSE_FLASH_MS))
    const centerX=player.x+8, centerY=player.y+13
    const radius=7+progress*15
    context.save()
    context.globalAlpha=Math.max(0,0.9*(1-progress))
    context.lineWidth=2
    context.strokeStyle='#8dfce0'
    context.strokeRect(Math.floor(centerX-radius),Math.floor(centerY-radius),
      Math.floor(radius*2),Math.floor(radius*2))
    context.strokeStyle='#fce3a0'
    context.strokeRect(Math.floor(centerX-radius+4),Math.floor(centerY-radius+4),
      Math.floor((radius-4)*2),Math.floor((radius-4)*2))
    context.fillStyle='#fff7c8'
    context.fillRect(Math.floor(centerX)-1,Math.floor(centerY-radius)-3,3,3)
    context.fillRect(Math.floor(centerX-radius)-3,Math.floor(centerY)-1,3,3)
    context.fillRect(Math.floor(centerX+radius),Math.floor(centerY)-1,3,3)
    context.restore()
  }
}
