// Fase 2: física de bombas por passos fixos no servidor, sem Canvas.
// O adaptador é responsável por chamar step a cada frame lógico e resolver
// detonações no relógio autoritativo. Nenhum impacto vem do navegador.
import type { SIDES } from '../../shared/dto'
import type { TileAxes } from '../../shared/chainReaction'
import type { ExplosionGrid } from './explosions'
import { BOMB_MOVE,BOMB_SPEED,TILE_SIZE } from '../../shared/constants'
import { canBuffKickAdvance,shouldResetKickTimer } from '../../shared/virus'
import type { LinearMutation } from '../../shared/virus'

export const BOMB_STEP_MS=1000/60
export interface MotionPlayer {index:number;x:number;y:number;alive:boolean}
export interface MovingBomb {
  id:string
  owner:number
  x:number
  y:number
  mode:'stationary'|'kick'|'buff-kick'|'held'|'fling'
  side:SIDES
  finalPosition:number
  holder?:number
  kicker?:number
  dueAt:number
  fuseMs:number
}
export interface MotionStep {impact:boolean;changed:boolean}
const delta:Record<SIDES,TileAxes>={U:[-1,0],D:[1,0],L:[0,-1],R:[0,1]}
const same=(a:TileAxes,b:TileAxes)=>a[0]===b[0]&&a[1]===b[1]
export const bombAxes=(b:Pick<MovingBomb,'x'|'y'>):TileAxes=>[Math.round(b.y/TILE_SIZE)-1,Math.round(b.x/TILE_SIZE)-1]
const playerAxes=(p:MotionPlayer):TileAxes=>[Math.floor(p.y/TILE_SIZE),Math.floor((p.x-1)/TILE_SIZE-0.5)]
const inside=(grid:ExplosionGrid,a:TileAxes)=>grid[a[0]]?.[a[1]]!==undefined
const passable=(grid:ExplosionGrid,a:TileAxes)=>inside(grid,a)&&(!grid[a[0]][a[1]]||grid[a[0]][a[1]]?.t==='B')
function occupied(b:MovingBomb,others:readonly MovingBomb[],axes:TileAxes):boolean{
  return others.some(other=>other.id!==b.id&&other.mode!=='held'&&same(bombAxes(other),axes))
}
export function createMovingBomb(id:string,owner:number,axes:TileAxes,fuseMs:number,now:number):MovingBomb {
  return {id,owner,x:(axes[1]+1)*TILE_SIZE,y:(axes[0]+1)*TILE_SIZE,
    mode:'stationary',side:'D',finalPosition:0,fuseMs,dueAt:now+fuseMs}
}
function resetTimer(b:MovingBomb,now:number,multiplier=1){b.dueAt=now+b.fuseMs*multiplier}
function stop(b:MovingBomb){
  b.x=Math.round(b.x/TILE_SIZE)*TILE_SIZE
  b.y=Math.round(b.y/TILE_SIZE)*TILE_SIZE
  b.mode='stationary';b.holder=undefined;b.kicker=undefined
}
export function startBombKick(b:MovingBomb,side:SIDES,mode:LinearMutation,kicker:number,grid:ExplosionGrid,
  others:readonly MovingBomb[],now:number):boolean {
  if(b.mode!=='stationary'||!delta[side])return false
  const [r,c]=bombAxes(b),[dr,dc]=delta[side]
  if(mode==='buff'){
    b.mode='buff-kick';b.side=side;b.kicker=kicker;resetTimer(b,now);return true
  }
  let steps=0
  for(let i=1;i<BOMB_MOVE;i++){
    const a:TileAxes=[r+dr*i,c+dc*i]
    if(!passable(grid,a)||occupied(b,others,a))break
    steps++
  }
  if(!steps)return false
  b.mode='kick';b.side=side;b.kicker=kicker
  b.finalPosition=(dr?b.y:b.x)+(dr||dc)*TILE_SIZE*steps
  // Preserva inclusive as condições legadas de reset nos limites horizontais.
  if(shouldResetKickTimer(mode)&&(dr!==0||(side==='R'&&b.finalPosition<208)||(side==='L'&&b.finalPosition>16)))
    resetTimer(b,now)
  return true
}
export function holdMovingBomb(b:MovingBomb,holder:MotionPlayer,now:number):boolean{
  if(b.mode!=='stationary'||!holder.alive)return false
  b.mode='held';b.holder=holder.index;b.x=holder.x;b.y=holder.y-9;resetTimer(b,now,2)
  return true
}
export function flingMovingBomb(b:MovingBomb,holder:MotionPlayer,side:SIDES,now:number):boolean{
  if(b.mode!=='held'||b.holder!==holder.index||!holder.alive||!delta[side])return false
  b.x=holder.x;b.y=holder.y-9;b.holder=undefined;b.mode='fling';b.side=side
  if(side==='D')b.finalPosition=b.y+TILE_SIZE*3
  else if(side==='U')b.finalPosition=b.y-TILE_SIZE
  else {b.y+=12;b.finalPosition=b.x+(side==='R'?1:-1)*TILE_SIZE*2}
  resetTimer(b,now);return true
}
// O holder sofre dano direto pela regra legada, mesmo se raio zero. A
// origem geométrica usa a posição da bomba recolocada, tal como stopMove.
export function detonationAxes(b:MovingBomb):TileAxes{
  return bombAxes({x:b.x,y:b.y+(b.mode==='held'?12:0)})
}
export function pushMovingBomb(b:MovingBomb,side:SIDES,grid:ExplosionGrid,others:readonly MovingBomb[],
  players:readonly MotionPlayer[]):boolean{
  if(b.mode!=='stationary'||!delta[side])return false
  const [r,c]=bombAxes(b),[dr,dc]=delta[side],a:TileAxes=[r+dr,c+dc]
  if(!inside(grid,a)||grid[a[0]][a[1]]!==null||occupied(b,others,a)||
    players.some(p=>p.alive&&same(playerAxes(p),a)))return false
  b.x=(a[1]+1)*TILE_SIZE;b.y=(a[0]+1)*TILE_SIZE
  return true // Campo nunca reinicia timer
}
export function stepBombMotion(b:MovingBomb,grid:ExplosionGrid,others:readonly MovingBomb[],
  players:readonly MotionPlayer[]):MotionStep{
  if(b.mode==='stationary')return {impact:false,changed:false}
  if(b.mode==='held'){
    const p=players.find(p=>p.index===b.holder)
    if(!p?.alive){
      // Não manter bomba presa a um jogador morto/desconectado.
      b.y+=12;stop(b)
    }else {b.x=p.x;b.y=p.y-9}
    return {impact:false,changed:true}
  }
  const [dr,dc]=delta[b.side]
  if(b.mode==='buff-kick'){
    const row=Math.floor((b.y-TILE_SIZE)/TILE_SIZE),col=Math.floor((b.x-TILE_SIZE)/TILE_SIZE)
    const living=players.filter(p=>p.alive)
    const otherCells=others.filter(o=>o.id!==b.id).map(bombAxes)
    const touching=living.some(p=>p.index!==b.kicker&&p.x+15>b.x&&p.x<b.x+16&&p.y+23>b.y&&p.y+7<b.y+16)
    if(touching||!canBuffKickAdvance(row,col,b.side,grid,living.map(playerAxes),otherCells)){
      b.x=Math.max(16,Math.min(208,Math.floor(b.x/TILE_SIZE)*TILE_SIZE))
      b.y=Math.max(16,Math.min(176,Math.floor(b.y/TILE_SIZE)*TILE_SIZE))
      stop(b);return {impact:true,changed:true}
    }
    b.x=Math.max(16,Math.min(208,b.x+dc*BOMB_SPEED))
    b.y=Math.max(16,Math.min(176,b.y+dr*BOMB_SPEED))
    return {impact:false,changed:true}
  }
  b.x+=dc*BOMB_SPEED;b.y+=dr*BOMB_SPEED
  if(b.mode==='kick'){
    const current=dr?b.y:b.x
    if((dr||dc)>0?current>=b.finalPosition:current<=b.finalPosition)stop(b)
  }else{
    // Arremesso tradicional atravessa obstáculos e dá a volta no mapa.
    if(b.side==='D'&&b.y>180){b.y=0;b.finalPosition=16}
    else if(b.side==='U'&&b.y<8){b.y=192;b.finalPosition=176}
    else if(b.side==='R'&&b.x>212){b.x=0;b.finalPosition=16}
    else if(b.side==='L'&&b.x<12){b.x=224;b.finalPosition=208}
    else{
      const a=bombAxes(b),current=dr?b.y:b.x
      if(((dr||dc)>0?current>=b.finalPosition:current<=b.finalPosition)&&
        inside(grid,a)&&grid[a[0]][a[1]]===null&&!occupied(b,others,a))stop(b)
    }
  }
  return {impact:false,changed:true}
}
