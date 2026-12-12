import type { TileAxes } from './chainReaction'
// MP3 original: aproximadamente 1881ms (72 frames MPEG).
export const SUDDEN_DEATH_START_MS=119200+1881
export function suddenDeathCells():TileAxes[]{
  const cells:TileAxes[]=[]
  for(let ring=0;ring<2;ring++){
    const top=ring,bottom=10-ring,left=ring,right=12-ring
    for(let c=left;c<=right;c++)cells.push([top,c])
    for(let r=top+1;r<=bottom;r++)cells.push([r,right])
    for(let c=right-1;c>=left;c--)cells.push([bottom,c])
    for(let r=bottom-1;r>top;r--)cells.push([r,left])
  }
  return cells
}
export function wallFallMs(a:TileAxes):number{
  return Math.ceil((16+(a[0]+1)*16+1)/4)*1000/60
}
