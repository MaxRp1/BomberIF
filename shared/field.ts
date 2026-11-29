import { TILE_SIZE } from './constants'
import type { SIDES } from './dto'

export const FIELD_STAGE=0
export const FIELD_FIRST_WARNING_MS=10000
export const FIELD_WARNING_MS=1500
export const FIELD_STEP_MS=100
export const FIELD_STUN_MS=2000
export const FIELD_OVERTIME_MS=60000
export type FieldAxes=[number,number]
export type FieldKind='rain'|'roll'
export type FieldGrid=ReadonlyArray<ReadonlyArray<{t:string}|null>>
export interface FieldPlan {
  kind:FieldKind
  cells:FieldAxes[]
  side?:SIDES
}
export interface FieldWarningDTO extends FieldPlan {
  roomId:string
  id:number
  warningMs:number
}
export interface FieldImpactDTO {
  roomId:string
  id:number
  step:number
  kind:FieldKind
  cells:FieldAxes[]
  side?:SIDES
  destroyed:{a:FieldAxes;revision:number}[]
  killed:number[]
  stunned:number[]
  done:boolean
}
export interface FieldOvertimeDTO {roomId:string;level:number}
export function fieldPhase(elapsed:number):number {
  return elapsed>=120000?3:elapsed>=90000?2:elapsed>=60000?1:0
}
export function fieldInterval(elapsed:number,random:()=>number=Math.random):number {
  const phase=fieldPhase(elapsed)
  return phase===3?3000:phase===2?5000:phase===1?7000:7000+Math.floor(random()*5001)
}
export function fieldDelta(side:SIDES):FieldAxes {
  return side==='R'?[0,1]:side==='L'?[0,-1]:side==='D'?[1,0]:[-1,0]
}
export function sameFieldCell(a:FieldAxes,b:FieldAxes):boolean {
  return a[0]===b[0]&&a[1]===b[1]
}
// Mesma convenção de Player.getAxes(), não a origem do sprite.
export function fieldPlayerCell(x:number,y:number):FieldAxes {
  return [Math.floor(y/TILE_SIZE),Math.floor((x-1)/TILE_SIZE-0.5)]
}
export function fieldCell(grid:FieldGrid,a:FieldAxes) {
  return grid[a[0]]?.[a[1]]
}
const protectedSpawn=new Set(['0,0','0,1','1,0','0,11','0,12','1,12','9,0','10,0','10,1','9,12','10,11','10,12'])
function pick<T>(items:T[],random:()=>number):T|undefined {
  return items[Math.floor(random()*items.length)]
}
// Até três casas distintas, não direcionadas a jogadores; sem paredes fixas.
export function rainPlan(grid:FieldGrid,elapsed:number,random:()=>number=Math.random):FieldPlan {
  const candidates:FieldAxes[]=[]
  grid.forEach((row,r)=>row.forEach((cell,c)=>{
    if(cell?.t==='I'||(elapsed<30000&&protectedSpawn.has(r+','+c)))return
    candidates.push([r,c])
  }))
  const count=Math.min(candidates.length,1+Math.floor(random()*3))
  const cells:FieldAxes[]=[]
  for(let i=0;i<count;i++){
    const a=pick(candidates,random)
    if(!a)break
    candidates.splice(candidates.indexOf(a),1)
    cells.push(a)
  }
  return {kind:'rain',cells}
}
// Trajetória antecipadamente sinalizada; não pode passar por I ou
// continuar além do primeiro D, mesmo que o bloco suma durante o aviso.
export function rollPath(grid:FieldGrid,start:FieldAxes,side:SIDES):FieldAxes[] {
  const [dr,dc]=fieldDelta(side)
  let [r,c]=start
  const cells:FieldAxes[]=[]
  while(true){
    const cell=fieldCell(grid,[r,c])
    if(cell===undefined||cell?.t==='I')break
    cells.push([r,c])
    if(cell?.t==='D')break
    r+=dr;c+=dc
  }
  return cells
}
export function rollingPlan(grid:FieldGrid,random:()=>number=Math.random):FieldPlan|null {
  const plans:FieldPlan[]=[]
  const rows=grid.length,cols=grid[0]?.length??0
  if(!rows||!cols)return null
  const add=(a:FieldAxes,side:SIDES)=>{
    const cells=rollPath(grid,a,side)
    if(cells.length>=2)plans.push({kind:'roll',cells,side})
  }
  for(let r=0;r<rows;r++){add([r,0],'R');add([r,cols-1],'L')}
  for(let c=0;c<cols;c++){add([0,c],'D');add([rows-1,c],'U')}
  return pick(plans,random)??null
}
