// Orquestração de combate independente de Socket.IO. Uma instância por
// rodada, relógio injetado pelo adaptador e terreno único compartilhado.
import type { SIDES } from '../../shared/dto'
import type { TileAxes } from '../../shared/chainReaction'
import type { CombatBombDTO,CombatUpdateDTO,CombatTerrainDTO } from '../../shared/combat'
import { rotationActive } from '../../shared/adriana'
import { backtrackDestinationClear } from '../../shared/backtracking'
import { fieldPlayerCell } from '../../shared/field'
import { PIBUWR_SPRITE_ID } from '../../shared/pibuwr'
import { ExplosionRound,EXPLOSION_WINDOW_MS } from './explosions'
import type { ExplosionGrid } from './explosions'
import { availableBombs,createCombatPlayer,reserveBomb,releaseBomb,
  applyCombatPickup,applyBombDamage,canHoldCombatBomb,combatFlingReach,cleanseCombatPenalties } from './combatInventory'
import type { CombatBonus,CombatPlayer } from './combatInventory'
import { BOMB_STEP_MS,createMovingBomb,bombAxes,detonationAxes,stepBombMotion,
  startBombKick,holdMovingBomb,flingMovingBomb,pushMovingBomb } from './bombMotion'
import type { MovingBomb,MotionPlayer } from './bombMotion'

export interface CombatTerrain {
  grid():ExplosionGrid
  destroy(a:TileAxes,now:number):number|null
  burn(a:TileAxes):number|null
}
export interface CombatPeer extends MotionPlayer {
  sprite:number
  stunnedUntil:number
  rotationUntil?:number
}
interface RoundBomb extends MovingBomb {reach:number;diagonal:boolean}
const equal=(a:TileAxes,b:TileAxes)=>a[0]===b[0]&&a[1]===b[1]
const inGrid=(grid:ExplosionGrid,a:TileAxes)=>grid[a[0]]?.[a[1]]!==undefined
const clampAxes=(a:TileAxes,grid:ExplosionGrid):TileAxes=>{
  const row=Math.min(grid.length-1,Math.max(0,a[0]))
  return [row,Math.min((grid[row]?.length??1)-1,Math.max(0,a[1]))]
}
const sideValid=(s:SIDES)=>['U','D','L','R'].includes(s)
export class CombatRound {
  private readonly explosion=new ExplosionRound()
  private readonly bombs=new Map<string,RoundBomb>()
  private readonly players=new Map<number,CombatPlayer>()
  private readonly seen=new Set<string>()
  private readonly dirty=new Set<string>()
  private readonly stockDirty=new Set<number>()
  private sequence=0
  private lastStep:number
  private remainder=0
  private closed=false
  constructor(readonly roomId:string,readonly stage:number,private readonly terrain:CombatTerrain,
              peers:readonly CombatPeer[],now:number,private readonly random:()=>number=Math.random){
    for(const p of peers)this.players.set(p.index,createCombatPlayer(p.index,p.sprite))
    this.lastStep=now
  }
  private player(peer:CombatPeer,now:number):CombatPlayer|undefined{
    const p=this.players.get(peer.index)
    if(this.closed||!p?.alive||!peer.alive||p.sprite!==peer.sprite||peer.stunnedUntil>now||
      !Number.isFinite(peer.x)||!Number.isFinite(peer.y))return undefined
    return p
  }
  available(index:number):number|undefined{
    const p=this.players.get(index);return p?availableBombs(p):undefined
  }
  hasBomb(id:string):boolean{return this.bombs.has(id)}
  bombIds():string[]{return [...this.bombs.keys()]}
  bombPositions(){return [...this.bombs.values()].filter(b=>b.mode!=='held').map(b=>({id:b.id,axes:bombAxes(b)}))}
  destinationSafe(index:number,x:number,y:number,peers:readonly CombatPeer[]):boolean{
    if(this.closed)return false
    const obstacles:{x:number;y:number}[]=[]
    this.terrain.grid().forEach((row,r)=>row.forEach((cell,c)=>{
      if(cell?.t==='D'||cell?.t==='I')obstacles.push({x:(c+1)*16,y:(r+1)*16})
    }))
    for(const b of this.bombs.values())if(b.mode!=='held')obstacles.push({x:b.x,y:b.y})
    return backtrackDestinationClear(x,y,obstacles)&&!peers.some(p=>p.alive&&p.index!==index&&Math.abs(p.x-x)<15&&Math.abs(p.y-y)<23)
  }
  holderIds():number[]{return [...this.bombs.values()].flatMap(b=>b.holder===undefined?[]:[b.holder])}
  occupied(a:TileAxes):boolean{
    return [...this.bombs.values()].some(b=>b.mode!=='held'&&equal(bombAxes(b),a))
  }
  private overlaps(peer:CombatPeer,b:RoundBomb):boolean{
    // Hitbox legada de contato, também usada para pegar/chutar bombas.
    return peer.x+15>b.x&&peer.x<b.x+16&&peer.y+23>b.y&&peer.y+7<b.y+16
  }
  private sync(b:RoundBomb,grid:ExplosionGrid){
    // Arremessos podem atravessar a borda durante o wrap. A origem de
    // uma detonação fica no último tile válido, não fora da matriz.
    this.explosion.relocate(b.id,clampAxes(detonationAxes(b),grid),b.holder)
    this.explosion.reschedule(b.id,b.dueAt)
    this.explosion.setReach(b.id,b.reach)
  }
  private dto(b:RoundBomb,now:number):CombatBombDTO{
    return {id:b.id,owner:b.owner,x:b.x,y:b.y,mode:b.mode,side:b.side,holder:b.holder,
      reach:b.reach,diagonal:b.diagonal,remainingMs:Math.max(0,b.dueAt-now)}
  }
  place(peer:CombatPeer,id:unknown,now:number):CombatBombDTO|null{
    const p=this.player(peer,now),grid=this.terrain.grid()
    if(!p||p.sprite===PIBUWR_SPRITE_ID||typeof id!=='string'||!id||id.length>64||this.seen.has(id)||!grid.length)return null
    const a=fieldPlayerCell(peer.x,peer.y)
    if(!inGrid(grid,a)||grid[a[0]][a[1]]!==null||this.occupied(a))return null
    const reserved=reserveBomb(p,id,now,this.random)
    if(!reserved)return null
    const diagonal=rotationActive(p.sprite,peer.rotationUntil,now)
    const b:RoundBomb={...createMovingBomb(id,p.index,a,reserved.fuseMs,now),reach:reserved.reach,diagonal}
    if(!this.explosion.register({id,owner:p.index,axes:a,reach:b.reach,diagonal,dueAt:b.dueAt})){
      releaseBomb(p,id);return null
    }
    this.bombs.set(id,b);this.seen.add(id);this.dirty.add(id);this.stockDirty.add(p.index)
    return this.dto(b,now)
  }
  kick(peer:CombatPeer,id:string,side:SIDES,now:number):boolean{
    const p=this.player(peer,now),b=this.bombs.get(id)
    if(!p?.kick||!b||!sideValid(side)||!this.overlaps(peer,b))return false
    if(!startBombKick(b,side,p.kickMode,p.index,this.terrain.grid(),[...this.bombs.values()],now))return false
    this.sync(b,this.terrain.grid());this.dirty.add(id);return true
  }
  kickMode(index:number){return this.players.get(index)?.kickMode}
  hold(peer:CombatPeer,id:string,now:number):boolean{
    const p=this.player(peer,now),b=this.bombs.get(id)
    if(!p||p.sprite===PIBUWR_SPRITE_ID||!b||!canHoldCombatBomb(p,b.owner)||!this.overlaps(peer,b)||
      [...this.bombs.values()].some(other=>other.holder===p.index))return false
    if(!holdMovingBomb(b,peer,now))return false
    this.sync(b,this.terrain.grid());this.dirty.add(id);return true
  }
  fling(peer:CombatPeer,id:string,side:SIDES,now:number):boolean{
    const p=this.player(peer,now),b=this.bombs.get(id)
    if(!p||p.sprite===PIBUWR_SPRITE_ID||!b||!sideValid(side)||!flingMovingBomb(b,peer,side,now))return false
    b.reach=combatFlingReach(p,b.reach)
    this.sync(b,this.terrain.grid());this.dirty.add(id);return true
  }
  pickup(peers:readonly CombatPeer[],collector:number,item:CombatBonus,now:number):void{
    if(this.closed)return
    this.refreshAlive(peers)
    if(!peers.some(p=>p.index===collector&&p.alive))return
    const before=new Map([...this.players].map(([i,p])=>[i,availableBombs(p)]))
    applyCombatPickup([...this.players.values()],collector,this.stage,item,now)
    for(const [i,p] of this.players)if(before.get(i)!==availableBombs(p))this.stockDirty.add(i)
  }
  cleanse(peer:CombatPeer,now:number):boolean{
    const p=this.players.get(peer.index)
    return !this.closed&&peer.alive&&p?.alive===true&&p.sprite===peer.sprite&&cleanseCombatPenalties(p,now)
  }
  private refreshAlive(peers:readonly CombatPeer[]){
    for(const p of this.players.values())
      if(!peers.some(peer=>peer.index===p.index&&peer.alive))p.alive=false
  }
  private remove(id:string):boolean{
    const b=this.bombs.get(id)
    if(!b)return false
    this.bombs.delete(id);this.dirty.delete(id)
    const owner=this.players.get(b.owner)
    if(owner&&releaseBomb(owner,id))this.stockDirty.add(owner.index)
    return true
  }
  cancelAll(now:number):CombatUpdateDTO|null{
    if(this.closed)return null
    const ids=this.explosion.cancelAll()
    for(const id of ids)this.remove(id)
    const result=this.empty();result.canceled=ids
    return this.flush(result,now)
  }
  cancelAt(a:TileAxes,now:number):CombatUpdateDTO|null{
    if(this.closed)return null
    const ids=[...this.bombs.values()].filter(b=>b.mode!=='held'&&equal(bombAxes(b),a)).map(b=>b.id)
    for(const id of ids){this.explosion.cancel(id);this.remove(id)}
    const result=this.empty();result.canceled=ids
    return this.flush(result,now)
  }
  // A chuva força detonação; a bola rasteira empurra só uma vez por
  // onda (o adaptador fornece o Set persistente do evento ambiental).
  fieldImpact(now:number,peers:readonly CombatPeer[],cells:readonly TileAxes[],
              kind:'rain'|'roll',side:SIDES|undefined,pushed:Set<string>):CombatUpdateDTO|null{
    if(this.closed)return null
    const grid=this.terrain.grid(),forced:string[]=[]
    for(const b of this.bombs.values()){
      const holder=b.holder===undefined?undefined:peers.find(p=>p.index===b.holder)
      const a=holder?fieldPlayerCell(holder.x,holder.y):bombAxes(b)
      if(!cells.some(cell=>equal(cell,a)))continue
      if(kind==='rain')forced.push(b.id)
      else if(side&&!pushed.has(b.id)){
        pushed.add(b.id)
        if(pushMovingBomb(b,side,grid,[...this.bombs.values()],peers)){
          this.sync(b,grid);this.dirty.add(b.id)
        }
      }
    }
    return this.advance(now,peers,forced)
  }
  // Onda é dano instantâneo por hitbox (não deixa janela de dano).
  // Bônus revelados não são queimados; bombas detonadas pela onda
  // passam pelo motor normal e podem atingir inclusive o guitarrista.
  waveImpact(now:number,peers:readonly CombatPeer[],a:TileAxes,owner:number):CombatUpdateDTO|null{
    if(this.closed)return null
    const cell=this.terrain.grid()[a[0]]?.[a[1]]
    if(cell===undefined||cell?.t==='I'||cell?.t==='D')return null
    this.refreshAlive(peers)
    const result=this.empty()
    for(const peer of peers){
      const p=this.players.get(peer.index)
      if(!peer.alive||!p?.alive||peer.index===owner)continue
      const x=(a[1]+1)*16,y=(a[0]+1)*16
      if(!(peer.x+15>x&&peer.x<x+16&&peer.y+23>y&&peer.y+7<y+16))continue
      const damage=applyBombDamage(p,now)
      if(damage==='extra-life')result.frank.push(p.index)
      else if(damage==='defeat')result.defeated.push(p.index)
    }
    // Mesmo lote: preservar os resultados do impacto direto e da cadeia.
    const forced=[...this.bombs.values()].filter(b=>{
      const holder=b.holder===undefined?undefined:peers.find(p=>p.index===b.holder)
      return equal(holder?fieldPlayerCell(holder.x,holder.y):bombAxes(b),a)
    }).map(b=>b.id)
    const blast=this.advance(now,peers,forced)
    if(blast){
      blast.frank=[...new Set([...result.frank,...blast.frank])]
      blast.defeated=[...new Set([...result.defeated,...blast.defeated])]
      return blast
    }
    return this.flush(result,now)
  }
  private empty():CombatUpdateDTO{
    return {roomId:this.roomId,sequence:0,bombs:[],blasts:[],destroyed:[],burned:[],
      canceled:[],frank:[],defeated:[],stock:[]}
  }
  private flush(result:CombatUpdateDTO,now:number):CombatUpdateDTO|null{
    for(const id of this.dirty){const b=this.bombs.get(id);if(b)result.bombs.push(this.dto(b,now))}
    for(const i of this.stockDirty){const p=this.players.get(i);if(p)result.stock.push({p:i,available:availableBombs(p)})}
    this.dirty.clear();this.stockDirty.clear()
    if(![result.bombs,result.blasts,result.destroyed,result.burned,result.canceled,result.frank,result.defeated,result.stock].some(a=>a.length))
      return null
    result.sequence=++this.sequence
    return result
  }
  // O adaptador deve chamar inclusive sem movimento para manter dano
  // ativo e temporizadores. Passos limitados evitam espiral de CPU em lag.
  advance(now:number,peers:readonly CombatPeer[],forcedIds:readonly string[]=[]):CombatUpdateDTO|null{
    if(this.closed||!Number.isSafeInteger(now)||now<this.lastStep)return null
    const grid=this.terrain.grid()
    if(!grid.length)return null
    this.refreshAlive(peers)
    const elapsed=now-this.lastStep
    this.lastStep=now
    this.remainder=Math.min(this.remainder+elapsed,BOMB_STEP_MS*120)
    const forced=new Set(forcedIds)
    while(this.remainder+1e-7>=BOMB_STEP_MS){
      this.remainder-=BOMB_STEP_MS
      const stepAt=now-this.remainder
      for(const b of this.bombs.values()){
        if(forced.has(b.id)||b.dueAt<stepAt)continue
        const step=stepBombMotion(b,grid,[...this.bombs.values()],peers)
        if(step.changed)this.dirty.add(b.id)
        if(step.impact)forced.add(b.id)
      }
    }
    // Atualiza carregadores mesmo entre dois passos lógicos.
    for(const b of this.bombs.values()){
      if(b.mode==='held'&&!forced.has(b.id)){
        const step=stepBombMotion(b,grid,[],peers)
        if(step.changed)this.dirty.add(b.id)
      }
      this.sync(b,grid)
    }
    const batch=this.explosion.resolve(now,grid,[...forced])
    const result=this.empty()
    // Queimar apenas bônus já revelados no snapshot; itens revelados
    // neste mesmo lote não são queimados pela própria destruição.
    const applyTerrain=(cells:TileAxes[],fn:(a:TileAxes)=>number|null):CombatTerrainDTO[]=>{
      const applied:CombatTerrainDTO[]=[]
      for(const a of cells){const revision=fn(a);if(revision!==null)applied.push({a,revision})}
      return applied
    }
    result.burned=applyTerrain(batch.burned,a=>this.terrain.burn(a))
    result.destroyed=applyTerrain(batch.destroyed,a=>this.terrain.destroy(a,now))
    const direct=new Set<number>()
    for(const blast of batch.blasts){
      if(blast.holder!==undefined)direct.add(blast.holder)
      this.remove(blast.id)
      result.blasts.push({id:blast.id,owner:blast.owner,axes:blast.axes,diagonal:blast.diagonal,
        directions:blast.directions,damage:blast.damage,durationMs:EXPLOSION_WINDOW_MS})
    }
    // Uma vítima recebe no máximo um resultado de dano por tick,
    // inclusive quando várias explosões simultâneas atingem sua casa.
    for(const peer of peers){
      const p=this.players.get(peer.index)
      if(!peer.alive||!p?.alive)continue
      if(p.firewallMode!==null&&now>=p.firewallUntil){
        p.firewallMode=null;p.firewallUntil=0
        const [r,c]=fieldPlayerCell(peer.x,peer.y),cell=grid[r]?.[c]
        if(cell?.t==='I'||cell?.t==='D'){p.alive=false;result.defeated.push(p.index);continue}
      }
      if(!direct.has(p.index)&&!this.explosion.damagingBombs(fieldPlayerCell(peer.x,peer.y),now).length)continue
      const damage=applyBombDamage(p,now)
      if(damage==='extra-life')result.frank.push(p.index)
      else if(damage==='defeat')result.defeated.push(p.index)
    }
    return this.flush(result,now)
  }
  close():void{
    this.closed=true;this.explosion.close();this.bombs.clear();this.players.clear()
    this.dirty.clear();this.stockDirty.clear();this.seen.clear()
  }
}
