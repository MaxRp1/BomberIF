import { TILE_SIZE } from '#/constants'
import { PIBUWR_INITIAL_CAPACITY, availableCharges,waveCell } from '#/pibuwr'
import type { PibuwrPrepareDTO,PibuwrRejectDTO,PibuwrReleaseDTO,PibuwrStepDTO,PibuwrChargeDTO,WaveAxes } from '#/pibuwr'
import type { SIDES } from '#/dto'
import { activatePingOnBombPlaced,effectiveBombReach } from '#/virus'
import type { Player } from './player'
import type { GameState } from './state'
import type { Bomb } from './bomb'
import { isCollidingForced } from '~/game/util/collision'

export interface PibuwrClient {
  capacity:number;recoveries:number[];requestId:number;pendingAt:number|null
  prepareId:string|null;deadline:number;poseUntil:number;poseSide:SIDES
  origin:WaveAxes;reach:number;notice:string;noticeUntil:number
}
export function newPibuwrClient():PibuwrClient{
  return {capacity:PIBUWR_INITIAL_CAPACITY,recoveries:[],requestId:0,pendingAt:null,
    prepareId:null,deadline:0,poseUntil:0,poseSide:'D',origin:[0,0],reach:0,
    notice:'',noticeUntil:0}
}
export function pibuwrLocked(g:PibuwrClient|null|undefined):boolean{
  return !!g&&(g.pendingAt!==null||g.prepareId!==null)
}
export function tickPibuwr(player:Player,connected:boolean,now=Date.now()):void{
  const g=player.pibuwr
  if(!g)return
  if(player.myself){
    g.recoveries=g.recoveries.filter(at=>at>now)
    player.bombs=availableCharges(g.capacity,g.recoveries,now)
  }
  const timeout=(g.pendingAt!==null&&now-g.pendingAt>2500)||
    (g.prepareId!==null&&now>g.deadline)
  if(timeout||(!connected&&pibuwrLocked(g))){
    g.pendingAt=null;g.prepareId=null;g.poseUntil=0
    if(player.myself){
      g.notice='SEM RESPOSTA';g.noticeUntil=now+1200
      player.refreshMovement()
    }
  }
}
function reconcile(player:Player,dto:PibuwrChargeDTO,now:number){
  const g=player.pibuwr!
  g.capacity=dto.capacity
  g.recoveries=dto.recoverInMs.map(ms=>now+ms)
  player.bombs=availableCharges(g.capacity,g.recoveries,now)
}
export function applyPibuwrPrepare(player:Player,dto:PibuwrPrepareDTO,now=Date.now()){
  const g=player.pibuwr
  if(!g||!player.active||g.prepareId===dto.id)return
  if(player.myself)reconcile(player,dto,now)
  g.pendingAt=null;g.prepareId=dto.id;g.deadline=now+dto.windupMs+2000
  g.poseSide=dto.s;g.poseUntil=0;g.origin=dto.origin;g.reach=dto.reach
  player.x=dto.x;player.y=dto.y;player.side=dto.s;player.moving=0
  player.movingSide={U:false,D:false,L:false,R:false}
}
export function applyPibuwrReject(player:Player,dto:PibuwrRejectDTO,now=Date.now()){
  const g=player.pibuwr
  if(!g||g.requestId!==dto.requestId||g.pendingAt===null)return
  g.pendingAt=null;reconcile(player,dto,now)
  g.notice=dto.reason==='charging'?'SEM CARGAS':dto.reason==='blocked'?'BLOQUEADO':'INDISPONÍVEL'
  g.noticeUntil=now+1000
  player.refreshMovement()
}
export function applyPibuwrRelease(player:Player,dto:PibuwrReleaseDTO,now=Date.now()){
  const g=player.pibuwr
  if(!g||g.prepareId!==dto.id)return
  g.prepareId=null;g.pendingAt=null;g.poseUntil=dto.cancelled?0:now+200
  if(player.myself&&player.active){
    if(!dto.cancelled)player.pingEffect=activatePingOnBombPlaced(player.pingEffect,now)
    player.refreshMovement()
  }
}

// A pose é independente de holding: ninguém pode tratar o instrumento como bomba.
export function drawPibuwrPose(player:Player,ctx:CanvasRenderingContext2D,now=Date.now()):boolean{
  const g=player.pibuwr
  if(!g||(!pibuwrLocked(g)&&now>=g.poseUntil))return false
  const side=g.prepareId===null&&g.pendingAt!==null?player.side:g.poseSide
  const row={D:0,U:1,R:2,L:3}[side]
  const frame=pibuwrLocked(g)?3:now<g.poseUntil-100?4:5
  ctx.drawImage(player.sprite,frame*17,row*26.6,17,26.6,player.x,player.y,17,26.6)
  return true
}

let waveImage:HTMLImageElement|undefined
function addWaveVisual(state:GameState,dto:PibuwrStepDTO){
  if(!waveImage){
    waveImage=new Image()
    waveImage.src=(process.env.PUBLIC_URL??'')+'/sprites/effects/pibuwr-wave.png'
  }
  const id=dto.id+':'+dto.step,start=Date.now(),life=240
  const x=(dto.a[1]+1)*TILE_SIZE,y=(dto.a[0]+1)*TILE_SIZE
  const rotation={R:0,D:Math.PI/2,L:Math.PI,U:-Math.PI/2}[dto.s]
  const entity={
    id,
    tick(s:GameState){if(Date.now()-start>=life)s.entities.remove(entity)},
    render(ctx:CanvasRenderingContext2D){
      const elapsed=Date.now()-start
      if(elapsed>=life)return
      const frame=Math.min(4,Math.floor(elapsed/life*5))
      ctx.save();ctx.translate(x+8,y+8);ctx.rotate(rotation)
      ctx.imageSmoothingEnabled=false
      if(waveImage?.complete&&waveImage.naturalWidth===80)
        ctx.drawImage(waveImage,frame*16,0,16,16,-8,-8,16,16)
      else {
        ctx.fillStyle='#d891ff'
        ctx.fillRect(-4,-6,2,12);ctx.fillRect(0,-4,2,8);ctx.fillRect(4,-2,2,4)
      }
      ctx.restore()
    }
  }
  state.entities.add(entity)
}

// O servidor resolve a propagação e o terreno. Dano e cadeia de bombas
// mantêm o modelo atual: cada navegador avalia sua vítima e bombas locais.
export function applyPibuwrStep(state:GameState,dto:PibuwrStepDTO,seen:Set<string>):boolean{
  const key=dto.id+':'+dto.step
  if(seen.has(key)||seen.has(dto.id+':blocked')||!Array.isArray(dto.a)||dto.a.length!==2||
    !dto.a.every(Number.isInteger)||!['U','D','L','R'].includes(dto.s))return false
  const [r,c]=dto.a,cell=state.blocks.blocks[r]?.[c]
  if(cell===undefined||!state.players.players[dto.p]?.pibuwr)return false
  seen.add(key)
  // A morte súbita ainda cria paredes localmente no jogo legado.
  // Nunca causar dano através de uma parede I já presente neste canvas.
  if(cell?.t==='I'){seen.add(dto.id+':blocked');return false}
  addWaveVisual(state,dto)
  if(dto.destroyedRevision!==undefined){
    if(cell?.t==='D'&&(cell.flexVersion??0)===dto.destroyedRevision)state.blocks.destroyBlock(dto.a)
    return true
  }
  if(state.combatProtocol===1)return true // dano e cadeia chegam pelo combat_update
  const player=state.players.myself
  if(player?.active&&player.index!==dto.p&&isCollidingForced(player,{x:(c+1)*TILE_SIZE,y:(r+1)*TILE_SIZE}))
    player.kill(true,'bomb') // mesmas proteções do Frank e Firewall
  for(const entity of [...state.entities.entities.values()]){
    const bomb=entity as Partial<Bomb>
    if(bomb.armed!==true||typeof bomb.getAxes!=='function'||typeof bomb.detonate!=='function')continue
    const [br,bc]=bomb.holding?state.players.players[bomb.playerIndex!]?.getAxes()??bomb.getAxes():bomb.getAxes()
    if(br===r&&bc===c)bomb.detonate(state)
  }
  return true
}

export function drawPibuwrPreview(ctx:CanvasRenderingContext2D,state:GameState){
  if(!state.players.myself?.active||!state.players.myself.hasBlastVision)return
  ctx.save();ctx.strokeStyle='#d8a4ff';ctx.fillStyle='rgba(169,100,238,.16)'
  for(const p of state.players.players){
    const g=p.pibuwr
    if(!p.active||!g?.prepareId)continue
    for(let i=1;i<=g.reach;i++){
      const [r,c]=waveCell(g.origin,g.poseSide,i),cell=state.blocks.blocks[r]?.[c]
      if(cell===undefined||cell?.t==='I')break
      ctx.fillRect((c+1)*16,(r+1)*16,16,16)
      ctx.strokeRect((c+1)*16+.5,(r+1)*16+.5,15,15)
      if(cell?.t==='D')break
    }
  }
  ctx.restore()
}

// HUD em pixels, fora das células jogáveis; mostra recursos sem cobrir o mapa.
export function drawPibuwrHud(ctx:CanvasRenderingContext2D,player:Player|undefined,now=Date.now()){
  const g=player?.pibuwr
  if(!player?.active||!g)return
  const count=availableCharges(g.capacity,g.recoveries,now)
  const reach=effectiveBombReach({baseReach:player.bombReach,virusUntil:player.linearVirusUntil},now)
  const status=pibuwrLocked(g)?'PREPARANDO':now<g.noticeUntil?g.notice:count===0?'RECARGA':'PRONTO'
  ctx.save();ctx.font='bold 7px monospace';ctx.textBaseline='top'
  ctx.fillStyle='#22172b';ctx.fillRect(16,194,208,12)
  ctx.fillStyle='#efcbff';ctx.fillText('CARGAS '+count+'/'+g.capacity+' RAIO '+reach+' '+status,18,196)
  ctx.restore()
}
