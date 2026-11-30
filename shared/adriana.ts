// 8 segundos ativos, depois 15 segundos de recarga.
export const ADRIANA_SPRITE_ID = 3
export const ADRIANA_ROTATION_MS = 8000
export const ADRIANA_COOLDOWN_MS = 15000
export type RotationTile = [number, number]
export interface RotationBlast {
  damage: RotationTile[]
  destructible: RotationTile[]
}
export function rotationActive(sprite:number, activeUntil:number|undefined, now:number):boolean {
  return sprite === ADRIANA_SPRITE_ID && now < (activeUntil ?? 0)
}
export function rotationWindow(now:number) {
  const activeUntil = now + ADRIANA_ROTATION_MS
  return {activeUntil, readyAt:activeUntil + ADRIANA_COOLDOWN_MS}
}
// O alcance original inclui o centro (2 = centro + 1 casa por raio).
// Destrutível encerra o raio; indestrutível e limites não são atingidos.
export function traceDiagonalBlast(
  grid:ReadonlyArray<ReadonlyArray<{t:string}|null>>,
  center:RotationTile,
  reach:number
):RotationBlast {
  const damage:RotationTile[]=[]
  const destructible:RotationTile[]=[]
  const [row,col]=center
  if(!Number.isFinite(reach)||reach<=0||grid[row]?.[col]===undefined)
    return {damage,destructible}
  damage.push([row,col])
  for(const [dr,dc] of [[-1,-1],[-1,1],[1,-1],[1,1]]){
    for(let step=1;step<reach;step++){
      const r=row+dr*step,c=col+dc*step
      const block=grid[r]?.[c]
      if(block===undefined||block?.t==='I')break
      if(block?.t==='D'){destructible.push([r,c]);break}
      damage.push([r,c])
    }
  }
  return {damage,destructible}
}
export function diagonalHitsTile(cells:ReadonlyArray<RotationTile>, target:RotationTile):boolean {
  return cells.some(([r,c])=>r===target[0]&&c===target[1])
}
