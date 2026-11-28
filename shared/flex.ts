import { SIDES } from './dto'
import { TILE_SIZE } from './constants'

// Flex (aluno de BSI, sprite 3): transforma apenas a casa imediatamente
// à sua frente. 15s entre edições confirmadas pelo servidor.
export const FLEX_SPRITE_ID=3
export const FLEX_EDIT_COOLDOWN_MS=15000
export type FlexEditMode='place'|'remove'
export type FlexCell='D'|'I'|'B'|null
export interface FlexAxes { row:number; column:number }

export function flexFrontCell(x:number,y:number,side:SIDES):FlexAxes|null {
  if (!Number.isFinite(x)||!Number.isFinite(y)||
      !['U','D','L','R'].includes(side)) return null
  // Reproduz a grade usada por Player.getAxes() no BomberIF.
  const row=Math.floor(y/TILE_SIZE)
  const column=Math.floor(((x-1)/TILE_SIZE)-0.5)
  const nextRow=row+(side==='U'?-1:side==='D'?1:0)
  const nextColumn=column+(side==='L'?-1:side==='R'?1:0)
  if (nextRow<0||nextRow>10||nextColumn<0||nextColumn>12) return null
  return {row:nextRow,column:nextColumn}
}

export function flexEditForCell(cell:FlexCell):FlexEditMode|null {
  if (cell==='D') return 'remove'
  if (cell===null) return 'place'
  return null // indestrutível, power-up ou bomba
}

export function flexTargetOverlapsPlayer(
  row:number,column:number,x:number,y:number
):boolean {
  const blockX=(column+1)*TILE_SIZE,blockY=(row+1)*TILE_SIZE
  return x+15>blockX && x<blockX+TILE_SIZE &&
         y+23>blockY && y+7<blockY+TILE_SIZE
}

export function flexBlockDTO(row:number,column:number,revision:number) {
  return {
    t:'D' as const,
    x:(column+1)*TILE_SIZE,
    y:(row+1)*TILE_SIZE,
    flexVersion:revision
  }
}
