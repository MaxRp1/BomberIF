import type { CombatUpdateDTO,CombatWallDTO,CombatBombDTO } from '#/combat'
import { TILE_SIZE } from '#/constants'
import { activatePingOnBombPlaced } from '#/virus'
import { BombFactory } from '~/game/entities/bomb'
import type { Bomb } from '~/game/entities/bomb'
import type { GameState } from '~/game/entities/state'
import { playBombSound } from '~/game/sound/bomb'
import { playBlastSound } from '~/game/sound/blast'
import { playKickSound } from '~/game/sound/kick'
import { playFlingSound } from '~/game/sound/fling'
import { playBlockSound } from '~/game/sound/block'
import { Assets } from '~/game/util/assets'

function clearMarker(state:GameState,id:string){
  for(const row of state.blocks.blocks)for(let c=0;c<row.length;c++)
    if(row[c]?.t==='O'&&(row[c] as {id:string}).id===id)row[c]=null
}
function clearHolder(state:GameState,id:string){
  for(const p of state.players.players)if(p.bombId===id){p.bombId='';p.holding=0}
}
function getBomb(state:GameState,id:string):Bomb|undefined{
  const b=state.entities.get(id) as Bomb|undefined
  return typeof b?.detonate==='function'?b:undefined
}
function applyBomb(state:GameState,d:CombatBombDTO,now:number){
  let b=getBomb(state,d.id)
  if(b&&!b.armed)return
  const oldMode=b?.holding?'held':b?.flinging?'fling':b?.moving?'kick':'stationary'
  if(!b){
    b=BombFactory({id:d.id,axes:[0,0],playerIndex:d.owner,reach:d.reach,x:d.x,y:d.y,diagonal:d.diagonal})
    state.entities.add(b)
    const owner=state.players.players[d.owner]
    if(owner?.myself){
      owner.pingEffect=activatePingOnBombPlaced(owner.pingEffect,now)
      if(owner.isJoselice)owner.activePositivePingPercent=owner.positivePingPercent
    }
    playBombSound()
  }
  clearMarker(state,d.id);clearHolder(state,d.id)
  b.x=d.x;b.y=d.y;b.reach=d.reach;b.diagonal=d.diagonal;b.side=d.side
  b.rotationConfirmed=true;b.detonateTime=now+d.remainingMs;b.removeTime=Infinity
  b.moving=d.mode==='kick'||d.mode==='buff-kick';b.flinging=d.mode==='fling';b.holding=d.mode==='held'
  if(b.moving||b.holding||b.flinging||oldMode!=='stationary')b.collidable=false
  if(b.moving&&oldMode!=='kick')playKickSound()
  if(b.flinging&&oldMode!=='fling')playFlingSound()
  if(d.mode==='held'&&d.holder!==undefined){
    b.playerIndex=d.holder
    const p=state.players.players[d.holder]
    if(p){p.holding=1;p.bombId=d.id}
  }
  if(d.mode==='stationary'){
    const [r,c]=b.getAxes()
    if(state.blocks.blocks[r]?.[c]===null)state.blocks.putBomb(b)
  }
}
export function applyCombatUpdate(state:GameState,dto:CombatUpdateDTO,roomId:string,last:number,now=Date.now()):number{
  if(state.combatProtocol!==1||dto?.roomId!==roomId||!Number.isSafeInteger(dto.sequence)||dto.sequence<=last)return last
  for(const id of dto.canceled){
    clearMarker(state,id);clearHolder(state,id)
    const b=getBomb(state,id);if(b?.armed)state.entities.remove(b)
  }
  for(const d of dto.bombs)applyBomb(state,d,now)
  for(const {a,revision} of dto.burned){
    const cell=state.blocks.blocks[a[0]]?.[a[1]]
    if((cell?.t==='B'&&cell.revision===revision)||(cell?.t==='D'&&cell.destroying&&(cell.flexVersion??0)===revision))
      state.blocks.blocks[a[0]][a[1]]=null
  }
  for(const {a,revision} of dto.destroyed){
    const cell=state.blocks.blocks[a[0]]?.[a[1]]
    if(cell?.t==='D'&&!cell.destroying&&(cell.flexVersion??0)===revision)cell.destroy()
  }
  for(const d of dto.blasts){
    let b=getBomb(state,d.id)
    if(b&&!b.armed)continue
    if(!b){
      b=BombFactory({id:d.id,axes:d.axes,playerIndex:d.owner,reach:0,
        x:(d.axes[1]+1)*TILE_SIZE,y:(d.axes[0]+1)*TILE_SIZE,diagonal:d.diagonal})
      state.entities.add(b)
    }
    clearMarker(state,d.id);clearHolder(state,d.id)
    b.armed=false;b.detonated=true;b.moving=false;b.flinging=false;b.holding=false;b.collidable=false
    b.x=(d.axes[1]+1)*TILE_SIZE;b.y=(d.axes[0]+1)*TILE_SIZE
    b.diagonal=d.diagonal;b.diagonalCells=d.damage;b.directions=d.directions
    b.removeTime=now+d.durationMs
    playBlastSound()
  }
  for(const i of dto.frank)state.players.players[i]?.consumeExtraLife()
  for(const i of dto.defeated)state.players.players[i]?.kill(false,'bomb')
  for(const s of dto.stock){
    const p=state.players.players[s.p];if(p)p.bombs=s.available
  }
  return dto.sequence
}
export interface WallVisual {index:number;landed:boolean;start:number;dto?:CombatWallDTO}
export function newWallVisual():WallVisual{return {index:-1,landed:false,start:0}}
export function applyCombatWall(state:GameState,v:WallVisual,dto:CombatWallDTO,roomId:string,now=Date.now()){
  if(state.combatProtocol!==1||dto?.roomId!==roomId||dto.index<v.index||(dto.index===v.index&&v.landed))return
  if(dto.index===v.index&&!dto.landed)return
  v.index=dto.index;v.landed=dto.landed;v.start=now;v.dto=dto
  if(dto.landed){
    const [r,c]=dto.a
    if(state.blocks.blocks[r]?.[c]!==undefined)
      state.blocks.putBlock({t:'I',x:(c+1)*16,y:(r+1)*16},dto.a)
    playBlockSound()
  }
}
export function drawCombatWall(ctx:CanvasRenderingContext2D,v:WallVisual,now=Date.now()){
  const d=v.dto
  if(!d||v.landed)return
  const x=(d.a[1]+1)*16,finalY=(d.a[0]+1)*16
  const y=Math.min(finalY,-16+(now-v.start)*4*60/1000)
  ctx.drawImage(Assets.stageSprite,0,208,16,16,x,Math.floor(y),16,16)
}
