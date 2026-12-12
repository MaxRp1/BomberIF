import type { LeoStateDTO } from '#/leo'
import type { CombatUpdateDTO,CombatWallDTO } from '#/combat'
import { applyCombatUpdate,applyCombatWall,drawCombatWall,newWallVisual } from '~/game/util/combat'
import { FIELD_STAGE, FieldWarningDTO, FieldImpactDTO, FieldOvertimeDTO } from '#/field'
import { newFieldVisual, acceptFieldWarning, applyFieldImpact, drawFieldVisual } from '~/game/util/field'
import { VICTOR_SPRITE_ID, confirmedVictorFuse } from '#/victor'
import { ADRIANA_SPRITE_ID } from '#/adriana'
import type { AdrianaRotationDTO } from '#/dto'
import { useEffect, useRef, useState } from 'react'
import { LAB_INTRO_STORAGE_KEY, LabIntroMode, labIntroModeForStage, mayAnnounceRoundReady } from '#/labIntro'
import { FRANK_SPRITE_ID, OVERCLOCK_DETONATION_MULTIPLIER, STUN_COOLDOWN_MS } from '#/constants'
import { VALKENEDY_SPRITE_ID } from '#/backtracking'
import { JOSELICE_SPRITE_ID } from '#/joselice'
import { FLEX_SPRITE_ID, flexBlockDTO } from '#/flex'
import { ADRIANO_SPRITE_ID } from '#/adrianoCache'
import { RIAN_SPRITE_ID, RIAN_GC_FLASH_MS } from '#/rian'
import { AdrianoCacheShareDTO, RianGcApplyDTO, RianGcRejectDTO, RianBombRejectDTO, BacktrackApplyDTO, BacktrackOfferDTO, BacktrackRejectDTO, FlexEditApplyDTO, FlexEditRejectDTO, FlingBombDTO, FrankLifeUsedDTO, HoldBombDTO, IhmResultDTO, JoseliceCleanseApplyDTO, JoseliceCleanseRejectDTO, KickImpactDTO, KickStunDTO, KillDTO, MoveBombDTO, MoveDTO, PlaceBombDTO, RoundResultDTO, StartGameDTO, StunApplyDTO, StunShotDTO } from '#/dto'
import { BlocksFactory, applyFlexRemoval } from '~/game/entities/block'
import { applyPibuwrPrepare,applyPibuwrRelease,applyPibuwrReject,applyPibuwrStep,drawPibuwrPreview,drawPibuwrHud } from '~/game/entities/pibuwr'
import type { PibuwrPrepareDTO,PibuwrReleaseDTO,PibuwrRejectDTO,PibuwrStepDTO } from '#/pibuwr'
import { confirmBonusCollection } from '~/game/entities/bonus'
import type { BonusCollectedDTO } from '#/dto'
import { Bomb, BombFactory } from '~/game/entities/bomb'
import { EntitiesFactory } from '~/game/entities/factory'
import { StunProjectileFactory } from '~/game/entities/stunProjectile'
import { PlayersFactory } from '~/game/entities/players'
import { StageFactory } from '~/game/entities/stage'
import { GameState } from '~/game/entities/state'
import { TimerFactory } from '~/game/entities/timer'
import { playBombSound } from '~/game/sound/bomb'
import { playWinSound, stopWinSound } from '~/game/sound/win'
import { Assets } from '~/game/util/assets'
import { emitBacktrackCancel, emitBacktrackConfirm, emitReady, setGarbageEpoch, setMovementEpoch, setCombatRoom, socket } from '~/services/socket'
import { Pairing, SkillButton, Timer } from './style'
import { SlowFloorsFactory } from '~/game/entities/slowFloor'
import { renderExplosionPreview } from '~/game/util/explosionPreview'
import { renderArthurHiddenBonuses } from '~/game/util/arthurVision'
import { drawBacktrackFlash, isBacktrackDestinationSafe } from '~/game/util/backtracking'
import { drawJoseliceCleanse } from '~/game/util/joseliceVisual'
import { drawFlexEdits } from '~/game/util/flex'
import { discardArmedBombs, drawRianGarbage } from '~/game/util/rianGarbage'
import { applyAdrianoCache, CACHE_FLASH_DURATION_MS, drawAdrianoCache } from '~/game/util/adrianoCache'
import { RankingPanel, RankingToggle } from './rankingStyle'
import NetworkLatency from './networkLatency'
import { WinsUpdateDTO } from '#/dto'
import RoundResult from '~/game/components/roundResult'
import LabIntro from '~/game/components/labIntro'
import { FIELD_INTRO_STORAGE_KEY, fieldIntroModeForStage } from '#/fieldIntro'
import VirusHud from './virusHud'
import { getMutationHudPlacement } from './mutationHudLayout'
import { fillMissingLabPowerupMutations, KICK_VIRUS_STUN_MS, LAB_ONLY_MUTATED_DROPS_FOR_TESTS } from '#/virus'

const RESULT_DISPLAY_MS = 5000

interface LabIntroState {
  mode: LabIntroMode
  waiting: boolean
  field: boolean
}

// Fallback em memória caso o navegador bloqueie localStorage.
let labIntroSeenInPage = false
let fieldIntroSeenInPage = false

function hasSeenLabIntro(field=false): boolean {
  if (field?fieldIntroSeenInPage:labIntroSeenInPage) return true
  try {
    return window.localStorage.getItem(field?FIELD_INTRO_STORAGE_KEY:LAB_INTRO_STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

function rememberLabIntro(field=false): void {
  if(field)fieldIntroSeenInPage=true
  else labIntroSeenInPage = true
  try {
    window.localStorage.setItem(field?FIELD_INTRO_STORAGE_KEY:LAB_INTRO_STORAGE_KEY, '1')
  } catch {
    // Em navegação privada, a versão curta vale ao menos nesta aba.
  }
}

interface CanvasProps {
  myself : number|null
  style  : React.CSSProperties
  setShowGame : React.Dispatch<React.SetStateAction<boolean>>
  touchEnabled: boolean
  touchPortrait: boolean
}

export default function Canvas ({myself, style, setShowGame, touchEnabled, touchPortrait}:CanvasProps) {

  const canvasRef = useRef<HTMLCanvasElement>(null)
  const readyRef = useRef(0)
  const cacheEventsSeenRef = useRef<Set<number>>(new Set())
  const pickupEventsSeenRef = useRef<Set<number>>(new Set())
  const rianEpochRef = useRef(0)
  const roomIdRef = useRef('')
  const combatSeqRef=useRef(0)
  const combatWallRef=useRef(newWallVisual())
  const fieldVisualRef=useRef(newFieldVisual())
  const finishedRef = useRef(false)
  const assetsReadyRef = useRef(false)
  const introFinishedRef = useRef(true)
  const readyEmittedRef = useRef(false)
  const introModeRef = useRef<LabIntroMode|null>(null)
  const fieldIntroRef=useRef(false)
  const pibuwrStepsSeenRef=useRef(new Set<string>())
  const timeRef = useRef<{endGame:NodeJS.Timeout|undefined, gameLoop:NodeJS.Timer|undefined}>({endGame:undefined, gameLoop:undefined})
  const [context, setContext] = useState<CanvasRenderingContext2D>()
  const [state, setState] = useState<GameState>()
  const [roundResult, setRoundResult] = useState<RoundResultDTO|null>(null)
  const [labIntro, setLabIntro] = useState<LabIntroState|null>(null)
  const [victories, setVictories] = useState<number[]>([])
  const [rankingWidth, setRankingWidth] = useState(0)
  const [rankingOpen, setRankingOpen] = useState(false)
  const [skillRemaining, setSkillRemaining] = useState(0)
  const [rotationRemaining,setRotationRemaining]=useState(0)
  const [stunRemaining, setStunRemaining] = useState(0)
  const [skillActive, setSkillActive] = useState(false)
  const [backtrackStatus, setBacktrackStatus] = useState('')
  const [cleanseStatus, setCleanseStatus] = useState('')
  const [flexStatus, setFlexStatus] = useState('')
  const [rianStatus, setRianStatus] = useState('')
  const [adrianaStatus,setAdrianaStatus]=useState('')
  const [leoStatus,setLeoStatus]=useState('')
  const [skillPending,setSkillPending]=useState(false)
  const [skillHolding,setSkillHolding]=useState(false)

  // Cada cliente envia ready apenas uma vez, depois de carregar recursos
  // e concluir seu aviso. A rodada começa no evento coletivo ready.
  function maybeEmitReady() {
    if (finishedRef.current || !mayAnnounceRoundReady(
      assetsReadyRef.current, introFinishedRef.current, readyEmittedRef.current
    )) return
    readyEmittedRef.current = true
    emitReady()
  }

  function finishLabIntro() {
    if (finishedRef.current || introFinishedRef.current || !introModeRef.current) return
    if (introModeRef.current === 'full') rememberLabIntro(fieldIntroRef.current)
    introFinishedRef.current = true
    setLabIntro(current => current ? {...current, waiting:true} : null)
    maybeEmitReady()
  }

  function gameLoop () {
    try {
      tick()
      render()
    }
    catch (error) {
      console.error(error)
    }
  }

  function tick () {
    state?.entities.tick(state)
    state?.players.tick(state)
  }

function render () {
  if (!context || !canvasRef.current) return

  context.clearRect(
    0,
    0,
    canvasRef.current.width,
    canvasRef.current.height
  )

  state?.stage.render(context)
  state?.slowFloors.render(context)
  state?.blocks.render(context, state)
  renderExplosionPreview(context!, state!)
  if(state)drawPibuwrPreview(context,state)
  // Cola de Prova aparece somente no canvas do Arthur local, inclusive após o tutorial.
  if (state) renderArthurHiddenBonuses(context, state)

  if (state!.players.players.find(p => p.holding)) {
    state?.players.render(context)
    state?.entities.render(context)
  }
  else {
    state?.entities.render(context)
    state?.players.render(context)
  }
  if (state) {
    drawBacktrackFlash(context,state,Date.now())
    drawJoseliceCleanse(context,state,Date.now())
    drawFlexEdits(context,state,Date.now())
    drawAdrianoCache(context,state,Date.now())
    drawRianGarbage(context,state,Date.now())
    if(state.stage.name===FIELD_STAGE)drawFieldVisual(context,fieldVisualRef.current)
    drawPibuwrHud(context,state.players.myself)
    if(state.combatProtocol===1)drawCombatWall(context,combatWallRef.current)
    const now=Date.now()
    for(const p of state.players.players){
      if(!p.active||!p.isAdriana||now>=p.adrianaRotationUntil)continue
      context.save()
      context.fillStyle='#83eaff'
      const x=Math.round(p.x),y=Math.round(p.y)
      for(let i=0;i<5;i++){
        context.fillRect(x+6+i,y-5+i,1,1)
        context.fillRect(x+10-i,y-5+i,1,1)
      }
      context.restore()
    }
  }
}

function startGame (dto:StartGameDTO) {
  socket.off('start_game', startGame)

  roomIdRef.current = dto.roomId
  setCombatRoom(dto.state.combatProtocol===1?dto.roomId:undefined)
  combatSeqRef.current=0
  combatWallRef.current=newWallVisual()
  fieldVisualRef.current=newFieldVisual()
  cacheEventsSeenRef.current.clear()
  pickupEventsSeenRef.current.clear()
  pibuwrStepsSeenRef.current.clear()
  rianEpochRef.current=0
  setGarbageEpoch(0)
  setMovementEpoch(0)
  finishedRef.current = false
  readyRef.current = 0
  readyEmittedRef.current = false
  assetsReadyRef.current = false
  const field=dto.state.stage===FIELD_STAGE
  fieldIntroRef.current=field
  const mode=field?fieldIntroModeForStage(dto.state.stage,hasSeenLabIntro(true)):labIntroModeForStage(dto.state.stage,hasSeenLabIntro())
  introModeRef.current = mode
  introFinishedRef.current = mode === null
  setLabIntro(mode ? {mode, waiting:false, field} : null)
  setRoundResult(null)

  console.log('CLIENT STAGE:', dto.state.stage)
  console.log('CLIENT SLOW FLOORS:', dto.state.slowFloors)

  // O servidor atualizado já envia a mutação de cada Função Linear.
  // Se a versão remota ainda não tiver esse campo, os dois navegadores
  // calculam o mesmo resultado determinístico a partir da sala e posição.
  // Preencher ANTES de criar as entidades de bloco/bonus.
  fillMissingLabPowerupMutations(
    dto.state.blocks,
    dto.state.stage,
    dto.roomId,
    LAB_ONLY_MUTATED_DROPS_FOR_TESTS
  )

  setState({
    ...dto.state,
    roomId:dto.roomId,
    blocks: BlocksFactory(dto.state.blocks),
    entities: EntitiesFactory(),
    players: PlayersFactory(dto.players),
    slowFloors: SlowFloorsFactory(dto.state.slowFloors),
    stage: StageFactory({name:dto.state.stage})
  })
  setVictories(dto.players.map(p => p.wins ?? 0))
  setSkillActive(false)
  setSkillRemaining(0)
  setBacktrackStatus('')
  setCleanseStatus('')
  setFlexStatus('')
  setRianStatus('')
  setAdrianaStatus('')
  setLeoStatus('')
  setSkillPending(false)
  setSkillHolding(false)
  setRotationRemaining(0)
  setStunRemaining(0)
}

function onWinsUpdate(dto: WinsUpdateDTO) {
  setVictories(previous => {
    const updated = [...previous]

    updated[dto.p] = dto.wins

    return updated
  })
}

  function onReady () {
    if (finishedRef.current) return
    readyRef.current++
    if (!state) return
    if (readyRef.current < state.players.players.length) return
    socket.off('ready', onReady)
    setLabIntro(null)
    const timer = TimerFactory()
    timer.start()
    state.entities.add(timer)
    Assets.start()
    state.players.players.forEach(p => p.active = true)
    // Active é mutado fora do estado React; esta flag força atualizar o botão.
    setSkillActive(true)
  }

  function onMove (dto:MoveDTO) {
    if (dto.p === myself) return
    state?.players.players[dto.p].onMove(dto)
  }

  function onCombatUpdate(dto:CombatUpdateDTO){
    if(state&&!finishedRef.current)combatSeqRef.current=applyCombatUpdate(state,dto,roomIdRef.current,combatSeqRef.current)
  }
  function onCombatWall(dto:CombatWallDTO){
    if(state&&!finishedRef.current)applyCombatWall(state,combatWallRef.current,dto,roomIdRef.current)
  }
  function onPlaceBomb (dto:PlaceBombDTO) {
    if (!state||state.combatProtocol===1) return
    if (dto.p === myself) {
      // Corrige a geometria/tempo local pelo eco antes de permitir dano.
      const local=state.players.myself
      const bomb=state.entities.get(dto.i) as Bomb|undefined
      if(local&&(local.isAdriana||local.spriteId===VICTOR_SPRITE_ID)&&bomb?.armed&&!bomb.rotationConfirmed&&bomb.ownerIndex===dto.p){
        bomb.diagonal=dto.diagonal===true
        if(local.spriteId===VICTOR_SPRITE_ID){
          bomb.victorFuseMs=confirmedVictorFuse(dto.victorFuseMs)
          bomb.setDetonation()
        }
        bomb.rotationConfirmed=true
        if(bomb.rotationDetonationPending||Date.now()>=bomb.detonateTime)bomb.detonate(state)
      }
      return
    }
  
    const owner = state.players.players[dto.p]
  
    state.entities.add(BombFactory({
      axes: dto.a,
      id: dto.i,
      playerIndex: dto.p,
      reach: dto.r,
      diagonal: dto.diagonal===true,
      victorFuseMs: owner?.spriteId===VICTOR_SPRITE_ID ? confirmedVictorFuse(dto.victorFuseMs) : undefined,
      x: dto.x,
      y: dto.y,
      detonationMultiplier: owner?.hasOverclock ? OVERCLOCK_DETONATION_MULTIPLIER : 1
    }))
  
    playBombSound()
  }

  function onMoveBomb (dto:MoveBombDTO) {
    if (dto.p === myself || !state || state.combatProtocol===1) return
    const bomb = state.entities.get(dto.i) as Bomb | undefined
    // Pacotes podem chegar depois de a bomba explodir por cascata.
    if (!bomb?.armed) return
    bomb.startMove(dto.s, state, dto.k ?? 'normal', dto.p)
  }

  function onKickImpact (dto:KickImpactDTO) {
    if (!state||state.combatProtocol===1) return
    const bomb = state.entities.get(dto.i) as Bomb | undefined
    if (!bomb?.armed) return
    // O cliente que chutou já detonou localmente. Os demais replicam
    // a mesma posição final do impacto, sem depender da própria simulação.
    bomb.x = dto.x
    bomb.y = dto.y
    bomb.moving = false
    bomb.flinging = false
    bomb.detonate(state)
  }

  function onKickStun (dto:KickStunDTO) {
    if (!state || (dto.p === myself&&state.combatProtocol!==1)) return
    state.players.players[dto.p]?.applyStun(KICK_VIRUS_STUN_MS, 'dizzy')
  }

  function onHoldBomb (dto:HoldBombDTO) {
    if (dto.p === myself || !state || state.combatProtocol===1) return
    const bomb = state.entities.get(dto.i) as Bomb | undefined
    const holder = state.players.players[dto.p]
    if (!bomb?.armed || !holder) return
    holder.holding = 1
    holder.bombId = dto.i
    holder.holdMutation = dto.mutation ?? null
    bomb.setHolding(dto.p, state)
  }

  function onFlingBomb (dto:FlingBombDTO) {
    if (dto.p === myself || !state || state.combatProtocol===1) return
    const holder = state.players.players[dto.p]
    if (holder) {
      holder.holding = 0
      holder.bombId = ''
    }
    const bomb = state.entities.get(dto.i) as Bomb | undefined
    if (!bomb?.armed) return
    bomb.x = dto.x
    bomb.y = dto.y
    if (typeof dto.r === 'number' && Number.isFinite(dto.r) && dto.r >= 0) {
      bomb.reach = dto.r
    }
    bomb.startFling(dto.s)
  }

  function onNullifyBlock (dto:BonusCollectedDTO) {
    if(!state||finishedRef.current)return
    confirmBonusCollection(state,dto,roomIdRef.current,pickupEventsSeenRef.current)
  }

  // O servidor anuncia a coleta positiva APENAS uma vez; a cópia
  // não coleta o item nem gera um novo aviso (sem recursão).
  function onAdrianoCacheShare(dto:AdrianoCacheShareDTO) {
    if(!state||finishedRef.current||dto?.roomId!==roomIdRef.current||
       !Number.isSafeInteger(dto.sequence)||dto.sequence<=0||
       cacheEventsSeenRef.current.has(dto.sequence))return
    cacheEventsSeenRef.current.add(dto.sequence)
    const now=Date.now()
    for(const p of state.players.players) {
      if(!p.active||p.spriteId!==ADRIANO_SPRITE_ID||p.index===dto.collector)continue
      if(p.myself){
        applyAdrianoCache(state,dto)
      } else {
        // Apenas o brilho precisa ser replicado nas cópias remotas;
        // o efeito real é aplicado na instância proprietária.
        p.cacheFlashUntil=now+CACHE_FLASH_DURATION_MS
      }
    }
  }

  // O servidor oferece a posição histórica; o próprio cliente confere
  // blocos, bombas e rivais ANTES de autorizar a teletransposição.
  function onBacktrackOffer(dto:BacktrackOfferDTO) {
    const player=state?.players.myself
    if (!player?.isValkenedy || !player.active || !player.backtrackPending ||
        !state || finishedRef.current || !Number.isSafeInteger(dto?.token)) {
      if (dto && Number.isSafeInteger(dto.token)) emitBacktrackCancel({token:dto.token})
      return
    }
    if (!isBacktrackDestinationSafe(state,dto.x,dto.y)) {
      emitBacktrackCancel({token:dto.token})
      return
    }
    emitBacktrackConfirm({token:dto.token})
  }

  function onBacktrackReject(dto:BacktrackRejectDTO) {
    const player=state?.players.myself
    if (!player?.isValkenedy) return
    player.backtrackPending=false
    // Uma rejeição também deve destravar a movimentação imediatamente.
    player.refreshMovement()
    const now=Date.now()
    if (dto.reason==='cooldown' && typeof dto.remainingMs==='number') {
      player.skillReadyAt=now+Math.max(0,dto.remainingMs)
    }
    const messages:Record<BacktrackRejectDTO['reason'],string> = {
      cooldown:'EM RECARGA',no_history:'SEM HISTÓRICO',too_far:'LONGE DEMAIS',
      not_safe:'CAMINHO BLOQUEADO',busy:'PROCESSANDO',unavailable:'INDISPONÍVEL'
    }
    player.backtrackNotice=messages[dto.reason] || 'INDISPONÍVEL'
    player.backtrackNoticeUntil=now+1700
  }

  function onBacktrackApply(dto:BacktrackApplyDTO) {
    if (!state || finishedRef.current || dto.roomId!==roomIdRef.current) return
    if (!Number.isInteger(dto.p) || !Number.isFinite(dto.x) || !Number.isFinite(dto.y)) return
    const player=state.players.players[dto.p]
    if (!player?.isValkenedy || player.spriteId!==VALKENEDY_SPRITE_ID) return
    if (dto.p===myself) setMovementEpoch(dto.epoch)
    player.applyBacktrack(dto)
    if (dto.p===myself) {
      setSkillRemaining(Math.ceil(dto.cooldownMs/1000))
      setBacktrackStatus('RETORNO CONCLUÍDO')
    }
  }

  function onLeoState(dto:LeoStateDTO){
    if(!state||finishedRef.current||dto?.roomId!==roomIdRef.current)return
    const p=state.players.players[dto.p]
    if(!p?.isLeo||!p.active)return
    const now=Date.now()
    p.leoActiveUntil=now+Math.max(0,dto.activeMs)
    p.skillReadyAt=now+Math.max(0,dto.readyInMs)
    p.leoPendingAt=0;p.leoNotice='';p.leoNoticeUntil=0
    if(p.myself){
      setSkillPending(false);setLeoStatus('')
      setRotationRemaining(Math.ceil(dto.activeMs/1000))
      setSkillRemaining(dto.activeMs>0?0:Math.ceil(dto.readyInMs/1000))
    }
  }
  function onLeoReject(dto:LeoStateDTO){
    const p=state?.players.myself
    if(!p?.isLeo||!p.active||!dto||dto.roomId!==roomIdRef.current||dto.p!==p.index)return
    onLeoState(dto)
    p.leoNotice=dto.reason==='holding'?'SOLTE A BOMBA':dto.reason==='stunned'?'ATORDOADO':
      dto.reason==='not-ready'?'AGUARDE A RODADA':dto.reason==='cooldown'?'EM RECARGA':'INDISPONÍVEL'
    p.leoNoticeUntil=Date.now()+1500
    setLeoStatus(p.leoNotice)
  }
  function onAdrianaRotationApply(dto:AdrianaRotationDTO){
    if(!state||finishedRef.current||dto?.roomId!==roomIdRef.current)return
    const p=state.players.players[dto.p]
    if(!p?.isAdriana||p.spriteId!==ADRIANA_SPRITE_ID||!p.active)return
    const now=Date.now()
    p.adrianaRotationUntil=now+Math.max(0,dto.activeMs)
    p.skillReadyAt=now+Math.max(0,dto.readyInMs)
    p.adrianaPending=false
    p.adrianaNotice=''
    p.adrianaNoticeUntil=0
    if(dto.p===myself){
      setSkillPending(false)
      setAdrianaStatus('')
      setRotationRemaining(Math.ceil(dto.activeMs/1000))
      setSkillRemaining(0)
    }
  }
  function onAdrianaRotationReject(dto:AdrianaRotationDTO){
    const p=state?.players.myself
    if(!p?.isAdriana||!p.active||!dto||dto.roomId!==roomIdRef.current||dto.p!==p.index)return
    p.adrianaPending=false
    const now=Date.now()
    p.adrianaRotationUntil=now+Math.max(0,dto.activeMs)
    p.skillReadyAt=now+Math.max(0,dto.readyInMs)
    p.adrianaNotice=dto.reason==='stunned'?'ATORDOADO':
      dto.reason==='not-ready'?'AGUARDE A RODADA':
      dto.reason==='cooldown'?'EM RECARGA':'INDISPONÍVEL'
    p.adrianaNoticeUntil=now+1500
    setSkillPending(false)
    setAdrianaStatus(p.adrianaNotice)
  }
  // O GC do Rian descarta bombas, mas nunca produz Blast/dano.
  // A geração também impede que um pacote antigo PB recrie uma bomba
  // depois da varredura; só os PBs da nova geração serão aceitos.
  function onRianGcApply(dto:RianGcApplyDTO){
    if(!state||finishedRef.current||dto?.roomId!==roomIdRef.current||
       !Number.isInteger(dto.p)||!Number.isSafeInteger(dto.epoch)||
       dto.epoch<=rianEpochRef.current||!Array.isArray(dto.bombIds))return
    const rian=state.players.players[dto.p]
    if(!rian?.isRian||rian.spriteId!==RIAN_SPRITE_ID)return
    rianEpochRef.current=dto.epoch
    setGarbageEpoch(dto.epoch)
    if(state.combatProtocol!==1)discardArmedBombs(state)
    const now=Date.now()
    rian.rianFlashUntil=now+RIAN_GC_FLASH_MS
    rian.rianGcPending=false
    rian.rianNotice='MEMÓRIA LIMPA'
    rian.rianNoticeUntil=now+1500
    if(dto.p===myself) {
      setSkillPending(false)
      rian.skillReadyAt=now+dto.cooldownMs
      setSkillRemaining(Math.ceil(dto.cooldownMs/1000))
      setRianStatus(rian.rianNotice)
    }
  }

  function onRianGcReject(dto:RianGcRejectDTO){
    const rian=state?.players.myself
    if(!rian?.isRian||!rian.active||!dto)return
    const now=Date.now()
    rian.rianGcPending=false
    if(dto.reason==='cooldown'&&typeof dto.remainingMs==='number')
      rian.skillReadyAt=now+Math.max(0,dto.remainingMs)
    rian.rianNotice=dto.reason==='empty'?'SEM BOMBAS':
      dto.reason==='cooldown'?'EM RECARGA':
      dto.detail==='stunned'?'ATORDOADO':
      dto.detail==='not-ready'?'AGUARDE A RODADA':'INDISPONÍVEL'
    setSkillPending(false)
    rian.rianNoticeUntil=now+1500
    setRianStatus(rian.rianNotice)
  }

  function onRianBombReject(dto:RianBombRejectDTO){
    if(!state||finishedRef.current||typeof dto?.id!=='string')return
    // Uma colocação antiga ou inválida não pode ressuscitar bomba.
    if(state.combatProtocol!==1)discardArmedBombs(state,dto.id)
  }

  // Um evento do servidor é aplicado de forma idêntica em todas as
  // telas: blocos novos não têm power-up; remover um bloco original
  // revela normalmente o item que ele já escondia.
  function onFlexEditApply(dto:FlexEditApplyDTO) {
    if(!state||finishedRef.current||dto?.roomId!==roomIdRef.current||
       !Number.isInteger(dto.p)||!Number.isInteger(dto.revision)||
       !Array.isArray(dto.a)||dto.a.length!==2)return
    const [row,column]=dto.a
    if(!Number.isInteger(row)||!Number.isInteger(column)||
       row<0||row>=state.blocks.blocks.length||
       column<0||column>=state.blocks.blocks[row].length)return
    const player=state.players.players[dto.p]
    if(!player?.isFlex||player.spriteId!==FLEX_SPRITE_ID)return
    if(dto.mode==='remove') {
      applyFlexRemoval(state.blocks,[row,column],dto.revision)
    } else if(dto.mode==='place') {
      state.blocks.putBlock(flexBlockDTO(row,column,dto.revision),[row,column])
    } else return
    const now=Date.now()
    player.flexFlashUntil=now+650
    player.flexFlashAxes=[row,column]
    player.flexFlashMode=dto.mode
    player.flexPending=false
    player.flexNotice=dto.mode==='remove'?'BLOCO REMOVIDO':'BLOCO CRIADO'
    player.flexNoticeUntil=now+1100
    if(dto.p===myself){
      player.skillReadyAt=now+dto.cooldownMs
      setSkillRemaining(Math.ceil(dto.cooldownMs/1000))
      setFlexStatus(player.flexNotice)
    }
  }

  function onFlexEditReject(dto:FlexEditRejectDTO){
    const player=state?.players.myself
    if(!player?.isFlex||!player.active||!dto)return
    const now=Date.now()
    player.flexPending=false
    if(dto.reason==='cooldown'&&typeof dto.remainingMs==='number') {
      player.skillReadyAt=now+Math.max(0,dto.remainingMs)
    }
    const notices:Record<FlexEditRejectDTO['reason'],string>={
      cooldown:'EM RECARGA',
      unavailable:'INDISPONÍVEL',
      blocked:'POSIÇÃO BLOQUEADA',
      occupied:'CASA OCUPADA'
    }
    player.flexNotice=notices[dto.reason]||'INDISPONÍVEL'
    player.flexNoticeUntil=now+1500
    setFlexStatus(player.flexNotice)
  }

  // Joselice pode usar a habilidade enquanto está atordoada.
  // A cura só é aplicada depois do evento confirmado pelo servidor.
  function onJoseliceCleanseApply(dto:JoseliceCleanseApplyDTO) {
    if (!state || finishedRef.current || dto?.roomId!==roomIdRef.current ||
        !Number.isInteger(dto.p) || typeof dto.cooldownMs!=='number') return
    const player=state.players.players[dto.p]
    if (!player?.active || !player.isJoselice || player.spriteId!==JOSELICE_SPRITE_ID) return
    player.applyJoseliceCleanse(dto.cooldownMs)
    if (dto.p===myself) {
      setSkillRemaining(Math.ceil(dto.cooldownMs/1000))
      setStunRemaining(0)
      setCleanseStatus('RECURSO DEFERIDO')
    }
  }

  function onJoseliceCleanseReject(dto:JoseliceCleanseRejectDTO) {
    const player=state?.players.myself
    if (!player?.isJoselice || !player.active) return
    player.cleansePending=false
    const now=Date.now()
    if (dto.reason==='cooldown' && typeof dto.remainingMs==='number') {
      player.skillReadyAt=now+Math.max(0,dto.remainingMs)
    }
    player.cleanseNotice=dto.reason==='cooldown'?'EM RECARGA':'INDISPONÍVEL'
    player.cleanseNoticeUntil=now+1500
    setCleanseStatus(player.cleanseNotice)
  }

  // O disparo só é criado quando o servidor confirmar a habilidade.
  function onPibuwrPrepare(dto:PibuwrPrepareDTO){
    if(!state||finishedRef.current||dto?.roomId!==roomIdRef.current)return
    const player=state.players.players[dto.p]
    if(player)applyPibuwrPrepare(player,dto)
  }
  function onPibuwrRelease(dto:PibuwrReleaseDTO){
    if(!state||finishedRef.current||dto?.roomId!==roomIdRef.current)return
    const player=state.players.players[dto.p]
    if(player)applyPibuwrRelease(player,dto)
  }
  function onPibuwrReject(dto:PibuwrRejectDTO){
    if(!state||finishedRef.current||dto?.roomId!==roomIdRef.current)return
    const player=state.players.myself
    if(player)applyPibuwrReject(player,dto)
  }
  function onPibuwrStep(dto:PibuwrStepDTO){
    if(!state||finishedRef.current||dto?.roomId!==roomIdRef.current)return
    applyPibuwrStep(state,dto,pibuwrStepsSeenRef.current)
  }
  function onStunShot (dto: StunShotDTO) {
    if (!state || state.entities.has(dto.i)) return
    const shooter = state.players.players[dto.p]
    if (!shooter?.isMamedes) return

    state.entities.add(StunProjectileFactory(dto))
    if (dto.p === myself) {
      shooter.skillReadyAt = Date.now() + STUN_COOLDOWN_MS
      setSkillRemaining(Math.ceil(STUN_COOLDOWN_MS / 1000))
    }
  }

  function onStunApply (dto: StunApplyDTO) {
    if (!state) return
    const projectile = state.entities.get(dto.i)
    if (projectile) state.entities.remove(projectile)

    state.players.players[dto.p]?.applyStun()
    if (dto.p === myself) setStunRemaining(2)
  }

  // O servidor anuncia quando Frank perde a vida extra. Todas as réplicas
  // utilizam o mesmo efeito de piscar que o próprio Frank vê localmente.
  function onFrankLifeUsed(dto: FrankLifeUsedDTO) {
    if (!state || finishedRef.current || dto.roomId !== roomIdRef.current) return
    if (dto.p === myself&&state.combatProtocol!==1) return

    const frank = state.players.players[dto.p]
    if (frank?.spriteId !== FRANK_SPRITE_ID) return
    frank.consumeExtraLife()
  }

  function validFieldEvent(dto:{roomId:string}){
    return !!state&&state.stage.name===FIELD_STAGE&&!finishedRef.current&&dto?.roomId===roomIdRef.current
  }
  function onFieldWarning(dto:FieldWarningDTO){
    if(validFieldEvent(dto))acceptFieldWarning(fieldVisualRef.current,dto)
  }
  function onFieldImpact(dto:FieldImpactDTO){
    if(state&&validFieldEvent(dto)&&state.players.myself)applyFieldImpact(state,fieldVisualRef.current,dto)
  }
  function onFieldOvertime(dto:FieldOvertimeDTO){
    if(!validFieldEvent(dto))return
    const v=fieldVisualRef.current
    if(dto.level<=v.overtimeLevel)return
    v.overtimeLevel=dto.level
    v.overtimeUntil=Date.now()+3000
  }

  function onIhmResult (dto:IhmResultDTO) {
    // Para IHM do Laboratório, a morte já foi validada pelo servidor.
    // Quando a vítima é o próprio navegador, o antigo onKill a ignoraria.
    if (dto.p === myself) state?.players.myself?.kill(false)
  }

  function onKill (dto:KillDTO) {
    if (dto.p !== myself || state?.combatProtocol===1) {
      state?.players.players[dto.p]?.kill(false)
    }
    // Ninguém sai mais antecipadamente: todos aguardam o resultado do servidor.
  }

  function onRoundResult (dto: RoundResultDTO) {
    if (!state || !roomIdRef.current || dto.roomId !== roomIdRef.current) return
    if (finishedRef.current) return
    finishedRef.current = true
    fieldVisualRef.current=newFieldVisual()
    setLabIntro(null)

    // Congela a arena, os controles e o temporizador para ambos os jogadores.
    clearInterval(timeRef.current.gameLoop)
    state.players.players.forEach(player => {
      player.active = false
      player.moving = 0
    })
    setSkillActive(false)
    Assets.stop()

    clearTimeout(timeRef.current.endGame)
    stopWinSound()

    // O modo solo continua voltando rapidamente e não exibe falso vencedor.
    if (dto.outcome === 'solo') {
      timeRef.current.endGame = setTimeout(() => setShowGame(false), 750)
      return
    }

    // Todos recebem exatamente o mesmo vencedor (nome + sprite) do servidor.
    setRoundResult(dto)
    if (dto.outcome === 'victory') playWinSound(() => {})

    // A saída nunca depende da reprodução do áudio.
    timeRef.current.endGame = setTimeout(
      () => setShowGame(false),
      RESULT_DISPLAY_MS
    )
  }

  useEffect(()=>()=>setCombatRoom(undefined),[])

  useEffect(() => {
    socket.on('start_game', startGame)
    socket.on('ready', onReady)
    socket.on('mv', onMove)
    socket.on('pb', onPlaceBomb)
    socket.on('combat_update',onCombatUpdate)
    socket.on('combat_wall',onCombatWall)
    socket.on('mb', onMoveBomb)
    socket.on('kick_impact', onKickImpact)
    socket.on('kick_stun', onKickStun)
    socket.on('hb', onHoldBomb)
    socket.on('fb', onFlingBomb)
    socket.on('nb', onNullifyBlock)
    socket.on('adriano_cache_share', onAdrianoCacheShare)
    socket.on('kl', onKill)
    socket.on('ihm_result', onIhmResult)
    socket.on('field_warning', onFieldWarning)
    socket.on('field_impact', onFieldImpact)
    socket.on('field_overtime', onFieldOvertime)
    socket.on('frank_life_used', onFrankLifeUsed)
    socket.on('round_result', onRoundResult)
    socket.on('wins_update', onWinsUpdate)
    socket.on('pibuwr_prepare',onPibuwrPrepare)
    socket.on('pibuwr_release',onPibuwrRelease)
    socket.on('pibuwr_reject',onPibuwrReject)
    socket.on('pibuwr_step',onPibuwrStep)
    socket.on('stun_shot', onStunShot)
    socket.on('stun_apply', onStunApply)
    socket.on('backtrack_offer', onBacktrackOffer)
    socket.on('backtrack_reject', onBacktrackReject)
    socket.on('backtrack_apply', onBacktrackApply)
    socket.on('joselice_cleanse_apply', onJoseliceCleanseApply)
    socket.on('joselice_cleanse_reject', onJoseliceCleanseReject)
    socket.on('flex_edit_apply', onFlexEditApply)
    socket.on('flex_edit_reject', onFlexEditReject)
    socket.on('leo_state',onLeoState)
    socket.on('leo_reject',onLeoReject)
    socket.on('adriana_rotation_apply', onAdrianaRotationApply)
    socket.on('adriana_rotation_reject', onAdrianaRotationReject)
    socket.on('rian_gc_apply', onRianGcApply)
    socket.on('rian_gc_reject', onRianGcReject)
    socket.on('rian_bomb_reject', onRianBombReject)
    return () => {
      socket.off('start_game', startGame)
      socket.off('ready', onReady)
      socket.off('mv', onMove)
      socket.off('pb', onPlaceBomb)
      socket.off('combat_update',onCombatUpdate)
      socket.off('combat_wall',onCombatWall)
      socket.off('mb', onMoveBomb)
      socket.off('kick_impact', onKickImpact)
      socket.off('kick_stun', onKickStun)
      socket.off('hb', onHoldBomb)
      socket.off('fb', onFlingBomb)
      socket.off('nb', onNullifyBlock)
      socket.off('adriano_cache_share', onAdrianoCacheShare)
      socket.off('kl', onKill)
      socket.off('ihm_result', onIhmResult)
      socket.off('field_warning', onFieldWarning)
      socket.off('field_impact', onFieldImpact)
      socket.off('field_overtime', onFieldOvertime)
      socket.off('frank_life_used', onFrankLifeUsed)
      socket.off('round_result', onRoundResult)
      socket.off('wins_update', onWinsUpdate)
      socket.off('pibuwr_prepare',onPibuwrPrepare)
      socket.off('pibuwr_release',onPibuwrRelease)
      socket.off('pibuwr_reject',onPibuwrReject)
      socket.off('pibuwr_step',onPibuwrStep)
      socket.off('stun_shot', onStunShot)
      socket.off('stun_apply', onStunApply)
      socket.off('backtrack_offer', onBacktrackOffer)
      socket.off('backtrack_reject', onBacktrackReject)
      socket.off('backtrack_apply', onBacktrackApply)
      socket.off('joselice_cleanse_apply', onJoseliceCleanseApply)
      socket.off('joselice_cleanse_reject', onJoseliceCleanseReject)
      socket.off('flex_edit_apply', onFlexEditApply)
      socket.off('flex_edit_reject', onFlexEditReject)
      socket.off('leo_state',onLeoState)
      socket.off('leo_reject',onLeoReject)
      socket.off('adriana_rotation_apply', onAdrianaRotationApply)
      socket.off('adriana_rotation_reject', onAdrianaRotationReject)
      socket.off('rian_gc_apply', onRianGcApply)
      socket.off('rian_gc_reject', onRianGcReject)
      socket.off('rian_bomb_reject', onRianBombReject)
    }
  }, [state])

  useEffect(() => {
    if (typeof myself !== 'number' || !state) return
    socket.off('start_game', startGame)
    state.players.setMyself(myself)
    state.players.myself?.addInputListener(state)
    return () => {
      state.players.myself!.removeInputListener()
    }
  }, [myself, state])

  useEffect(() => {
    if (!context || typeof myself !== 'number' || !state) return
    Assets.set(state, () => {
      assetsReadyRef.current = true
      maybeEmitReady()
    })
    timeRef.current.gameLoop = setInterval(gameLoop, 1000 / 60)
    return () => {
      clearInterval(timeRef.current.gameLoop)
      clearTimeout(timeRef.current.endGame)
      stopWinSound()
      Assets.stop()
    }
  }, [context, myself, state])

  useEffect(() => {
    if (!socket || !canvasRef.current) return
    const context2d = canvasRef.current.getContext('2d')
    if (!context2d) return
    context2d.imageSmoothingEnabled = false
    setContext(context2d)
  }, [])

  // Ajusta o ranking ao espaço real disponível à esquerda do jogo.
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    function updateRankingWidth() {
      const canvasLeft = canvas!.getBoundingClientRect().left
      const available = Math.max(0, Math.floor(canvasLeft - 28))
      const nextWidth = Math.min(280, available)

      setRankingWidth(previous => previous === nextWidth ? previous : nextWidth)
    }

    updateRankingWidth()

    const observer = typeof ResizeObserver === 'undefined'
      ? null
      : new ResizeObserver(updateRankingWidth)

    observer?.observe(canvas)
    window.addEventListener('resize', updateRankingWidth)
    document.addEventListener('fullscreenchange', updateRankingWidth)

    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', updateRankingWidth)
      document.removeEventListener('fullscreenchange', updateRankingWidth)
    }
  }, [])

  // HUD de recarga compartilhado por Mamedes, Valkenedy, Joselice, Flex e Rian.
  useEffect(() => {
    if (typeof myself !== 'number' || !state) return

    const interval = setInterval(() => {
      const player = state.players.players[myself]
      if (!player?.isMamedes && !player?.isValkenedy && !player?.isJoselice && !player?.isFlex && !player?.isRian && !player?.isAdriana && !player?.isLeo) return

      // Também reflete a morte do personagem, que muta Player fora do React.
      setSkillActive(player.active)
      // Player é mutado pelo loop fora do React; publicar também as
      // transições booleanas, mesmo quando o contador continua em zero.
      setSkillPending(!!(player.backtrackPending||player.cleansePending||
        player.flexPending||player.rianGcPending||player.adrianaPending||player.leoPendingAt))
      setSkillHolding(!!((player.isValkenedy||player.isLeo)&&player.holding))

      const now = Date.now()
      const rotationLeft=player.active?Math.max(0,player.isLeo?player.leoActiveUntil-now:player.isAdriana?player.adrianaRotationUntil-now:0):0
      setRotationRemaining(Math.ceil(rotationLeft/1000))
      setSkillRemaining(rotationLeft>0?0:Math.ceil(Math.max(0, player.skillReadyAt - now) / 1000))
      setStunRemaining(Math.ceil(Math.max(0, player.stunnedUntil - now) / 1000))
      if (player.isValkenedy) setBacktrackStatus(now<player.backtrackNoticeUntil?player.backtrackNotice:'')
      if (player.isJoselice) setCleanseStatus(now<player.cleanseNoticeUntil?player.cleanseNotice:'')
      if (player.isFlex) setFlexStatus(now<player.flexNoticeUntil?player.flexNotice:'')
      if (player.isRian) setRianStatus(now<player.rianNoticeUntil?player.rianNotice:'')
      if (player.isLeo) setLeoStatus(now<player.leoNoticeUntil?player.leoNotice:'')
      if (player.isAdriana) setAdrianaStatus(now<player.adrianaNoticeUntil?player.adrianaNotice:'')
    }, 150)

    return () => clearInterval(interval)
  }, [myself, state])

  const localPlayer = typeof myself === 'number' ? state?.players.players[myself] : undefined
  const compactRanking = rankingWidth < 215
  const mutationHudPlacement = getMutationHudPlacement()

  const ranking = (state?.players.players ?? [])
  .map((player, index) => ({
    index,
    nick: player.nick,
    wins: victories[index] ?? 0
  }))
  .sort((a, b) =>
    b.wins - a.wins || a.index - b.index
  )

  return (
    <>
    {!state && <Pairing>Pairing</Pairing>}

{compactRanking && (
      <RankingToggle
        type="button"
        onClick={() => setRankingOpen(open => !open)}
        aria-expanded={rankingOpen}
        aria-label={rankingOpen ? 'Fechar ranking' : 'Abrir ranking'}
      >
        {rankingOpen ? '✕ Fechar' : '🏆 Ranking'}
      </RankingToggle>
    )}

<RankingPanel
  className={compactRanking ? (rankingOpen ? 'ranking-popup' : 'ranking-hidden') : ''}
  style={compactRanking ? undefined : { width: rankingWidth }}
>
  <div className="ranking-heading">
    <div className="ranking-title">
      🏆 RANKING DA SALA
      <span className="ranking-subtitle">
        Vitórias nesta sessão
      </span>
      <NetworkLatency/>
    </div>

    <span className="ranking-count">
      {ranking.length}/4
    </span>
  </div>

  {ranking.map((player, position) => {
    const isLeader =
      position === 0 &&
      player.wins > 0 &&
      (
        ranking.length === 1 ||
        player.wins > ranking[1].wins
      )

    const isMe = player.index === myself

    return (
      <div
        key={player.index}
        className={[
          'ranking-row',
          isLeader ? 'ranking-leader' : '',
          isMe ? 'ranking-me' : ''
        ].join(' ')}
      >
        <span className="ranking-pos">
          {isLeader ? '👑' : `${position + 1}º`}
        </span>

        <div className="ranking-person">
          <span
           className="ranking-name"
           title={player.nick ?? 'Jogador'}
          >
           {player.nick ?? 'Jogador'}
         </span>

          {isMe && (
            <span className="ranking-you">
              VOCÊ
            </span>
          )}
        </div>

        <span className="ranking-wins">
          {player.wins}
          <small>VIT.</small>
        </span>
      </div>
    )
  })}
</RankingPanel>

    {(localPlayer?.isMamedes || localPlayer?.isValkenedy || localPlayer?.isJoselice || localPlayer?.isFlex || localPlayer?.isRian || localPlayer?.isAdriana || localPlayer?.isLeo) && (
      <SkillButton
        type="button"
        $touch={touchEnabled}
        $portrait={touchPortrait}
        disabled={!skillActive || !localPlayer.active || skillRemaining > 0 ||
          (stunRemaining > 0 && !localPlayer.isJoselice) ||
          skillPending || skillHolding ||
          ((localPlayer.isAdriana||localPlayer.isLeo) && rotationRemaining>0)}
        onClick={() => {
          localPlayer.useCharacterSkill(state)
          setSkillPending(!!(localPlayer.backtrackPending||localPlayer.cleansePending||
            localPlayer.flexPending||localPlayer.rianGcPending||localPlayer.adrianaPending||localPlayer.leoPendingAt))
          if(localPlayer.isLeo)setLeoStatus(localPlayer.leoNotice)
          if(localPlayer.isAdriana)setAdrianaStatus(localPlayer.adrianaNotice)
          if(localPlayer.isRian)setRianStatus(localPlayer.rianNotice)
        }}
        title={localPlayer.isLeo?'Guia Anônima: invisível por até 10s; colocar bomba encerra; 30s de recarga (E ou LB/L1)':localPlayer.isAdriana
          ? 'Rotação de Base: bombas diagonais por 8s, depois 15s de recarga (E ou LB/L1)'
          : localPlayer.isRian
          ? 'Garbage Collector: elimina TODAS as bombas ativas sem explosão; 25s de recarga (E ou LB/L1)'
          : localPlayer.isFlex
          ? 'Editar terreno: remover bloco destrutível ou criar em casa vazia à frente; 15s (E ou LB/L1)'
          : localPlayer.isJoselice
          ? 'Recurso Deferido: remove todas as penalidades, inclusive stun; recarga de 15s (E ou LB/L1)'
          : localPlayer.isValkenedy
            ? 'Backtracking de Valkenedy: retorna até 3s, recarga de 20s (E ou LB/L1)'
            : 'Habilidade de Mamedes: E no teclado ou LB/L1 no controle'}
        aria-label={localPlayer.isLeo?(rotationRemaining>0?'Guia Anônima ativa: '+rotationRemaining+' segundos':skillRemaining>0?'Guia Anônima: '+skillRemaining+' segundos de recarga':'Ativar Guia Anônima'):localPlayer.isAdriana
          ? (rotationRemaining>0 ? 'Rotação ativa: '+rotationRemaining+' segundos' : skillRemaining>0 ? 'Rotação de Base: '+skillRemaining+' segundos de recarga' : 'Ativar Rotação de Base')
          : skillRemaining > 0
          ? (localPlayer.isRian?'Garbage Collector':localPlayer.isFlex?'Editar Terreno':localPlayer.isJoselice?'Recurso Deferido':localPlayer.isValkenedy?'Backtracking':'Raio') +
            ': ' + skillRemaining + ' segundos de recarga'
          : localPlayer.isRian ? 'Rian: apagar todas as bombas armadas do mapa' :
            localPlayer.isFlex ? 'Flex: criar ou remover bloco à frente' :
            localPlayer.isJoselice ? 'Remover todas as penalidades da Joselice' :
            localPlayer.isValkenedy ? 'Ativar Backtracking de Valkenedy' : 'Disparar raio de stun do Mamedes'}
      >
        <strong>{localPlayer.isLeo?'▣ GUIA ANÔNIMA':localPlayer.isAdriana?'↗ ROTACIONAR':localPlayer.isRian?'▤ LIMPAR':localPlayer.isFlex?'▣ EDITAR':localPlayer.isJoselice?'✓ DEFERIR':localPlayer.isValkenedy?'↶ VOLTAR 3s':'🌈 RAIO'}</strong>
        <span>{localPlayer.isLeo&&rotationRemaining>0?'INVISÍVEL '+rotationRemaining+'s':localPlayer.isAdriana && rotationRemaining>0 ? 'ATIVO '+rotationRemaining+'s' :
          skillRemaining > 0 ? skillRemaining + 's' :
          localPlayer.isLeo && skillPending ? 'ATIVANDO' :
          localPlayer.isLeo && leoStatus ? leoStatus :
          localPlayer.isAdriana && skillPending ? 'ATIVANDO' :
          localPlayer.isAdriana && adrianaStatus ? adrianaStatus :
          localPlayer.isRian && skillPending ? 'VARRENDO' :
          localPlayer.isRian && rianStatus ? rianStatus :
          localPlayer.isFlex && skillPending ? 'EDITANDO' :
          localPlayer.isFlex && flexStatus ? flexStatus :
          localPlayer.isJoselice && skillPending ? 'ANALISANDO' :
          localPlayer.isJoselice && cleanseStatus ? cleanseStatus :
          localPlayer.isJoselice && stunRemaining > 0 ? 'E · CURAR STUN' :
          stunRemaining > 0 ? 'ATORDOADO' :
          localPlayer.isValkenedy && skillPending ? 'PROCESSANDO' :
          localPlayer.isValkenedy && backtrackStatus ? backtrackStatus : 'E · LB/L1'}</span>
      </SkillButton>
    )}
    <VirusHud player={localPlayer} stage={state?.stage.name} placement={mutationHudPlacement} />
    {labIntro && <LabIntro mode={labIntro.mode} waiting={labIntro.waiting} field={labIntro.field} onContinue={finishLabIntro} />}
    <Timer id='timer' />
    <canvas ref={canvasRef} width={240} height={208} style={style} />
    {roundResult && <RoundResult result={roundResult} myself={myself} />}
    </>
  )

}