import { LEO_SPRITE_ID,leoOpacity,characterSpritePath } from '#/leo'
import { VICTOR_SPRITE_ID } from '#/victor'
import { PIBUWR_SPRITE_ID } from '#/pibuwr'
import { PibuwrClient,newPibuwrClient,pibuwrLocked,tickPibuwr,drawPibuwrPose } from './pibuwr'
import { movementSendMode, MovementState } from '#/network'
import { ADRIANA_SPRITE_ID, rotationActive } from '#/adriana'
import { FRANK_PROTECTION_MS, FRANK_SPRITE_ID, MAMEDES_SPRITE_ID, MAX_SPEED, PRESS_INTERVAL, SPEED, STUN_DURATION_MS, TILE_SIZE } from '#/constants'
import { BACKTRACK_EFFECT_MS, VALKENEDY_SPRITE_ID } from '#/backtracking'
import { JOSELICE_CLEANSE_FLASH_MS, JOSELICE_SPRITE_ID, cleanseAllPenalties } from '#/joselice'
import { FLEX_SPRITE_ID, FlexEditMode } from '#/flex'
import { ADRIANO_SPRITE_ID } from '#/adrianoCache'
import { RIAN_SPRITE_ID } from '#/rian'
import { flexLocalTarget } from '~/game/util/flex'
import { BacktrackApplyDTO, MoveDTO, PlayerDTO, SIDES } from '#/dto'
import { LABORATORY_STAGE, LINEAR_NOTICE_DURATION_MS, PING_FIRST_PICKUP_PERCENT, PING_NEXT_PICKUP_PERCENT, LinearMutation, PingEffectState, SignalMotion, activatePingOnBombPlaced, applyGraphPickup, applyPingPickup, canPickUpBomb, carrySpeedMultiplier, effectiveBombReach, firewallExplosionImmune, initialPingEffect, initialSignalMotion, graphControlsInverted, graphHeldMovement, graphSpeedMultiplier, pingSpeedMultiplier, reachAfterFling, resetPingUpgrades, signalPickupMode, stunVisualAt, updateSignalMotion } from '#/virus'
import { animate, AnimControl } from '~/game/animations/animation'
import { drawKickDizziness } from '~/game/animations/dizzy'
import { PLAYER_D, PLAYER_DH, PLAYER_K, PLAYER_L, PLAYER_LH, PLAYER_R, PLAYER_RH, PLAYER_U, PLAYER_UH } from '~/game/animations/player'
import { Bomb, BombFactory } from '~/game/entities/bomb'
import { GamepadFactory } from '~/game/entities/gamepad'
import { GameState } from '~/game/entities/state'
import { isCollidingForced } from '~/game/util/collision'
import { playBombSound } from '~/game/sound/bomb'
import { playKillSound } from '~/game/sound/kill'
import { emitCombatForfeit,emitAdrianaRotationRequest, emitBacktrackRequest, emitFlexEditRequest, emitFlingBomb, emitFrankLifeUsed, emitHoldBomb, emitJoseliceCleanseRequest, emitKill, emitMove, emitMovementSnapshot, emitPlaceBomb, emitRianGcRequest, emitStunFire, socket } from '~/services/socket'

interface LastPress {
  bomb : number
}

interface PlayerProps extends PlayerDTO {
  index : number
  speed : number
  x     : number
  y     : number
}

export interface Player {
  active            : boolean
  anim              : AnimControl['anim']
  bombId            : string
  bombKeys          : {[key:string]:'B'}
  bombReach         : number
  linearVirusUntil  : number
  linearNotice      : LinearMutation | null
  linearNoticeUntil : number
  bombs             : number
  collidable        : boolean
  extraLife         : boolean
  ignoresSlowFloor  : boolean
  hasOverclock      : boolean
  firewallMode      : LinearMutation|null
  firewallUntil     : number
  invulnerableUntil : number
  hasBlastVision    : boolean
  isMamedes         : boolean
  isValkenedy       : boolean
  isJoselice        : boolean
  isFlex            : boolean
  isAdriano         : boolean
  isRian            : boolean
  isAdriana         : boolean
  pibuwr            : PibuwrClient|null
  isLeo             : boolean
  leoActiveUntil    : number
  leoPendingAt      : number
  leoNotice         : string
  leoNoticeUntil    : number
  adrianaRotationUntil : number
  adrianaPending    : boolean
  adrianaRequestedAt : number
  adrianaNotice      : string
  adrianaNoticeUntil : number
  rianGcPending     : boolean
  rianGcRequestedAt : number
  rianFlashUntil    : number
  rianNotice        : string
  rianNoticeUntil   : number
  cacheFlashUntil   : number
  cacheBonusCount   : number
  flexPending       : boolean
  flexRequestedAt   : number
  flexFlashUntil    : number
  flexFlashAxes     : [number,number]
  flexFlashMode     : FlexEditMode|null
  flexNotice        : string
  flexNoticeUntil   : number
  cleansePending    : boolean
  cleanseRequestedAt: number
  cleanseFlashUntil : number
  cleanseNotice     : string
  cleanseNoticeUntil: number
  backtrackPending  : boolean
  backtrackRequestAt: number
  backtrackFlashUntil: number
  backtrackFlashFromX: number
  backtrackFlashFromY: number
  backtrackNotice: string
  backtrackNoticeUntil: number
  spriteId          : number
  stunnedUntil      : number
  mamedesStunUntil  : number
  kickStunUntil     : number
  kickStunStartedAt : number
  skillReadyAt      : number
  lastSkillRequestAt: number
  lastMovementSentAt : number
  lastMovementSent   : MovementState|null
  hold              : boolean
  holding           : 0|1
  isSpaceHeld       : boolean
  holdMutation      : Exclude<LinearMutation, 'normal'> | null
  holdNotice        : LinearMutation | null
  holdNoticeUntil   : number
  holdSpeedBuffSuppressed: boolean
  pingEffect         : PingEffectState
  positivePingPickups: number
  positivePingPercent: number
  activePositivePingPercent: number
  pingNoticeMode     : 'buff'|'virus'|null
  pingNoticeUntil    : number
  invertedUntil : number
  boostedUntil  : number
  invertedUntilDeath : boolean
  graphNotice        : 'buff'|'virus'|null
  graphNoticeUntil   : number
  heldMoveKeys       : Set<string>
  gamepadDirection   : SIDES|null
  lastGraphInverted  : boolean
  onWindowBlur       : () => void
  index              : number
  kick               : boolean
  kickMutation       : LinearMutation
  kickNotice         : 'buff'|'virus'|null
  kickNoticeUntil    : number
  lastPress  : LastPress
  moveKeys   : {[key:string]:SIDES}
  moving     : 0|1
  movingSide : {[key in SIDES]:boolean}
  myself     : boolean
  nick       : PlayerDTO['nick']
  removeTime : number
  side       : SIDES
  sprite     : HTMLImageElement
  baseSpeed          : number
  speed              : number
  speedMultiplier    : number
  signalMotion       : SignalMotion
  signalNotice       : 'buff'|'virus'|null
  signalNoticeUntil  : number
  x          : number
  y          : number
  setMyself            : () => void
  getAxes              : () => [number, number]
  addInputListener     : (state:GameState) => void
  removeInputListener  : () => void
  onVisibilityChange   : () => void
  keydownListener      : (event:KeyboardEvent) => void
  keyupListener        : (event:KeyboardEvent) => void
  removeGamepadSupport : () => void
  addGamepadSupport    : () => void
  startMove            : (side:SIDES) => void
  moveTick             : (state:GameState) => void
  moves                : {[key in SIDES] : () => void}
  onMove               : (dto:MoveDTO) => void
  stopMove             : (side:SIDES) => void
  setGamepadDirection  : (side:SIDES|null) => void
  refreshMovement      : () => void
  invertControls       : () => void
  applyGraphBonus      : (stage:number, mutation:LinearMutation|undefined) => void
  applySignalBonus     : (stage:number, mutation:LinearMutation|undefined) => void
  applyPingBonus       : (stage:number, mutation:LinearMutation|undefined) => void
  handleBomb           : (state:GameState) => void
  useStunSkill        : () => void
  useCharacterSkill  : (state?:GameState) => void
  applyJoseliceCleanse: (cooldownMs:number) => void
  applyBacktrack     : (dto:BacktrackApplyDTO) => void
  applyStun           : (durationMs?:number, effect?:'mamedes'|'dizzy') => void
  placeBomb            : (state:GameState) => void
  holdBomb             : (state:GameState) => void
  takeBomb             : (bomb:Bomb, state:GameState) => boolean
  flingBomb            : (state:GameState) => void
  consumeExtraLife     : () => boolean
  kill                 : (emit:boolean, cause?: 'bomb'|'other') => void
  tick                 : (state:GameState) => void
  render               : (context:CanvasRenderingContext2D) => void
}

/* socket = network_create_socket(network_socket_tcp)
global.socket = socket
buffer = buffer_create(20000, buffer_grow, 1)
connect = network_connect(socket, "127.0.0.1", PORT)

endidades = ds_map_create() */

export function PlayerFactory (props:PlayerProps) : Player {
  const player : Player = {
    active: false,
    anim: {frameCurrent:0, lastRender:0, sum:true},
    bombKeys: {
      'Z': 'B',
      'X': 'B',
      'C': 'B',
      ' ': 'B'
    },
    bombReach: 2,
    linearVirusUntil: 0,
    linearNotice: null,
    linearNoticeUntil: 0,
    bombs: 1,
    collidable: true,
    extraLife: props.sprite === FRANK_SPRITE_ID,
    ignoresSlowFloor: props.sprite === 11,
    hasOverclock: props.sprite === 2,
    hasBlastVision: props.sprite === 2,
    isMamedes: props.sprite === MAMEDES_SPRITE_ID,
    isValkenedy: props.sprite === VALKENEDY_SPRITE_ID,
    isJoselice: props.sprite === JOSELICE_SPRITE_ID,
    isFlex: props.sprite === FLEX_SPRITE_ID,
    isAdriano: props.sprite === ADRIANO_SPRITE_ID,
    isRian: props.sprite === RIAN_SPRITE_ID,
    isAdriana: props.sprite === ADRIANA_SPRITE_ID,
    pibuwr: props.sprite === PIBUWR_SPRITE_ID ? newPibuwrClient() : null,
    isLeo: props.sprite===LEO_SPRITE_ID,
    leoActiveUntil:0,leoPendingAt:0,leoNotice:'',leoNoticeUntil:0,
    adrianaRotationUntil:0,
    adrianaPending:false,
    adrianaRequestedAt:0,
    adrianaNotice:'',
    adrianaNoticeUntil:0,
    rianGcPending:false,
    rianGcRequestedAt:0,
    rianFlashUntil:0,
    rianNotice:'',
    rianNoticeUntil:0,
    cacheFlashUntil:0,
    cacheBonusCount:0,
    flexPending:false,
    flexRequestedAt:0,
    flexFlashUntil:0,
    flexFlashAxes:[-1,-1],
    flexFlashMode:null,
    flexNotice:'',
    flexNoticeUntil:0,
    cleansePending:false,
    cleanseRequestedAt:0,
    cleanseFlashUntil:0,
    cleanseNotice:'',
    cleanseNoticeUntil:0,
    backtrackPending:false,
    backtrackRequestAt:0,
    backtrackFlashUntil:0,
    backtrackFlashFromX:0,
    backtrackFlashFromY:0,
    backtrackNotice:'',
    backtrackNoticeUntil:0,
    spriteId: props.sprite,
    stunnedUntil: 0,
    mamedesStunUntil: 0,
    kickStunUntil: 0,
    kickStunStartedAt: 0,
    skillReadyAt: 0,
    lastSkillRequestAt: 0,
    lastMovementSentAt: -Infinity,
    lastMovementSent: null,
    firewallMode: null,
    firewallUntil: 0,
    invulnerableUntil: 0,
    hold: false,
    holding: 0,
    isSpaceHeld: false,
    holdMutation: null,
    holdNotice: null,
    holdNoticeUntil: 0,
    holdSpeedBuffSuppressed: false,
    pingEffect: initialPingEffect(),
    positivePingPickups:0,
    positivePingPercent:0,
    activePositivePingPercent:0,
    pingNoticeMode: null,
    pingNoticeUntil: 0,
    invertedUntil: 0,
    boostedUntil: 0,
    invertedUntilDeath: false,
    graphNotice: null,
    graphNoticeUntil: 0,
    heldMoveKeys: new Set<string>(),
    gamepadDirection: null,
    lastGraphInverted: false,
    index: props.index,
    kick: false,
    kickMutation: 'normal',
    kickNotice: null,
    kickNoticeUntil: 0,
    lastPress: {bomb:0},
    moveKeys: {
      'W': 'U',
      'A': 'L',
      'S': 'D',
      'D': 'R',
      'ARROWUP': 'U',
      'ARROWLEFT': 'L',
      'ARROWDOWN': 'D',
      'ARROWRIGHT': 'R'
    },
    moving: 0,
    movingSide: {U:false, L:false, D:false, R:false},
    myself: false,
    nick: props.nick,
    side: 'D',
    baseSpeed: props.sprite === 11 ? props.speed * 1.5 : props.speed,
    speed: props.sprite === 11 ? props.speed * 1.5 : props.speed,
    speedMultiplier: 1,
    signalMotion: initialSignalMotion('normal'),
    signalNotice: null,
    signalNoticeUntil: 0,
    x: props.x,
    y: props.y,
    sprite: new Image()
  } as unknown as Player
  player.sprite.src = (process.env.PUBLIC_URL??'')+characterSpritePath(props.sprite)
  player.setMyself = setMyself.bind(player)
  player.getAxes = getAxes.bind(player)
  player.addInputListener = addInputListener.bind(player)
  player.removeInputListener = removeInputListener.bind(player)
  player.startMove = startMove.bind(player)
  player.moveTick = moveTick.bind(player)
  player.moves = {D:moveDown.bind(player), L:moveLeft.bind(player), R:moveRight.bind(player), U:moveUp.bind(player)}
  player.onMove = onMove.bind(player)
  player.stopMove = stopMove.bind(player)
  player.setGamepadDirection = setGamepadDirection.bind(player)
  player.refreshMovement = refreshMovement.bind(player)
  player.invertControls = invertControls.bind(player)
  player.applyGraphBonus = applyGraphBonus.bind(player)
  player.applySignalBonus = applySignalBonus.bind(player)
  player.applyPingBonus = applyPingBonus.bind(player)
  player.handleBomb = handleBomb.bind(player)
  player.useStunSkill = useStunSkill.bind(player)
  player.useCharacterSkill = useCharacterSkill.bind(player)
  player.applyJoseliceCleanse = applyJoseliceCleanse.bind(player)
  player.applyBacktrack = applyBacktrack.bind(player)
  player.applyStun = applyStun.bind(player)
  player.placeBomb = placeBomb.bind(player)
  player.holdBomb = holdBomb.bind(player)
  player.takeBomb = takeBomb.bind(player)
  player.flingBomb = flingBomb.bind(player)
  player.consumeExtraLife = consumeExtraLife.bind(player)
  player.kill = kill.bind(player)
  player.tick = tick.bind(player)
  player.render = render.bind(player)
  return player
}

function setMyself (this:Player) {
  this.myself = true
}

function getAxes (this:Player) : [number, number] {
  const x = Math.floor(this.y / TILE_SIZE)
  const y = Math.floor(((this.x - 1) / TILE_SIZE) - 0.5)
  return [x, y]
}

function addInputListener (this:Player, state:GameState) {
  this.onVisibilityChange = () => onVisibilityChange.call(this,state)
  document.addEventListener('visibilitychange', this.onVisibilityChange)
  this.onWindowBlur = () => clearInputOnBlur.call(this)
  window.addEventListener('blur', this.onWindowBlur)
  this.keydownListener = event => keydownListener.call(this, event, state)
  document.addEventListener('keydown', this.keydownListener)
  this.keyupListener = event => keyupListener.call(this, event)
  document.addEventListener('keyup', this.keyupListener)
  this.removeGamepadSupport = () => removeGamepadSupport.call(this, state)
  window.addEventListener('gamepaddisconnected', this.removeGamepadSupport)
  this.addGamepadSupport = () => addGamepadSupport.call(this, state)
  window.addEventListener('gamepadconnected', this.addGamepadSupport)
  this.addGamepadSupport()
}

function removeInputListener (this:Player) {
  document.removeEventListener('visibilitychange', this.onVisibilityChange)
  window.removeEventListener('blur', this.onWindowBlur)
  document.removeEventListener('keydown', this.keydownListener)
  document.removeEventListener('keyup', this.keyupListener)
  window.removeEventListener('gamepaddisconnected', this.removeGamepadSupport)
  window.removeEventListener('gamepadconnected', this.addGamepadSupport)
}

function clearInputOnBlur (this:Player) {
  this.isSpaceHeld = false
  this.heldMoveKeys.clear()
  this.gamepadDirection = null
  this.refreshMovement()
}

function onVisibilityChange (this:Player,state:GameState) {
  if (document.hidden) clearInputOnBlur.call(this)
  if (document.hidden && this.active) {
    if(state.combatProtocol===1&&state.roomId)emitCombatForfeit(state.roomId)
    else this.kill(true)
  }
}

function keydownListener (this:Player, event:KeyboardEvent, state:GameState) {
  event.preventDefault()
  if (!this.active) return
  const key = event.key.toUpperCase()
  // Joselice é a ÚNICA personagem que pode usar a habilidade mesmo
  // atordoada; o tratamento de E deve ocorrer antes do bloqueio geral.
  if (key === 'E' && !event.repeat) this.useCharacterSkill(state)
  if (Date.now() < this.stunnedUntil) return
  if (key === ' ') this.isSpaceHeld = true
  if (this.moveKeys[key]) {
    this.heldMoveKeys.add(key)
    this.refreshMovement()
  }
  if (this.bombKeys[key]) {
    // Nas mutações da Troca de Dados, manter Espaço pressionado não
    // pode arremessar automaticamente a bomba por repetição da tecla.
    if (key === ' ' && this.holdMutation !== null && event.repeat) return
    if (Date.now() > this.lastPress.bomb) {
      this.lastPress.bomb = Date.now() + PRESS_INTERVAL
      this.handleBomb(state)
    }
  }
}

function keyupListener (this:Player, event:KeyboardEvent) {
  event.preventDefault()
  const key = event.key.toUpperCase()
  if (key === ' ') this.isSpaceHeld = false
  if (!this.active) {
    this.heldMoveKeys.delete(key)
    return
  }
  if (this.moveKeys[key]) {
    this.heldMoveKeys.delete(key)
    this.refreshMovement()
  }
}

function addGamepadSupport (this:Player, state:GameState) {
  const index = 0
  const hasGamepad = navigator.getGamepads()[index]
  if (!hasGamepad) return
  const id = `G${this.index}`
  if (state.entities.has(id)) return
  const gamepad = GamepadFactory({id, index, player:this})
  state.entities.add(gamepad)
}

function removeGamepadSupport (this:Player, state:GameState) {
  this.setGamepadDirection(null)
  const gamepad = state.entities.get(`G${this.index}`)
  if (!gamepad) return
  state.entities.remove(gamepad)
}

// Armazenamos as teclas FÍSICAS, não as direções já invertidas.
// Isso evita andar sozinho quando a inversão acaba durante um pressionamento.
function refreshMovement (this:Player) {
  const previousMoving = this.moving
  const previousSide = this.side
  const now = Date.now()
  const active = this.active && now >= this.stunnedUntil && !this.backtrackPending && !pibuwrLocked(this.pibuwr)
  const inverted = graphControlsInverted(this, now)
  this.lastGraphInverted = inverted

  const inputs:SIDES[] = []
  if (active) {
    for (const key of this.heldMoveKeys) {
      if (this.moveKeys[key]) inputs.push(this.moveKeys[key])
    }
    if (this.gamepadDirection) inputs.push(this.gamepadDirection)
  }

  const movement = graphHeldMovement(inputs, inverted)
  this.movingSide = movement.movingSide
  this.moving = movement.moving
  if (movement.side) this.side = movement.side

  if(this.myself) {
    if(previousMoving&&!this.moving) sendPlayerPosition(this,true)
    else if(this.moving&&(!previousMoving||previousSide!==this.side))
      this.lastMovementSent=null // próxima amostra é transição confiável
  }
}

function setGamepadDirection (this:Player, direction:SIDES|null) {
  if (this.gamepadDirection === direction) return
  this.gamepadDirection = direction
  this.refreshMovement()
}

function startMove (this:Player, side:SIDES) {
  if (!this.active || Date.now() < this.stunnedUntil) return
  this.setGamepadDirection(side)
}

function moveTick (
  this:Player,
  state:GameState
) {
  const now = Date.now()
  tickPibuwr(this,socket.connected,now)
  if(this.myself&&this.leoPendingAt&&(!socket.connected||now-this.leoPendingAt>2500)){
    this.leoPendingAt=0;this.leoNotice=socket.connected?'SEM RESPOSTA':'SEM CONEXÃO';this.leoNoticeUntil=now+1500
  }
  if(this.myself && this.adrianaPending && (!socket.connected||now-this.adrianaRequestedAt>2500)){
    this.adrianaPending=false
    this.adrianaNotice=socket.connected?'SEM RESPOSTA':'SEM CONEXÃO'
    this.adrianaNoticeUntil=now+1500
  }
  if(this.myself && this.rianGcPending && (!socket.connected||now-this.rianGcRequestedAt>2500)){
    this.rianGcPending=false
    this.rianNotice=socket.connected?'SEM RESPOSTA':'SEM CONEXÃO'
    this.rianNoticeUntil=now+1500
  }
  if (this.myself && this.flexPending && now-this.flexRequestedAt>2500) {
    this.flexPending=false
    this.flexNotice='SEM RESPOSTA'
    this.flexNoticeUntil=now+1400
  }
  if (this.myself && this.cleansePending && now - this.cleanseRequestedAt > 2500) {
    this.cleansePending=false
    this.cleanseNotice='SEM RESPOSTA'
    this.cleanseNoticeUntil=now+1400
  }
  if (this.myself && this.backtrackPending) {
    if (now - this.backtrackRequestAt < 2500) return
    // Conexão perdida ou confirmação sem resposta: jamais travar os controles.
    this.backtrackPending=false
    this.backtrackNotice='SEM RESPOSTA'
    this.backtrackNoticeUntil=now+1500
    this.heldMoveKeys.clear()
    this.gamepadDirection=null
    this.refreshMovement()
  }
  // Mudanças de inversão não alteram mais o mapeamento das teclas.
  if (this.myself && graphControlsInverted(this, now) !== this.lastGraphInverted) {
    this.refreshMovement()
  }

  // Avaliar o repouso em TODOS os quadros, inclusive quando o jogador
  // não anda ou está atordoado, para os 1000 ms do debuff funcionarem.
  const actuallyMoving = this.active && this.moving !== 0 && now >= this.stunnedUntil && !pibuwrLocked(this.pibuwr)
  if (this.myself) {
    this.signalMotion = updateSignalMotion(this.signalMotion, actuallyMoving, now)
  }
  if (!actuallyMoving) return

  if (this.myself) {
    const onSlowFloor = state.slowFloors.isPlayerOnFloor(this)
    const carryMutation = this.holdSpeedBuffSuppressed && this.holdMutation === 'buff'
      ? 'normal' : this.holdMutation
    this.speedMultiplier =
      (onSlowFloor && !this.ignoresSlowFloor ? 0.3 : 1) *
      carrySpeedMultiplier(carryMutation, this.holding === 1) *
      graphSpeedMultiplier(this, now) *
      this.signalMotion.multiplier *
      pingSpeedMultiplier(this.pingEffect, now)
  }

  this.moves[this.side]()

  if (!this.myself) return

  state.blocks.tick(state)

  sendPlayerPosition(this)
}

// Controle de tráfego separado do tick de física. A amostra contém as
// coordenadas finais após colisão; ações que dependem da posição forçam
// envio confiável, independentemente dos 50 ms do movimento contínuo.
function sendPlayerPosition(player:Player,forceReliable=false) {
  const now=performance.now()
  const dto:MoveDTO={h:player.holding,m:player.moving,p:player.index,
    s:player.side,x:player.x,y:player.y,v:player.speedMultiplier}
  const mode=forceReliable?'reliable':
    movementSendMode(now,player.lastMovementSentAt,player.lastMovementSent,dto)
  if(mode==='none')return
  if(mode==='reliable')emitMove(dto)
  else emitMovementSnapshot(dto)
  player.lastMovementSentAt=now
  player.lastMovementSent={h:dto.h,m:dto.m,s:dto.s}
}

function moveDown (this:Player) {
  this.y += this.speed * this.speedMultiplier
  if (this.y > 169) {
    if (this.collidable) {
      this.y = 169
      this.moving = 0
    }
    else if (this.y > 175) {
      this.y = 2
    }
  }
}

function moveUp (this:Player) {
  this.y -= this.speed * this.speedMultiplier
  if (this.y < 9) {
    if (this.collidable) {
      this.y = 9
      this.moving = 0
    }
    else if (this.y < 2) {
      this.y = 175
    }
  }
}

function moveRight (this:Player) {
  this.x += this.speed * this.speedMultiplier
  if (this.x > 209) {
    if (this.collidable) {
      this.x = 209
      this.moving = 0
    }
    else if (this.x > 217) {
      this.x = 7
    }
  }
}

function moveLeft (this:Player) {
  this.x -= this.speed * this.speedMultiplier
  if (this.x < 17) {
    if (this.collidable) {
      this.x = 17
      this.moving = 0
    }
    else if (this.x < 7) {
      this.x = 217
    }
  }
}

function onMove (this:Player, dto:MoveDTO) {
  this.holding = dto.h
  this.moving = Date.now() < this.stunnedUntil ? 0 : dto.m
  this.side = dto.s
  this.x = dto.x
  this.y = dto.y
  if (typeof dto.v === 'number' && Number.isFinite(dto.v) && dto.v > 0 && dto.v <= 5) {
    this.speedMultiplier = dto.v
  }
}

function stopMove (this:Player, side:SIDES) {
  if (this.gamepadDirection === side) this.setGamepadDirection(null)
}

// Mantido para compatibilidade com chamadas antigas. Nunca fazer toggle
// de teclas: o efeito precisa ser idempotente mesmo em coletas consecutivas.
function invertControls (this:Player) {
  this.applyGraphBonus(0, 'normal')
}

function applyGraphBonus (this:Player, stage:number, mutation:LinearMutation|undefined) {
  const now = Date.now()
  const next = applyGraphPickup(this, stage, mutation, now)
  this.invertedUntil = next.invertedUntil
  this.boostedUntil = next.boostedUntil
  this.invertedUntilDeath = next.invertedUntilDeath

  const mode = stage === LABORATORY_STAGE ? (mutation ?? 'normal') : 'normal'
  this.graphNotice = mode === 'buff' || mode === 'virus' ? mode : null
  this.graphNoticeUntil = this.graphNotice ? now + LINEAR_NOTICE_DURATION_MS : 0
  this.refreshMovement()
}

// A coleta do Sinal Bom normal continua a somar +0.1 de velocidade.
// Uma mutação não concede esse aumento fixo: registra percentuais
// que são ativados apenas quando uma nova bomba é colocada.
function applyPingBonus (
  this:Player,
  stage:number,
  mutation:LinearMutation|undefined
) {
  if (stage !== LABORATORY_STAGE || mutation === 'normal' || mutation === undefined) {
    if (this.speed < MAX_SPEED) this.speed += 0.1
    this.pingNoticeMode = null
    this.pingNoticeUntil = 0
    return
  }
  // Guarda a parcela positiva separadamente: a cura da Joselice deve
  // remover o Ping Alto sem apagar bônus positivos já acumulados.
  if (this.isJoselice && mutation === 'buff') {
    this.positivePingPercent += this.pingEffect.pickups === 0
      ? PING_FIRST_PICKUP_PERCENT : PING_NEXT_PICKUP_PERCENT
    this.positivePingPickups++
  }
  this.pingEffect = applyPingPickup(this.pingEffect, stage, mutation)
  this.pingNoticeMode = mutation
  this.pingNoticeUntil = Date.now() + LINEAR_NOTICE_DURATION_MS
}

// O Sinal Ruim altera a velocidade por movimento contínuo.
// O vírus zera melhorias de velocidade já coletadas, mas nunca apaga
// a velocidade inata do personagem nem outras habilidades dos itens.
function applySignalBonus (
  this:Player,
  stage:number,
  mutation:LinearMutation|undefined
) {
  const mode = signalPickupMode(stage, mutation)
  this.signalMotion = initialSignalMotion(mode)
  this.signalNotice = mode === 'buff' || mode === 'virus' ? mode : null
  this.signalNoticeUntil = this.signalNotice
    ? Date.now() + LINEAR_NOTICE_DURATION_MS : 0

  if (mode === 'normal') {
    // Preserva o antigo Sinal Ruim nos outros mapas.
    this.speed = SPEED - 0.1
  } else if (mode === 'virus') {
    // Remove bônus permanentes do Sinal Bom e bônus de velocidade
    // temporários do Grafo e da Troca de Dados já coletados.
    this.speed = this.baseSpeed
    this.boostedUntil = 0
    // O indicador do Grafo não deve continuar prometendo +50%
    // depois que o Download Limitado cancela esse ganho.
    if (this.graphNotice === 'buff') {
      this.graphNotice = null
      this.graphNoticeUntil = 0
    }
    this.holdSpeedBuffSuppressed = true
    // Download Limitado também elimina os upgrades Ping, inclusive
    // um efeito de 3s que tenha sido ativado por bomba anteriormente.
    this.pingEffect = resetPingUpgrades()
    this.positivePingPickups=0
    this.positivePingPercent=0
    this.activePositivePingPercent=0
    this.pingNoticeMode = null
    this.pingNoticeUntil = 0
    // Mantém a possibilidade de apanhar bombas adversárias, mas a
    // mensagem de +20% deixa de aparecer após cancelar a velocidade.
    if (this.holdMutation === 'buff') {
      this.holdNotice = null
      this.holdNoticeUntil = 0
    }
  }
}

function handleBomb (this:Player, state:GameState) {
  if (!this.active || Date.now() < this.stunnedUntil) return
  if(this.pibuwr){
    const g=this.pibuwr,now=Date.now()
    if(!this.myself||!state.roomId||!socket.connected||pibuwrLocked(g)||this.bombs<=0)return
    // Congela a direção e a posição antes da confirmação do servidor.
    g.pendingAt=now
    this.refreshMovement()
    sendPlayerPosition(this,true)
    socket.emit('pibuwr_attack_request',{roomId:state.roomId,requestId:++g.requestId,s:this.side})
    return
  }
  if (this.hold) {
    if (this.holding) {
      this.flingBomb(state)
    }
    else {
      this.holdBomb(state)
    }
  }
  else {
    this.placeBomb(state)
  }
}

// Roteador da ação especial: preserva o Mamedes e adiciona Valkenedy.
function useCharacterSkill(this:Player,state?:GameState) {
  if(this.isLeo){
    const now=Date.now()
    if(!this.myself||!this.active||this.leoPendingAt||now<this.stunnedUntil||now<this.skillReadyAt||now-this.lastSkillRequestAt<250||!state?.roomId)return
    if(this.holding||!socket.connected){this.leoNotice=this.holding?'SOLTE A BOMBA':'SEM CONEXÃO';this.leoNoticeUntil=now+1500;return}
    this.lastSkillRequestAt=now;this.leoPendingAt=now
    socket.emit('leo_request',{roomId:state.roomId})
    return
  }
  if (this.isMamedes) return this.useStunSkill()
  if (this.isFlex) return useFlexSkill.call(this,state)
  if (this.isAdriana) return useAdrianaRotation.call(this)
  if (this.isRian) return useRianGarbageCollector.call(this)
  if (this.isJoselice) return useJoseliceSkill.call(this)
  if (!this.isValkenedy || !this.myself || !this.active) return
  const now=Date.now()
  if (this.backtrackPending || now < this.stunnedUntil || now < this.skillReadyAt) return
  if (this.holding) {
    this.backtrackNotice='SOLTE A BOMBA'
    this.backtrackNoticeUntil=now+1400
    return
  }
  if (now-this.lastSkillRequestAt<300) return
  this.lastSkillRequestAt=now
  this.backtrackPending=true
  this.backtrackRequestAt=now
  this.backtrackNotice='BUSCANDO ROTA'
  this.backtrackNoticeUntil=now+2500
  this.refreshMovement()
  sendPlayerPosition(this,true)
  emitBacktrackRequest()
}

function useAdrianaRotation(this:Player){
  if(!this.isAdriana||!this.myself||!this.active)return
  const now=Date.now()
  if(this.adrianaPending||now<this.stunnedUntil||now<this.skillReadyAt||
     now<this.adrianaRotationUntil||now-this.lastSkillRequestAt<250)return
  if(!socket.connected){
    this.adrianaNotice='SEM CONEXÃO'
    this.adrianaNoticeUntil=now+1500
    return
  }
  this.lastSkillRequestAt=now
  this.adrianaPending=true
  this.adrianaRequestedAt=now
  this.adrianaNotice='ATIVANDO'
  this.adrianaNoticeUntil=now+2500
  emitAdrianaRotationRequest()
}

// A limpeza só é autorizada pelo servidor; nada é apagado aqui.
function useRianGarbageCollector(this:Player){
  if(!this.isRian||!this.myself||!this.active)return
  const now=Date.now()
  if(this.rianGcPending||now<this.stunnedUntil||now<this.skillReadyAt)return
  if(now-this.lastSkillRequestAt<250)return
  if(!socket.connected){
    this.rianNotice='SEM CONEXÃO'
    this.rianNoticeUntil=now+1500
    return
  }
  this.lastSkillRequestAt=now
  this.rianGcPending=true
  this.rianGcRequestedAt=now
  this.rianNotice='VARRENDO MEMÓRIA'
  this.rianNoticeUntil=now+2500
  emitRianGcRequest()
}

// Flex transforma uma única casa em sua frente, nunca atualiza o terreno
// por conta própria. Outros clientes enxergam a alteração após o broadcast.
function useFlexSkill(this:Player,state?:GameState) {
  if(!this.isFlex||!this.myself||!this.active||!state)return
  const now=Date.now()
  if(now<this.stunnedUntil||now<this.skillReadyAt||this.flexPending)return
  if(now-this.lastSkillRequestAt<250)return
  const target=flexLocalTarget(state,this)
  if(!target){
    this.flexNotice='POSIÇÃO BLOQUEADA'
    this.flexNoticeUntil=now+1500
    return
  }
  this.lastSkillRequestAt=now
  this.flexPending=true
  this.flexRequestedAt=now
  this.flexNotice='EDITANDO TERRENO'
  this.flexNoticeUntil=now+1800
  sendPlayerPosition(this,true)
  emitFlexEditRequest(target.mode)
}

// Não permitir disparo local nem cooldown especulativo: a autorização
// da cura vem do servidor e é recebida por TODOS os participantes.
function useJoseliceSkill(this:Player) {
  if (!this.isJoselice || !this.myself || !this.active) return
  const now=Date.now()
  // Sem bloqueio de stun: justamente permite sair do Mamedes e da
  // tontura negativa do Chute mesmo sem conseguir se movimentar.
  if (this.cleansePending || now<this.skillReadyAt) return
  if (now-this.lastSkillRequestAt<250) return
  this.lastSkillRequestAt=now
  this.cleansePending=true
  this.cleanseRequestedAt=now
  this.cleanseNotice='ANALISANDO RECURSO'
  this.cleanseNoticeUntil=now+2500
  emitJoseliceCleanseRequest()
}

function applyJoseliceCleanse(this:Player,cooldownMs:number) {
  if (!this.isJoselice || !this.active) return
  const now=Date.now()
  cleanseAllPenalties(this,now)
  this.cleansePending=false
  this.cleanseFlashUntil=now+JOSELICE_CLEANSE_FLASH_MS
  this.cleanseNotice='RECURSO DEFERIDO'
  this.cleanseNoticeUntil=now+1450
  if (this.myself) {
    this.skillReadyAt=now+cooldownMs
    // Restaura imediatamente os controles físicos ainda pressionados.
    this.refreshMovement()
  }
}

// A posição e o cooldown só mudam com a confirmação oficial de todos os clientes.
function applyBacktrack(this:Player,dto:BacktrackApplyDTO) {
  const now=Date.now()
  this.backtrackFlashFromX=this.x
  this.backtrackFlashFromY=this.y
  this.x=dto.x
  this.y=dto.y
  this.moving=0
  this.movingSide={U:false,L:false,D:false,R:false}
  this.backtrackFlashUntil=now+BACKTRACK_EFFECT_MS
  this.backtrackPending=false
  this.backtrackNotice='RETORNO CONCLUÍDO'
  this.backtrackNoticeUntil=now+1200
  if (this.myself) {
    this.skillReadyAt=now+dto.cooldownMs
    this.heldMoveKeys.clear()
    this.gamepadDirection=null
    this.isSpaceHeld=false
    this.refreshMovement()
  }
}

// Habilidade ativa exclusiva do Mamedes: E / LB / botão na tela.
// O cooldown só começa após o servidor confirmar o disparo.
function useStunSkill (this:Player) {
  const now = Date.now()
  if (!this.myself || !this.active || !this.isMamedes) return
  if (now < this.stunnedUntil || now < this.skillReadyAt) return
  if (now - this.lastSkillRequestAt < 250) return

  this.lastSkillRequestAt = now
  sendPlayerPosition(this,true)
  emitStunFire({ s: this.side })
}

// Todos os clientes recebem o mesmo alvo da confirmação do servidor.
function applyStun (
  this:Player,
  durationMs = STUN_DURATION_MS,
  effect:'mamedes'|'dizzy' = 'mamedes'
) {
  if (!this.active) return

  const now = Date.now()
  const until = now + durationMs
  // O bloqueio dos comandos permanece compartilhado; só o efeito visual
  // distingue o projétil do Mamedes da tontura do Chute com vírus.
  this.stunnedUntil = Math.max(this.stunnedUntil, until)
  if (effect === 'dizzy') {
    this.kickStunUntil = Math.max(this.kickStunUntil, until)
    this.kickStunStartedAt = now
  } else {
    this.mamedesStunUntil = Math.max(this.mamedesStunUntil, until)
  }
  const wasMoving = this.moving !== 0
  this.moving = 0
  this.movingSide = { U: false, D: false, L: false, R: false }
  this.heldMoveKeys.clear()
  this.gamepadDirection = null

  if (this.myself && wasMoving) {
    emitMove({ h:this.holding, m:0, p:this.index, s:this.side, x:this.x, y:this.y })
  }
}

function placeBomb (this:Player, state:GameState) {
  if (this.pibuwr || !this.bombs) return
  const axes = this.getAxes()
  const block = state.blocks.getBlock(axes)
  if (block) return
  if(state.combatProtocol===1){
    sendPlayerPosition(this,true)
    emitPlaceBomb({i:'O'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2),
      p:this.index,a:axes,r:0,x:0,y:0})
    return
  }
  this.bombs--
  const bomb = BombFactory({
    axes,
    player     : this,
    playerIndex: this.index,
    diagonal   : rotationActive(this.spriteId,this.adrianaRotationUntil,Date.now()),
    rotationConfirmed: !this.isAdriana && this.spriteId!==VICTOR_SPRITE_ID,
    reach      : effectiveBombReach({
      baseReach: this.bombReach,
      virusUntil: this.linearVirusUntil
    }, Date.now())
  })
  state.blocks.putBomb(bomb)
  sendPlayerPosition(this,true)
  emitPlaceBomb({
    a: axes,
    i: bomb.id,
    p: bomb.playerIndex,
    r: bomb.reach,
    x: bomb.x,
    y: bomb.y
  })
  state.entities.add(bomb)
  // Só ativa Ping Zero/Alto se a bomba foi realmente colocada.
  // Tentativas bloqueadas, arremessos e chutes não contam.
  this.pingEffect = activatePingOnBombPlaced(this.pingEffect, Date.now())
  if (this.isJoselice) this.activePositivePingPercent=this.positivePingPercent
  playBombSound()
}

function takeBomb (this:Player, bomb:Bomb, state:GameState): boolean {
  if (this.pibuwr || !this.myself || !this.hold || this.holding || !bomb.armed ||
      bomb.holding || bomb.moving || bomb.flinging) return false
  if(bomb.player?.spriteId===VICTOR_SPRITE_ID&&!bomb.rotationConfirmed)return false
  if (!canPickUpBomb(this.holdMutation, this.index, bomb.ownerIndex)) return false
  // Contato real: bombas remotas podem não existir como bloco no mapa local.
  if (!isCollidingForced(this, bomb)) return false

  if(state.combatProtocol===1){
    const now=Date.now()
    if(now-(bomb.lastCombatActionAt??0)<150)return true
    bomb.lastCombatActionAt=now
    sendPlayerPosition(this,true)
    emitHoldBomb({i:bomb.id,p:this.index})
    return true
  }
  this.holding = 1
  this.bombId = bomb.id
  sendPlayerPosition(this,true)
  emitHoldBomb({i:bomb.id, p:this.index, mutation:this.holdMutation ?? undefined})
  bomb.setHolding(this.index, state)
  return true
}

function holdBomb (this:Player, state:GameState) {
  if(this.pibuwr)return
  if (this.holdMutation === 'buff') {
    for (const entity of state.entities.entities.values()) {
      const bomb = entity as Partial<Bomb>
      if (typeof bomb.getAxes !== 'function' || !bomb.id || !bomb.armed) continue
      if (this.takeBomb(bomb as Bomb, state)) return
    }
  }

  const axes = this.getAxes()
  const block = state.blocks.getBlock(axes)
  if (block && block.t === 'O') {
    const bomb = state.entities.get(block.id) as Bomb | undefined
    if (!bomb?.armed) {
      state.blocks.destroyBlock(axes)
      return
    }
    if (this.takeBomb(bomb, state)) return
  }
  else {
    this.placeBomb(state)
  }
}

function flingBomb (this:Player, state:GameState) {
  if(this.pibuwr)return
  const bomb = state.entities.get(this.bombId) as Bomb | undefined
  if(state.combatProtocol===1){
    if(bomb?.armed&&bomb.holding){sendPlayerPosition(this,true);emitFlingBomb({i:bomb.id,p:this.index,s:this.side,x:0,y:0})}
    return
  }
  this.holding = 0
  this.bombId = ''
  // A bomba pode ter explodido enquanto estava sendo carregada.
  if (!bomb?.armed || !bomb.holding) return
  // A penalidade altera o raio desta bomba, sem apagar o alcance-base.
  bomb.reach = reachAfterFling(this.holdMutation, bomb.reach)
  sendPlayerPosition(this,true)
  emitFlingBomb({i:bomb.id,p:this.index,s:this.side,x:this.x,y:this.y-9,r:bomb.reach})
  bomb.startFling(this.side)
}

// A proteção é aplicada localmente e também nas cópias remotas após a
// confirmação do servidor. Consumir duas vezes não prolonga o piscar.
function consumeExtraLife (this:Player): boolean {
  if (this.spriteId !== FRANK_SPRITE_ID || !this.extraLife || this.removeTime) return false

  this.extraLife = false
  this.invulnerableUntil = Date.now() + FRANK_PROTECTION_MS
  return true
}

function kill (this:Player, emit:boolean, cause:'bomb'|'other' = 'other') {
  if (this.removeTime) return

  // Firewall buff protege de bombas próprias e adversárias durante
  // seis segundos; não protege do IHM nem das demais causas de morte.
  if (emit && cause === 'bomb' &&
      firewallExplosionImmune(this.firewallMode, this.firewallUntil, Date.now())) return

  // Proteção temporária contra a mesma explosão que gastou a vida extra
  if (
    emit &&
    cause === 'bomb' &&
    Date.now() < this.invulnerableUntil
  ) return

  // Frank absorve a primeira explosão fatal, e todos na arena
  // devem ver os 1,5 segundos de piscar que indicam a vida extra gasta.
  if (emit && cause === 'bomb' && this.extraLife) {
    if (this.consumeExtraLife()) emitFrankLifeUsed()
    return
  }

  // Morte normal
  this.removeTime = Date.now() + 350
  this.active = false
  this.moving = 0
  this.holding = 0
  this.isSpaceHeld = false
  this.heldMoveKeys.clear()
  this.gamepadDirection = null
  this.backtrackPending=false
  if(this.pibuwr){this.pibuwr.pendingAt=null;this.pibuwr.prepareId=null;this.pibuwr.poseUntil=0}
  this.leoActiveUntil=0;this.leoPendingAt=0;this.leoNotice='';this.leoNoticeUntil=0
  this.adrianaPending=false
  this.adrianaRotationUntil=0
  this.adrianaNotice=''
  this.adrianaNoticeUntil=0
  this.rianGcPending=false
  this.rianFlashUntil=0
  this.rianNotice=''
  this.rianNoticeUntil=0
  this.cleansePending=false
  this.flexPending=false
  this.cacheFlashUntil=0
  this.flexNotice=''
  this.flexNoticeUntil=0
  this.flexFlashUntil=0
  this.cleanseNotice=''
  this.cleanseNoticeUntil=0
  this.cleanseFlashUntil=0
  this.backtrackNotice=''
  this.backtrackNoticeUntil=0
  this.backtrackFlashUntil=0
  this.invertedUntilDeath = false
  this.invertedUntil = 0
  this.boostedUntil = 0
  this.mamedesStunUntil = 0
  this.kickStunUntil = 0
  this.kickStunStartedAt = 0
  this.firewallMode = null
  this.firewallUntil = 0
  this.signalMotion = initialSignalMotion('normal')
  this.signalNotice = null
  this.signalNoticeUntil = 0
  this.holdSpeedBuffSuppressed = false
  this.pingEffect = resetPingUpgrades()
  this.pingNoticeMode = null
  this.pingNoticeUntil = 0
  this.collidable = false

  this.tick = () => {
    if (Date.now() > this.removeTime) {
      this.tick = () => {}
      this.render = () => {}
    }
  }

  this.render = (context:CanvasRenderingContext2D) => {
    const { sx, sy } = animate(this, PLAYER_K)

    context.drawImage(
      this.sprite,
      sx,
      sy,
      PLAYER_K.FRAME_WIDTH,
      PLAYER_K.FRAME_HEIGHT,
      this.x,
      this.y,
      PLAYER_K.FRAME_WIDTH,
      PLAYER_K.FRAME_HEIGHT
    )
  }

  playKillSound()

  if(this.myself)this.removeGamepadSupport?.()
  if (!emit) return

  emitKill({p:this.index})
}

function tick (this:Player, state:GameState) {
  this.moveTick(state)
}

function render (this:Player, context:CanvasRenderingContext2D) {
  const opacity=leoOpacity(this.spriteId,this.active,this.myself,this.leoActiveUntil,Date.now())
  if(opacity===0)return
  if(opacity===1)return renderVisible.call(this,context)
  context.save()
  try {context.globalAlpha*=opacity;renderVisible.call(this,context)}finally{context.restore()}
}

function renderVisible (this:Player, context:CanvasRenderingContext2D) {
 
  // faz o frank piscar enquanto estiver na proteção da vida extra
  if (
    Date.now() < this.invulnerableUntil &&
    Math.floor(Date.now() / 100) % 2 === 0
  ) return
  if (drawPibuwrPose(this,context)) { /* pose independente de bombas */ }
  else if (this.side === 'D') {
    if (this.holding) {
      if (this.moving) {
        const { sx, sy } = animate(this, PLAYER_DH)
        context.drawImage(this.sprite, sx, sy, PLAYER_DH.FRAME_WIDTH, PLAYER_DH.FRAME_HEIGHT, this.x, this.y, PLAYER_DH.FRAME_WIDTH, PLAYER_DH.FRAME_HEIGHT)
      }
      else {
        context.drawImage(this.sprite, PLAYER_DH.FRAME_WIDTH*4, PLAYER_DH.ROW, PLAYER_DH.FRAME_WIDTH, PLAYER_DH.FRAME_HEIGHT, this.x, this.y, PLAYER_DH.FRAME_WIDTH, PLAYER_DH.FRAME_HEIGHT)
      }
    }
    else if (this.moving) {
      const { sx, sy } = animate(this, PLAYER_D)
      context.drawImage(this.sprite, sx, sy, PLAYER_D.FRAME_WIDTH, PLAYER_D.FRAME_HEIGHT, this.x, this.y, PLAYER_D.FRAME_WIDTH, PLAYER_D.FRAME_HEIGHT)
    }
    else {
      context.drawImage(this.sprite, PLAYER_D.FRAME_WIDTH, PLAYER_D.ROW, PLAYER_D.FRAME_WIDTH, PLAYER_D.FRAME_HEIGHT, this.x, this.y, PLAYER_D.FRAME_WIDTH, PLAYER_D.FRAME_HEIGHT)
    }
  }
  else if (this.side === 'U') {
    if (this.holding) {
      if (this.moving) {
        const { sx, sy } = animate(this, PLAYER_UH)
        context.drawImage(this.sprite, sx, sy, PLAYER_UH.FRAME_WIDTH, PLAYER_UH.FRAME_HEIGHT, this.x, this.y, PLAYER_UH.FRAME_WIDTH, PLAYER_UH.FRAME_HEIGHT)
      }
      else {
        context.drawImage(this.sprite, PLAYER_UH.FRAME_WIDTH*4, PLAYER_UH.FRAME_HEIGHT, PLAYER_UH.FRAME_WIDTH, PLAYER_UH.FRAME_HEIGHT, this.x, this.y, PLAYER_UH.FRAME_WIDTH, PLAYER_UH.FRAME_HEIGHT)
      }
    }
    else if (this.moving) {
      const { sx, sy } = animate(this, PLAYER_U)
      context.drawImage(this.sprite, sx, sy, PLAYER_U.FRAME_WIDTH, PLAYER_U.FRAME_HEIGHT, this.x, this.y, PLAYER_U.FRAME_WIDTH, PLAYER_U.FRAME_HEIGHT)
    }
    else {
      context.drawImage(this.sprite, PLAYER_U.FRAME_WIDTH, PLAYER_U.FRAME_HEIGHT, PLAYER_U.FRAME_WIDTH, PLAYER_U.FRAME_HEIGHT, this.x, this.y, PLAYER_U.FRAME_WIDTH, PLAYER_U.FRAME_HEIGHT)
    }
  }
  else if (this.side === 'R') {
    if (this.holding) {
      if (this.moving) {
        const { sx, sy } = animate(this, PLAYER_RH)
        context.drawImage(this.sprite, sx, sy, PLAYER_RH.FRAME_WIDTH, PLAYER_RH.FRAME_HEIGHT, this.x, this.y, PLAYER_RH.FRAME_WIDTH, PLAYER_RH.FRAME_HEIGHT)
      }
      else {
        context.drawImage(this.sprite, PLAYER_RH.FRAME_WIDTH*4, PLAYER_RH.FRAME_HEIGHT*PLAYER_RH.ROW, PLAYER_RH.FRAME_WIDTH, PLAYER_RH.FRAME_HEIGHT, this.x, this.y, PLAYER_RH.FRAME_WIDTH, PLAYER_RH.FRAME_HEIGHT)
      }
    }
    else if (this.moving) {
      const { sx, sy } = animate(this, PLAYER_R)
      context.drawImage(this.sprite, sx, sy, PLAYER_R.FRAME_WIDTH, PLAYER_R.FRAME_HEIGHT, this.x, this.y, PLAYER_R.FRAME_WIDTH, PLAYER_R.FRAME_HEIGHT)
    }
    else {
      context.drawImage(this.sprite, PLAYER_R.FRAME_WIDTH, PLAYER_R.FRAME_HEIGHT*PLAYER_R.ROW, PLAYER_R.FRAME_WIDTH, PLAYER_R.FRAME_HEIGHT, this.x, this.y, PLAYER_R.FRAME_WIDTH, PLAYER_R.FRAME_HEIGHT)
    }
  }
  else {
    if (this.holding) {
      if (this.moving) {
        const { sx, sy } = animate(this, PLAYER_LH)
        context.drawImage(this.sprite, sx, sy, PLAYER_LH.FRAME_WIDTH, PLAYER_LH.FRAME_HEIGHT, this.x, this.y, PLAYER_LH.FRAME_WIDTH, PLAYER_LH.FRAME_HEIGHT)
      }
      else {
        context.drawImage(this.sprite, PLAYER_LH.FRAME_WIDTH*4, PLAYER_LH.FRAME_HEIGHT*PLAYER_LH.ROW, PLAYER_LH.FRAME_WIDTH, PLAYER_LH.FRAME_HEIGHT, this.x, this.y, PLAYER_LH.FRAME_WIDTH, PLAYER_LH.FRAME_HEIGHT)
      }
    }
    else if (this.moving) {
      const { sx, sy } = animate(this, PLAYER_L)
      context.drawImage(this.sprite, sx, sy, PLAYER_L.FRAME_WIDTH, PLAYER_L.FRAME_HEIGHT, this.x, this.y, PLAYER_L.FRAME_WIDTH, PLAYER_L.FRAME_HEIGHT)
    }
    else {
      context.drawImage(this.sprite, PLAYER_L.FRAME_WIDTH, PLAYER_L.FRAME_HEIGHT*PLAYER_L.ROW, PLAYER_L.FRAME_WIDTH, PLAYER_L.FRAME_HEIGHT, this.x, this.y, PLAYER_L.FRAME_WIDTH, PLAYER_L.FRAME_HEIGHT)
    }
  }

  // Visuais separados: o Chute desenha estrelinhas orbitando a cabeça
  // enquanto o Mamedes mantém o arco-íris da habilidade original.
  const now = Date.now()
  const stunVisual = stunVisualAt(now, this.mamedesStunUntil, this.kickStunUntil)
  if (stunVisual === 'dizzy') {
    drawKickDizziness(context, this.x, this.y, now - this.kickStunStartedAt)
  } else if (stunVisual === 'mamedes') {
    const pride = ['#e92737', '#ff8f1f', '#fff033', '#30c865', '#357fff', '#923bd0']
    const phase = Math.floor(now / 120) % pride.length

    context.save()
    context.globalAlpha = 0.25
    for (let index = 0; index < pride.length; index++) {
      context.fillStyle = pride[(index + phase) % pride.length]
      context.fillRect(this.x + 1, this.y + 7 + index * 3, 15, 3)
    }
    context.globalAlpha = 0.9
    context.shadowBlur = 9
    context.shadowColor = pride[phase]
    context.strokeStyle = pride[phase]
    context.lineWidth = 1.5
    context.strokeRect(this.x - 1, this.y + 6, 19, 22)
    context.restore()
  }
}