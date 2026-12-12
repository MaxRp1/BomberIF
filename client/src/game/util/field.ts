import { TILE_SIZE } from '#/constants'
import { FIELD_STEP_MS,FIELD_STUN_MS,FieldAxes,FieldWarningDTO,FieldImpactDTO,fieldDelta,sameFieldCell } from '#/field'
import type { SIDES } from '#/dto'
import type { Bomb } from '~/game/entities/bomb'
import type { GameState } from '~/game/entities/state'

export interface FieldVisual {
  warning?:FieldWarningDTO
  beganAt:number
  lastStep:number
  flashes:{a:FieldAxes;until:number;kind:'rain'|'roll'}[]
  pushed:Set<string>
  overtimeUntil:number
  overtimeLevel:number
  lastId:number
}
export function newFieldVisual():FieldVisual{
  return {beganAt:0,lastStep:-1,flashes:[],pushed:new Set(),overtimeUntil:0,overtimeLevel:0,lastId:0}
}
export function acceptFieldWarning(visual:FieldVisual,dto:FieldWarningDTO,now=Date.now()){
  if(dto.id<=visual.lastId)return
  visual.lastId=dto.id
  visual.warning=dto
  visual.beganAt=now
  visual.lastStep=-1
  visual.pushed.clear()
}
function bombs(state:GameState):Bomb[]{
  return [...state.entities.entities.values()].filter(e=>{
    const b=e as Partial<Bomb>
    return b.armed===true&&typeof b.getAxes==='function'&&typeof b.detonate==='function'
  }) as unknown as Bomb[]
}
function bombCell(b:Bomb,state:GameState):FieldAxes{
  return b.holding?state.players.players[b.playerIndex]?.getAxes()??b.getAxes():b.getAxes()
}
// Empurra uma casa, sem reset do timer (não é o power-up Chute).
// Usa o mesmo mapa local, verifica outras bombas mesmo sem marcador remoto.
function pushBomb(b:Bomb,state:GameState,side:SIDES):boolean{
  if(!b.armed||b.moving||b.flinging||b.holding||!b.rotationConfirmed)return false
  const [r,c]=b.getAxes(),[dr,dc]=fieldDelta(side),next:FieldAxes=[r+dr,c+dc]
  if(state.blocks.blocks[next[0]]?.[next[1]]!==null)return false
  if(bombs(state).some(other=>other.id!==b.id&&sameFieldCell(bombCell(other,state),next)))return false
  if(state.players.players.some(p=>p.active&&sameFieldCell(p.getAxes(),next)))return false
  const marker=state.blocks.blocks[r]?.[c]
  if(marker?.t==='O'&&marker.id===b.id)state.blocks.destroyBlock([r,c])
  b.x=(next[1]+1)*TILE_SIZE
  b.y=(next[0]+1)*TILE_SIZE
  b.collidable=false
  state.blocks.putBomb(b)
  return true
}
export function applyFieldImpact(state:GameState,visual:FieldVisual,dto:FieldImpactDTO,now=Date.now()){
  if(dto.id<visual.lastId||(dto.id===visual.lastId&&dto.step<=visual.lastStep))return
  if(dto.id>visual.lastId){visual.lastId=dto.id;visual.pushed.clear();visual.warning=undefined}
  visual.lastStep=dto.step
  if(dto.kind==='roll')visual.flashes=visual.flashes.filter(f=>f.kind!=='roll')
  for(const a of dto.cells)visual.flashes.push({a,until:now+(dto.kind==='rain'?450:FIELD_STEP_MS+100),kind:dto.kind})
  // Destruição confirmada: revela o bônus sem depender de um cliente.
  for(const {a,revision} of dto.destroyed){
    const block=state.blocks.blocks[a[0]]?.[a[1]]
    if(block?.t==='D'&&(block.flexVersion??0)===revision)state.blocks.destroyBlock(a)
  }
  for(const p of dto.killed)state.players.players[p]?.kill(false,'other')
  for(const p of dto.stunned)state.players.players[p]?.applyStun(FIELD_STUN_MS,'dizzy')
  if(state.combatProtocol!==1)for(const b of bombs(state)){
    if(!dto.cells.some(a=>sameFieldCell(a,bombCell(b,state))))continue
    if(dto.kind==='rain')b.detonate(state)
    else if(dto.side&&!visual.pushed.has(b.id)){
      visual.pushed.add(b.id)
      pushBomb(b,state,dto.side)
    }
  }
  if(dto.done)visual.warning=undefined
}
function ball(ctx:CanvasRenderingContext2D,x:number,y:number){
  x=Math.round(x);y=Math.round(y)
  ctx.fillStyle='#232923'
  ctx.fillRect(x-4,y-6,8,12);ctx.fillRect(x-6,y-4,12,8)
  ctx.fillStyle='#f6f2dc'
  ctx.fillRect(x-3,y-5,6,10);ctx.fillRect(x-5,y-3,10,6)
  ctx.fillStyle='#333a33'
  ctx.fillRect(x-2,y-2,4,4);ctx.fillRect(x-5,y-3,2,2)
  ctx.fillRect(x+3,y+2,2,2);ctx.fillRect(x+1,y-5,2,2)
}
function center(a:FieldAxes):[number,number]{
  return [(a[1]+1)*TILE_SIZE+8,(a[0]+1)*TILE_SIZE+8]
}
export function drawFieldVisual(ctx:CanvasRenderingContext2D,v:FieldVisual,now=Date.now()){
  ctx.save()
  const w=v.warning
  if(w){
    const progress=Math.min(1,Math.max(0,(now-v.beganAt)/w.warningMs))
    if(now-v.beganAt<w.warningMs+2500){
      for(const a of w.cells){
        const [x,y]=center(a)
        ctx.fillStyle=w.kind==='rain'?'rgba(240,55,40,0.32)':'rgba(255,205,68,0.26)'
        ctx.fillRect(x-8,y-8,16,16)
        ctx.strokeStyle=w.kind==='rain'?'#ffcc75':'#ffdc64'
        ctx.strokeRect(x-7.5,y-7.5,15,15)
        if(w.kind==='rain'&&v.lastStep<0){
          const size=3+5*progress
          ctx.fillStyle='rgba(20,25,15,0.55)'
          ctx.fillRect(Math.round(x-size),y-2,Math.round(size*2),4)
          ball(ctx,x,y-(1-progress)*30)
        }
      }
      if(w.kind==='roll'&&v.lastStep<0&&w.cells.length){
        const [x,y]=center(w.cells[0])
        ball(ctx,x,y)
      }
    }else v.warning=undefined
  }
  v.flashes=v.flashes.filter(f=>f.until>now)
  for(const f of v.flashes){
    const [x,y]=center(f.a)
    if(f.kind==='roll')ball(ctx,x,y)
    else{
      ctx.fillStyle='#fff1a0';ctx.fillRect(x-5,y-2,10,4);ctx.fillRect(x-2,y-5,4,10)
      ctx.fillStyle='#dfae64';ctx.fillRect(x-7,y-7,2,2);ctx.fillRect(x+5,y+4,2,2)
    }
  }
  if(v.overtimeLevel>0){
    ctx.fillStyle='#222c22';ctx.fillRect(72,0,96,14)
    ctx.fillStyle='#ffe079';ctx.font='bold 7px monospace';ctx.textAlign='center'
    ctx.fillText(v.overtimeUntil>now?'PRORROGAÇÃO!':'PRORROGAÇÃO '+v.overtimeLevel,120,9)
  }
  ctx.restore()
}
