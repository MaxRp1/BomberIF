import { FLEX_EDIT_COOLDOWN_MS, FlexEditMode, flexEditForCell, flexFrontCell, flexTargetOverlapsPlayer } from '#/flex'
import type { Player } from '~/game/entities/player'
import type { GameState } from '~/game/entities/state'

// O cliente faz a checagem fina de todas as entidades antes de
// solicitar uma mudança; o servidor decide a execução definitiva.
export function flexLocalTarget(state:GameState,player:Player):
  {axes:[number,number];mode:FlexEditMode}|null {
  const target=flexFrontCell(player.x,player.y,player.side)
  if(!target)return null
  const {row,column}=target
  const cell=state.blocks.blocks[row]?.[column]
  const mode=flexEditForCell(cell?.t==='D'||cell?.t==='I'||cell?.t==='B'?' '+cell.t as any:null)
  // O tipo O (bomba) também é sempre bloqueado. A checagem explícita
  // mantém a regra clara mesmo com bombas remotas fora da grade local.
  const action=cell===null?'place':cell?.t==='D'&&!cell.destroying?'remove':null
  if(!action)return null
  if(action==='place'){
    for(const other of state.players.players){
      if(other.active&&flexTargetOverlapsPlayer(row,column,other.x,other.y))return null
    }
    for(const entity of state.entities.entities.values()){
      const bomb=entity as any
      if(bomb.armed===true&&typeof bomb.getAxes==='function'){
        const [br,bc]=bomb.getAxes() as [number,number]
        if(br===row&&bc===column)return null
      }
    }
  }
  return {axes:[row,column],mode:action}
}

export function drawFlexEdits(context:CanvasRenderingContext2D,state:GameState,now:number):void{
  for(const player of state.players.players){
    if(!player.isFlex||!player.active||now>=player.flexFlashUntil)continue
    const [row,column]=player.flexFlashAxes
    if(row<0||column<0)continue
    const t=Math.max(0,Math.min(1,(player.flexFlashUntil-now)/650))
    const x=(column+1)*16,y=(row+1)*16
    context.save()
    context.globalAlpha=t
    context.strokeStyle=player.flexFlashMode==='remove'?'#ffcd79':'#69ffcc'
    context.lineWidth=2
    context.strokeRect(x-2,y-2,20,20)
    context.fillStyle=player.flexFlashMode==='remove'?'#ffcd79':'#69ffcc'
    context.fillRect(x+7,y-4,3,3)
    context.fillRect(x+7,y+17,3,3)
    context.restore()
  }
}
