import { pibuwrLocked } from './pibuwr'
import { VICTOR_SPRITE_ID, VictorFuseMs, bombFuseDuration } from '#/victor'
import { diagonalHitsTile, traceDiagonalBlast, RotationTile } from '#/adriana'
import { BOMB_MOVE, BOMB_SPEED, OVERCLOCK_DETONATION_MULTIPLIER, TILE_SIZE } from '#/constants'
import { ArmedBombPosition, findChainReactionTargets } from '#/chainReaction'
import { SIDES } from '#/dto'
import { KICK_VIRUS_STUN_MS, LinearMutation, canBuffKickAdvance, shouldResetKickTimer } from '#/virus'
import { animate, AnimControl } from '~/game/animations/animation'
import { BOMB } from '~/game/animations/bomb'
import { Blast, BlastFactory, Directions } from '~/game/entities/blast'
import { Player } from '~/game/entities/player'
import { GameState } from '~/game/entities/state'
import { playBlastSound } from '~/game/sound/blast'
import { playFlingSound } from '~/game/sound/fling'
import { playKickSound } from '~/game/sound/kick'
import { Assets } from '~/game/util/assets'
import { isColliding, isCollidingForced, stopPlayer } from '~/game/util/collision'
import { emitKickImpact, emitMove, emitMoveBomb, emitRianBombResolved } from '~/services/socket'

interface BombProps {
  axes: [number, number]
  id?: string
  player?: Player
  playerIndex: number
  reach: number
  x?: number
  y?: number
  detonationMultiplier?: number
  victorFuseMs?: VictorFuseMs
  diagonal?: boolean
  rotationConfirmed?: boolean
}

export interface Bomb {
  anim          : AnimControl['anim']
  lastCombatActionAt?:number
  armed         : boolean
  blast         : Blast
  collidable    : boolean
  detonated     : boolean
  detonateTime  : number
  directions    : Directions
  diagonal      : boolean
  diagonalCells : RotationTile[]
  rotationConfirmed : boolean
  rotationDetonationPending : boolean
  finalPosition : number
  flinging      : boolean
  holding       : boolean
  id            : string
  moving        : boolean
  kickMode      : LinearMutation
  kickInitiator : number
  kickAuthority : boolean
  player       ?: Player
  playerIndex   : number
  ownerIndex    : number // Dono original, mesmo após outro jogador segurar
  reach         : number
  removeTime    : number
  detonationMultiplier: number
  victorFuseMs?: VictorFuseMs
  side          : SIDES
  x             : number
  y             : number
  moves  : {[key in SIDES]:(state:GameState) => void}
  flings : {[key in SIDES]:(state:GameState) => void}
  getAxes              : () => [number, number]
  setDetonation        : (multiplier?:number) => void
  detonate             : (state:GameState) => void
  checkPlayerCollision : (state:GameState) => void
  startMove            : (side:SIDES, state:GameState, mode?:LinearMutation, kicker?:number) => boolean
  stopMove             : (state:GameState) => void
  setHolding           : (playerIndex:number, state:GameState) => void
  startFling           : (side:SIDES) => void
  moveBuffKick          : (state:GameState) => void
  tick                 : (state:GameState) => void
  render               : (context:CanvasRenderingContext2D) => void
}

export function BombFactory (props : BombProps) : Bomb {
  const bomb:Bomb = props as unknown as Bomb
  if (props.player) {
    bomb.id = `O${Math.floor(Math.random() * 9999999)}`
    bomb.x = (props.axes[1] + 1) * TILE_SIZE || TILE_SIZE
    bomb.y = (props.axes[0] + 1) * TILE_SIZE || TILE_SIZE
  }
  bomb.anim = {frameCurrent:0, lastRender:0, sum:true}
  bomb.ownerIndex = props.playerIndex
  bomb.armed = true
  bomb.detonated = false
  bomb.detonationMultiplier = props.detonationMultiplier ??
    (props.player?.hasOverclock ? OVERCLOCK_DETONATION_MULTIPLIER : 1)
  bomb.blast = BlastFactory()
  bomb.collidable = false
  bomb.directions = {up:0, right:0, down:0, left:0}
  bomb.diagonal = props.diagonal === true
  bomb.diagonalCells = []
  bomb.rotationConfirmed = props.rotationConfirmed !== false
  bomb.rotationDetonationPending = false
  bomb.holding = false
  bomb.moving = false
  bomb.kickMode = 'normal'
  bomb.kickInitiator = -1
  bomb.kickAuthority = false
  bomb.moves = {'D':moveDown.bind(bomb), 'U':moveUp.bind(bomb), 'R':moveRight.bind(bomb), 'L':moveLeft.bind(bomb)}
  bomb.flings = {'D':flingDown.bind(bomb), 'U':flingUp.bind(bomb), 'R':flingRight.bind(bomb), 'L':flingLeft.bind(bomb)}
  bomb.getAxes = getAxes.bind(bomb)
  bomb.setDetonation = setDetonation.bind(bomb)
  bomb.detonate = detonate.bind(bomb)
  bomb.checkPlayerCollision = checkPlayerCollision.bind(bomb)
  bomb.startMove = startMove.bind(bomb)
  bomb.moveBuffKick = moveBuffKick.bind(bomb)
  bomb.stopMove = stopMove.bind(bomb)
  bomb.setHolding = setHolding.bind(bomb)
  bomb.startFling = startFling.bind(bomb)
  bomb.tick = tick.bind(bomb)
  bomb.render = render.bind(bomb)
  // Victor não inicia o timer provisório antes de conhecer o sorteio do servidor.
  if(props.player?.spriteId===VICTOR_SPRITE_ID&&!bomb.rotationConfirmed){
    bomb.detonateTime=Infinity
    bomb.removeTime=Infinity
  } else bomb.setDetonation()
  return bomb
}

function getAxes (this:Bomb) : [number, number] {
  const x = Math.round(this.y / TILE_SIZE) - 1
  const y = Math.round(this.x / TILE_SIZE) - 1
  return [x, y]
}

function setDetonation (this:Bomb, multiplier=1) {
  this.detonateTime = Date.now() + bombFuseDuration(this.detonationMultiplier,multiplier,this.victorFuseMs)
  this.removeTime = this.detonateTime + 500
}

function detonate (this:Bomb, state:GameState) {
  if(state.combatProtocol===1)return
  // Pode explodir por timer OU por cascata. Garante execução única em ambos.
  if (!this.armed) return
  // Aguarda a classificação autoritativa do PB (Adriana/Victor), inclusive em cascata.
  if (!this.rotationConfirmed) {
    this.rotationDetonationPending=true
    return
  }
  this.armed = false
  // Só o navegador de quem colocou esta bomba confirma seu término
  // ao servidor, inclusive por explosão em cadeia.
  if(this.player?.myself)emitRianBombResolved(this.id)
  this.detonated = true
  // Uma bomba pode explodir pelo timer enquanto ainda desliza.
  // Não continuar movendo a animação nem recolocar uma bomba já detonada
  // no mapa depois da explosão (especialmente no chute com vírus).
  this.moving = false
  this.flinging = false
  this.removeTime = Date.now() + 500
  // O retorno da bomba ao arsenal do dono não depende mais do timer.
  if (this.player) this.player.bombs++
  playBlastSound()
  if (this.holding) {
    if (this.playerIndex === state.players.myself!.index) {
      state.players.myself!.kill(true, 'bomb')
    }
    this.stopMove(state)
  }
  const holder = state.players.players[this.playerIndex]
  // O jogador não pode continuar em modo 'segurando' depois da detonação.
  if (holder?.bombId === this.id) {
    holder.holding = 0
    holder.bombId = ''
  }

  const [ax, ay] = this.getAxes()
  // Alcance 0 sai dos quatro loops antes de limpar a casa central.
  // Remover o marcador 'O' do próprio explosivo evita a célula fantasma
  // que fazia holdBomb/flingBomb acessar uma bomba já removida.
  const center = state.blocks.blocks[ax]?.[ay]
  if (center?.t === 'O' && center.id === this.id) {
    state.blocks.destroyBlock([ax, ay])
  }
  if(this.diagonal){
    const traced=traceDiagonalBlast(state.blocks.blocks,[ax,ay],this.reach)
    this.diagonalCells=traced.damage
    for(const axes of traced.destructible){
      const block=state.blocks.getBlock(axes)
      if(block?.t==='D'&&!block.destroying)block.destroy()
    }
    for(const axes of traced.damage){
      const block=state.blocks.getBlock(axes)
      if(block?.t==='O'||block?.t==='B')state.blocks.destroyBlock(axes)
    }
  } else {
  for (let i = ax; i > -1; i--) {
    if (this.directions.up === this.reach) break
    const b = state.blocks.getBlock([i, ay])
    if (!b) this.directions.up++
    else if (b.t === 'D') {
      b.destroy()
      break
    }
    else if (b.t === 'I') break
    else {
      this.directions.up++
      state.blocks.destroyBlock([i, ay])
    }
  }
  for (let i = ay; i < 13; i++) {
    if (this.directions.right === this.reach) break
    const b = state.blocks.getBlock([ax, i])
    if (!b) this.directions.right++
    else if (b.t === 'D') {
      b.destroy()
      break
    }
    else if (b.t === 'I') break
    else {
      this.directions.right++
      state.blocks.destroyBlock([ax, i])
    }
  }
  for (let i = ax; i < 11; i++) {
    if (this.directions.down === this.reach) break
    const b = state.blocks.getBlock([i, ay])
    if (!b) this.directions.down++
    else if (b.t === 'D') {
      b.destroy()
      break
    }
    else if (b.t === 'I') break
    else {
      this.directions.down++
      state.blocks.destroyBlock([i, ay])
    }
  }
  for (let i = ay; i > -1; i--) {
    if (this.directions.left === this.reach) break
    const b = state.blocks.getBlock([ax, i])
    if (!b) this.directions.left++
    else if (b.t === 'D') {
      b.destroy()
      break
    }
    else if (b.t === 'I') break
    else {
      this.directions.left++
      state.blocks.destroyBlock([ax, i])
    }
  }

  }

  // Só após calcular os quatro raios (com todas as paredes ainda no lugar)
  // verifica outras bombas reais da partida. Isso inclui as bombas de
  // adversários, que não precisam existir como blocos 'O' neste cliente.
  const armedBombs: ArmedBombPosition[] = []
  for (const entity of state.entities.entities.values()) {
    const candidate = entity as Partial<Bomb>
    if (typeof candidate.getAxes !== 'function' ||
        typeof candidate.detonate !== 'function' ||
        typeof candidate.armed !== 'boolean') continue

    armedBombs.push({
      id: entity.id,
      axes: candidate.getAxes(),
      armed: candidate.armed
    })
  }

  const targets = this.diagonal
    ? armedBombs.filter(b=>b.id!==this.id&&b.armed&&diagonalHitsTile(this.diagonalCells,b.axes)).map(b=>b.id)
    : findChainReactionTargets(this.id, [ax, ay], this.directions, armedBombs)

  // A flag 'armed=false' é aplicada antes da recursão. Mesmo que
  // A -> B -> C -> A, cada bomba explode uma vez, sem loop infinito.
  for (const id of targets) {
    const target = state.entities.get(id) as Bomb | undefined
    if (target?.armed) target.detonate(state)
  }
}

function checkPlayerCollision (this:Bomb, state:GameState) {
  const [px, py] = state.players.myself!.getAxes()
  if(this.diagonal){
    if(diagonalHitsTile(this.diagonalCells,[px,py]))state.players.myself!.kill(true,'bomb')
    return
  }
  const [ax, ay] = this.getAxes()
  for (let i = this.directions.up - 1; i > -1; i--) {
    if (px === ax - i && py === ay) {
      state.players.myself!.kill(true, 'bomb')
      return
    }
  }
  for (let i = this.directions.down - 1; i > -1; i--) {
    if (px === ax + i && py === ay) {
      state.players.myself!.kill(true, 'bomb')
      return
    }
  }
  for (let i = this.directions.left - 1; i > -1; i--) {
    if (px === ax && py === ay - i) {
      state.players.myself!.kill(true, 'bomb')
      return
    }
  }
  for (let i = this.directions.right - 1; i > -1; i--) {
    if (px === ax && py === ay + i) {
      state.players.myself!.kill(true, 'bomb')
      return
    }
  }
}
/* 
function checkBombCollision (this:Bomb, state:GameState) {
  const [px, py] = state.blocks.getBlock(this.getAxes())
  const [ax, ay] = this.getAxes()
  for (let i = this.directions.up - 1; i > -1; i--) {
    if (px === ax - i && py === ay) {
      state.players.myself!.kill(true)
      return
    }
  }
  for (let i = this.directions.down - 1; i > -1; i--) {
    if (px === ax + i && py === ay) {
      state.players.myself!.kill(true)
      return
    }
  }
  for (let i = this.directions.left - 1; i > -1; i--) {
    if (px === ax && py === ay - i) {
      state.players.myself!.kill(true)
      return
    }
  }
  for (let i = this.directions.right - 1; i > -1; i--) {
    if (px === ax && py === ay + i) {
      state.players.myself!.kill(true)
      return
    }
  }
}
*/

function startMove (
  this:Bomb,
  side:SIDES,
  state:GameState,
  mode:LinearMutation = 'normal',
  kicker = -1
): boolean {
  if (!this.armed || this.moving || this.flinging || this.holding) return false
  if(this.player?.spriteId===VICTOR_SPRITE_ID&&!this.rotationConfirmed)return false

  if (mode === 'buff') {
    // O buff chuta sem limite de casas. Apenas quem chutou decide
    // o contato final; o evento kick_impact replica a posição exata.
    this.kickMode = mode
    this.kickInitiator = kicker
    this.kickAuthority = kicker === state.players.myself?.index
    this.collidable = false
    this.side = side
    this.moving = true
    this.setDetonation()
    const [ax,ay] = this.getAxes()
    const cell = state.blocks.getBlock([ax,ay])
    if (cell?.t === 'O' && cell.id === this.id) {
      state.blocks.destroyBlock([ax,ay])
    }
    playKickSound()
    return true
  }

  // Chute tradicional: no máximo duas casas. O vírus NÃO altera
  // essa distância nem redefine o timer, em nenhuma direção.
  const [ax,ay] = this.getAxes()
  let move = 0
  const delta:Record<SIDES,readonly [number,number]> = {
    D:[1,0], U:[-1,0], R:[0,1], L:[0,-1]
  }
  const [dr,dc] = delta[side]
  for (let i = 1; i < BOMB_MOVE; i++) {
    const r = ax + dr * i
    const c = ay + dc * i
    const row = state.blocks.blocks[r]
    if (!row || c < 0 || c >= row.length) break
    const block = row[c]
    if (block && block.t !== 'B') break
    move++
  }
  if (!move) return false

  this.kickMode = mode
  this.kickInitiator = kicker
  this.kickAuthority = kicker === state.players.myself?.index
  playKickSound()
  const current = state.blocks.getBlock([ax,ay])
  if (current?.t === 'O' && current.id === this.id) {
    state.blocks.destroyBlock([ax,ay])
  }
  this.collidable = false
  this.side = side
  this.moving = true
  if (side === 'D' || side === 'U') {
    this.finalPosition = this.y + (side === 'D' ? TILE_SIZE : -TILE_SIZE) * move
    if (shouldResetKickTimer(mode)) this.setDetonation()
  }
  else {
    this.finalPosition = this.x + (side === 'R' ? TILE_SIZE : -TILE_SIZE) * move
    // Mantém a condição original de reset para o chute sem vírus.
    if (shouldResetKickTimer(mode) &&
        ((side === 'R' && this.finalPosition < 208) ||
         (side === 'L' && this.finalPosition > 16))) {
      this.setDetonation()
    }
  }
  return true
}

// Bomba de chute buff detecta bloqueios dinamicamente enquanto avança.
// Somente o navegador do jogador que chutou anuncia onde ela explodiu;
// os demais reproduzem a explosão confirmada por kick_impact.
function moveBuffKick (this:Bomb, state:GameState) {
  const row = Math.floor((this.y - TILE_SIZE) / TILE_SIZE)
  const column = Math.floor((this.x - TILE_SIZE) / TILE_SIZE)
  if (this.kickAuthority) {
    const players: [number,number][] = state.players.players
      .filter(player => player.active && !player.removeTime)
      .map(player => player.getAxes())
    const bombs:[number,number][] = []
    for (const entity of state.entities.entities.values()) {
      if (entity.id === this.id) continue
      const candidate = entity as Partial<Bomb>
      if (candidate.armed && typeof candidate.getAxes === 'function') {
        bombs.push(candidate.getAxes())
      }
    }
    // Também detecta quando alguém entra lateralmente no espaço da
    // bomba durante o deslizamento, não apenas na casa seguinte.
    const touchingPlayer = state.players.players.some(player =>
      player.active && !player.removeTime &&
      player.index !== this.kickInitiator &&
      isCollidingForced(player, this)
    )
    if (touchingPlayer || !canBuffKickAdvance(
      row, column, this.side, state.blocks.blocks, players, bombs
    )) {
      // Não entra na casa bloqueada: explode na última posição livre.
      this.x = Math.max(16, Math.min(208, Math.floor(this.x / TILE_SIZE) * TILE_SIZE))
      this.y = Math.max(16, Math.min(176, Math.floor(this.y / TILE_SIZE) * TILE_SIZE))
      this.moving = false
      emitKickImpact({ i:this.id, x:this.x, y:this.y })
      this.detonate(state)
      return
    }
  }
  // Réplicas param na borda enquanto aguardam o evento da autoridade,
  // evitando sair do tabuleiro se houver latência.
  if (!this.kickAuthority && (
    (this.side === 'U' && this.y <= 16) ||
    (this.side === 'D' && this.y >= 176) ||
    (this.side === 'L' && this.x <= 16) ||
    (this.side === 'R' && this.x >= 208)
  )) {
    this.moving = false
    return
  }
  if (this.side === 'D') this.y = Math.min(this.y + BOMB_SPEED, 176)
  else if (this.side === 'U') this.y = Math.max(this.y - BOMB_SPEED, 16)
  else if (this.side === 'R') this.x = Math.min(this.x + BOMB_SPEED, 208)
  else if (this.side === 'L') this.x = Math.max(this.x - BOMB_SPEED, 16)
}

function stopMove (this:Bomb, state:GameState) {
  if (this.holding) this.y += 12
  this.moving = false
  this.flinging = false
  this.holding = false
  this.x = Math.round(this.x / TILE_SIZE) * TILE_SIZE
  this.y = Math.round(this.y / TILE_SIZE) * TILE_SIZE
  state.blocks.putBomb(this)
}

function moveDown (this:Bomb, state:GameState) {
  this.y += BOMB_SPEED
  if (this.y >= this.finalPosition)
    this.stopMove(state)
}

function moveUp (this:Bomb, state:GameState) {
  this.y -= BOMB_SPEED
  if (this.y <= this.finalPosition)
    this.stopMove(state)
}

function moveRight (this:Bomb, state:GameState) {
  this.x += BOMB_SPEED
  if (this.x >= this.finalPosition) {
    this.stopMove(state)
  }
  else if (this.x > 208) {
    this.x = 208
    this.stopMove(state)
  }
}

function moveLeft (this:Bomb, state:GameState) {
  this.x -= BOMB_SPEED
  if (this.x <= this.finalPosition) {
    this.stopMove(state)
  }
  else if (this.x < 16) {
    this.x = 16
    this.stopMove(state)
  }
}

function setHolding (this:Bomb, playerIndex:number, state:GameState) {
  // Bombas remotas não têm necessariamente marcador local no tabuleiro.
  const axes = this.getAxes()
  const block = state.blocks.getBlock(axes)
  if (block?.t === 'O' && block.id === this.id) {
    state.blocks.destroyBlock(axes)
  }
  this.playerIndex = playerIndex
  this.collidable = false
  this.holding = true
  this.setDetonation(2)
}

function startFling (this:Bomb, side:SIDES) {
  playFlingSound()
  this.holding = false
  this.collidable = false
  this.side = side
  this.flinging = true
  if (side === 'D') {
    this.finalPosition = this.y + (TILE_SIZE * 3)
  }
  else if (side === 'U') {
    this.finalPosition = this.y - TILE_SIZE
  }
  else if (side === 'R') {
    this.y += 12
    this.finalPosition = this.x + (TILE_SIZE * 2)
  }
  else if (side === 'L') {
    this.y += 12
    this.finalPosition = this.x - (TILE_SIZE * 2)
  }
  this.setDetonation()
}

function flingDown (this:Bomb, state:GameState) {
  this.y += BOMB_SPEED
  if (this.y > 180) {
    this.y = 0
    this.finalPosition = 16
  }
  else if (this.y >= this.finalPosition) {
    if (!state.blocks.getBlock(this.getAxes())) {
      this.stopMove(state)
    }
  }
}

function flingUp (this:Bomb, state:GameState) {
  this.y -= BOMB_SPEED
  if (this.y < 8) {
    this.y = 192
    this.finalPosition = 176
  }
  else if (this.y <= this.finalPosition) {
    if (!state.blocks.getBlock(this.getAxes())) {
      this.stopMove(state)
    }
  }
}

function flingRight (this:Bomb, state:GameState) {
  this.x += BOMB_SPEED
  if (this.x > 212) {
    this.x = 0
    this.finalPosition = 16
  }
  else if (this.x >= this.finalPosition) {
    if (!state.blocks.getBlock(this.getAxes())) {
      this.stopMove(state)
    }
  }
}

function flingLeft (this:Bomb, state:GameState) {
  this.x -= BOMB_SPEED
  if (this.x < 12) {
    this.x = 224
    this.finalPosition = 208
  }
  else if (this.x <= this.finalPosition) {
    if (!state.blocks.getBlock(this.getAxes())) {
      this.stopMove(state)
    }
  }
}

function tick (this:Bomb, state:GameState) {
  if(state.combatProtocol===1){
    if(this.detonated){if(Date.now()>=this.removeTime)state.entities.remove(this);return}
    if(!this.armed||this.holding||this.moving||this.flinging)return
    const p=state.players.myself
    if(!p?.active)return
    if(!isColliding(p,this)){this.collidable=true;return}
    if(!this.collidable)return
    if(p.isSpaceHeld&&p.holdMutation==='buff'&&p.takeBomb(this,state))return
    const now=Date.now()
    if(p.kick&&now>=p.stunnedUntil&&now-(this.lastCombatActionAt??0)>=150){
      this.lastCombatActionAt=now
      emitMove({h:p.holding,m:p.moving,p:p.index,s:p.side,x:p.x,y:p.y})
      emitMoveBomb({i:this.id,p:p.index,s:p.side})
    }
    stopPlayer(p,this)
    return
  }
  if (this.detonated) {
    this.checkPlayerCollision(state)
  }
  if (Date.now() > this.removeTime && this.rotationConfirmed) {
    state.entities.remove(this)
  }
  else if (this.moving) {
    if (this.kickMode === 'buff') this.moveBuffKick(state)
    else this.moves[this.side](state)
  }
  else if (this.flinging) {
    this.flings[this.side](state)
  }
  else if (this.holding) {
    this.x = state.players.players[this.playerIndex].x
    this.y = state.players.players[this.playerIndex].y - 9
  }
  if (this.armed) {
    if (this.collidable) {
      if (isColliding(state.players.myself!, this)) {
        const localPlayer = state.players.myself!
        // Buff: segurar Espaço ao esbarrar em bomba adversária no chão.
        if (localPlayer.isSpaceHeld && localPlayer.holdMutation === 'buff' &&
            localPlayer.takeBomb(this, state)) return
        if (localPlayer.kick && Date.now() >= localPlayer.stunnedUntil && !pibuwrLocked(localPlayer.pibuwr)) {
          const mode = localPlayer.kickMutation
          const started = this.startMove(localPlayer.side, state, mode, localPlayer.index)
          if (started) {
            emitMoveBomb({
              i:this.id, p:localPlayer.index, s:localPlayer.side,
              k: mode === 'normal' ? undefined : mode
            })
            if (mode === 'virus') {
              // Stun de 1 s imediato; o servidor confirma para todos.
              localPlayer.applyStun(KICK_VIRUS_STUN_MS, 'dizzy')
            }
          }
        }
        stopPlayer(localPlayer, this)
      }
    }
    else if (!isColliding(state.players.myself!, this)) {
      if (!this.moving && !this.flinging) {
        this.collidable = true
      }
    }
    if (Date.now() > this.detonateTime) {
      this.detonate(state)
    }
  }
}

function render (this:Bomb, context:CanvasRenderingContext2D) {
  if (this.armed) {
    const { sx, sy } = animate(this, BOMB)
    context.drawImage(Assets.bombSprite, sx, sy, BOMB.FRAME_WIDTH, BOMB.FRAME_HEIGHT, this.x, this.y, BOMB.FRAME_WIDTH, BOMB.FRAME_HEIGHT)
    if(this.diagonal){
      context.save()
      context.fillStyle='#a9f5ff'
      for(let i=0;i<5;i++){
        context.fillRect(Math.round(this.x)+5+i,Math.round(this.y)+5+i,1,1)
        context.fillRect(Math.round(this.x)+9-i,Math.round(this.y)+5+i,1,1)
      }
      context.restore()
    }
  }
  else if(this.diagonal){
    const cells=this.diagonalCells
    const remaining=Math.max(0,Math.min(1,(this.removeTime-Date.now())/500))
    context.save()
    for(const [r,c] of cells){
      const x=(c+1)*TILE_SIZE,y=(r+1)*TILE_SIZE
      context.globalAlpha=0.45+0.55*remaining
      context.fillStyle='#7660db'
      context.fillRect(x+1,y+1,14,14)
      context.fillStyle='#86e5ff'
      context.fillRect(x+3,y+3,10,10)
      context.fillStyle='#fff0bd'
      context.fillRect(x+5,y+5,6,6)
      context.fillStyle='#ffffff'
      context.fillRect(x+7,y+7,2,2)
    }
    context.restore()
  }
  else {
    if(!Object.values(this.directions).some(v=>v>0))return
    this.blast.render(context, this.directions, this.x, this.y)
  }
}