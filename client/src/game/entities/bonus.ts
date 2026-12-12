import { TILE_SIZE } from '#/constants'
import type { BonusCollectedDTO } from '#/dto'
import { LinearMutation, firewallPickupMode, isMutatedBonus } from '#/virus'
import { applyLinearPickup, holdPickupMutation, kickPickupMutation, LABORATORY_STAGE, LINEAR_NOTICE_DURATION_MS } from '#/virus'
import { PassFactory } from '~/game/entities/pass'
import { GameState } from '~/game/entities/state'
import { playBonusSound } from '~/game/sound/bonus'
import { Assets } from '~/game/util/assets'
import { isCollidingForced } from '~/game/util/collision'
import { emitMove, emitNullifyBlock } from '~/services/socket'

interface BonusProps {
  axes  : [number, number]
  bonus : keyof typeof BONUS
  mutation ?: LinearMutation
  revision?: number
  x     : number
  y     : number
}

export interface Bonus {
  axes  : [number, number]
  bonus : keyof typeof BONUS
  t     : 'B'
  x     : number
  y     : number
  revision: number
  collect: (state:GameState) => void
  tick   : (state:GameState) => void
  render : (context:CanvasRenderingContext2D) => void
}

type BonusEffect = Omit<Bonus,'revision'|'tick'>

const BONUS = {
  1:BombBonus,
  2:BlastBonus,
  3:HoldBonus,
  4:KickBonus,
  5:SpeedBonus,
  6:SlowBonus,
  7:PassBonus,
  8:InvertBonus,
  9:KillBonus
}

/* {
  "$GMObject":"",
  "%Name":"obj_powerup",
  "eventList":[
    {"$GMEvent":"","%Name":"","collisionObjectId":null,"eventNum":0,"eventType":0,"isDnD":false,"name":"","resourceType":"GMEvent","resourceVersion":"2.0",},
    {"$GMEvent":"","%Name":"","collisionObjectId":{"name":"obj_player","path":"objects/obj_player/obj_player.yy",},"eventNum":0,"eventType":4,"isDnD":false,"name":"","resourceType":"GMEvent","resourceVersion":"2.0",},
    {"$GMEvent":"","%Name":"","collisionObjectId":{"name":"obj_bomb","path":"objects/obj_bomb/obj_bomb.yy",},"eventNum":0,"eventType":4,"isDnD":false,"name":"","resourceType":"GMEvent","resourceVersion":"2.0",},
    {"$GMEvent":"","%Name":"","collisionObjectId":{"name":"obj_explosao","path":"objects/obj_explosao/obj_explosao.yy",},"eventNum":0,"eventType":4,"isDnD":false,"name":"","resourceType":"GMEvent","resourceVersion":"2.0",},
  ],
  "managed":true,
  "name":"obj_powerup",
  "overriddenProperties":[],
  "parent":{
    "name":"powerup",
    "path":"folders/Objects/powerup.yy",
  },
  "parentObjectId":null,
  "persistent":false,
  "physicsAngularDamping":0.1,
  "physicsDensity":0.5,
  "physicsFriction":0.2,
  "physicsGroup":1,
  "physicsKinematic":false,
  "physicsLinearDamping":0.1,
  "physicsObject":false,
  "physicsRestitution":0.1,
  "physicsSensor":false,
  "physicsShape":1,
  "physicsShapePoints":[],
  "physicsStartAwake":true,
  "properties":[],
  "resourceType":"GMObject",
  "resourceVersion":"2.0",
  "solid":false,
  "spriteId":{
    "name":"spr_powerup",
    "path":"sprites/spr_powerup/spr_powerup.yy",
  },
  "spriteMaskId":null,
  "visible":true,
} antiga lógica de criação de powrups/bonus */





export function BonusFactory (props:BonusProps) : Bonus {
  const effect=BONUS[props.bonus](props)
  let lastRequest=-Infinity
  const item:Bonus={
    ...effect,revision:props.revision??0,
    tick:(state:GameState)=>{
      const player=state.players.myself
      const now=Date.now()
      if(!player?.active||now<player.stunnedUntil||
         now-lastRequest<200||!isCollidingForced(player,item))return
      lastRequest=now
      // Socket.IO mantém a ordem: atualizar a posição REAL usada na
      // colisão antes de pedir a coleta, sem conceder nada localmente.
      emitMove({h:player.holding,m:player.moving,p:player.index,
        s:player.side,x:player.x,y:player.y,v:player.speedMultiplier})
      emitNullifyBlock({a:item.axes,revision:item.revision})
    }
  }
  return item
}

function BombBonus (props:BonusProps) : BonusEffect {
  const bomb:BonusEffect = {
    axes : props.axes,
    bonus: props.bonus,
    t    : 'B',
    x    : props.x,
    y    : props.y,
    collect: (state:GameState) => {
      const player=state.players.myself!
      if(player.pibuwr)player.pibuwr.capacity++
      player.bombs++
    },
    render: (context:CanvasRenderingContext2D) => {
      context.drawImage(Assets.bombSprite, 0, 0, TILE_SIZE, TILE_SIZE, bomb.x, bomb.y, TILE_SIZE, TILE_SIZE)
    }
  }
  return bomb
}

function BlastBonus (props:BonusProps) : BonusEffect {
  const blast:BonusEffect = {
    axes : props.axes,
    bonus: props.bonus,
    t    : 'B',
    x    : props.x,
    y    : props.y,
    collect: (state:GameState) => {
      const player = state.players.myself!
      const now = Date.now()
      const next = applyLinearPickup({
        baseReach: player.bombReach,
        virusUntil: player.linearVirusUntil
      }, state.stage.name, props.mutation, now)

      player.bombReach = next.baseReach
      player.linearVirusUntil = next.virusUntil

      // O item normal dá apenas +1, sem acionar aviso de mutação.
      // O sorteio da polaridade de um item mutado só aparece após a coleta.
      if (state.stage.name === LABORATORY_STAGE && isMutatedBonus(props.mutation)) {
        player.linearNotice = props.mutation === 'buff' ? 'buff' : 'virus'
        player.linearNoticeUntil = now + LINEAR_NOTICE_DURATION_MS
      } else {
        player.linearNotice = null
        player.linearNoticeUntil = 0
      }
    },
    render: (context:CanvasRenderingContext2D) => {
      renderBonusSprite(context, props, 0)
    }
  }
  return blast
}

function HoldBonus (props:BonusProps) : BonusEffect {
  const hold:BonusEffect = {
    axes : props.axes,
    bonus: props.bonus,
    t    : 'B',
    x    : props.x,
    y    : props.y,
    collect: (state:GameState) => {
      const player = state.players.myself!
      if(player.pibuwr)return // Troca de Dados nunca altera o guitarrista, inclusive mutações.
      player.hold = true
      // Uma nova coleta de Troca de Dados restabelece seu próprio buff
      // de velocidade caso o vírus Download Limitado o tenha apagado.
      player.holdSpeedBuffSuppressed = false
      player.holdMutation = holdPickupMutation(state.stage.name, props.mutation)
      if (player.holdMutation === 'buff' || player.holdMutation === 'virus') {
        player.holdNotice = player.holdMutation
        player.holdNoticeUntil = Date.now() + LINEAR_NOTICE_DURATION_MS
      } else {
        player.holdNotice = null
        player.holdNoticeUntil = 0
      }
    },
    render: (context:CanvasRenderingContext2D) => {
      renderBonusSprite(context, props, 16)
    }
  }
  return hold
}

function KickBonus (props:BonusProps) : BonusEffect {
  const kick:BonusEffect = {
    axes : props.axes,
    bonus: props.bonus,
    t    : 'B',
    x    : props.x,
    y    : props.y,
    collect: (state:GameState) => {
      const player = state.players.myself!
      player.kick = true
      player.kickMutation = kickPickupMutation(state.stage.name, props.mutation)
      player.kickNotice = isMutatedBonus(player.kickMutation)
        ? (player.kickMutation === 'buff' ? 'buff' : 'virus')
        : null
      player.kickNoticeUntil = player.kickNotice
        ? Date.now() + LINEAR_NOTICE_DURATION_MS : 0
    },
    render: (context:CanvasRenderingContext2D) => {
      renderBonusSprite(context, props, 32)
    }
  }
  return kick
}

function SpeedBonus (props:BonusProps) : BonusEffect {
  const speed:BonusEffect = {
    axes : props.axes,
    bonus: props.bonus,
    t    : 'B',
    x    : props.x,
    y    : props.y,
    collect: (state:GameState) => {
      state.players.myself!.applyPingBonus(state.stage.name, props.mutation)
    },
    render: (context:CanvasRenderingContext2D) => {
      renderBonusSprite(context, props, 48)
    }
  }
  return speed
}

function SlowBonus (props:BonusProps) : BonusEffect {
  const slow:BonusEffect = {
    axes : props.axes,
    bonus: props.bonus,
    t    : 'B',
    x    : props.x,
    y    : props.y,
    collect: (state:GameState) => {
      state.players.myself!.applySignalBonus(state.stage.name, props.mutation)
    },
    render: (context:CanvasRenderingContext2D) => {
      renderBonusSprite(context, props, 64)
    }
  }
  return slow
}

function PassBonus (props:BonusProps) : BonusEffect {
  const pass:BonusEffect = {
    axes : props.axes,
    bonus: props.bonus,
    t    : 'B',
    x    : props.x,
    y    : props.y,
    collect: (state:GameState) => {
      state.entities.add(PassFactory({
        state,
        mode: firewallPickupMode(state.stage.name, props.mutation)
      }))
    },
    render: (context:CanvasRenderingContext2D) => {
      renderBonusSprite(context, props, 80)
    }
  }
  return pass
}

function InvertBonus (props:BonusProps) : BonusEffect {
  const invert:BonusEffect = {
    axes : props.axes,
    bonus: props.bonus,
    t    : 'B',
    x    : props.x,
    y    : props.y,
    collect: (state:GameState) => {
      // Normal: inversão por 10s.
      // Buff: inversão por 10s +50% de velocidade.
      // Vírus: inversão permanente até morrer.
      state.players.myself!.applyGraphBonus(state.stage.name, props.mutation)
    },
    render: (context:CanvasRenderingContext2D) => {
      renderBonusSprite(context, props, 96)
    }
  }
  return invert
}

function KillBonus (props:BonusProps) : BonusEffect {
  const kill:BonusEffect = {
    axes : props.axes,
    bonus: props.bonus,
    t    : 'B',
    x    : props.x,
    y    : props.y,
    collect: (state:GameState) => {
      // No Lab, o servidor resolve o IHM junto da coleta confirmada.
      // Campo e Refeitório mantêm a morte imediata original.
      if (state.combatProtocol!==1&&state.stage.name !== LABORATORY_STAGE) state.players.myself!.kill(true)
    },
    render: (context:CanvasRenderingContext2D) => {
      renderBonusSprite(context, props, 112)
    }
  }
  return kill
}

// O sprite alterado indica um item MUTADO, sem revelar buff ou debuff.
// Os dois resultados usam o MESMO desenho roxo com glitch; a polaridade
// permanece desconhecida até a coleta. Itens normais mantêm o sprite original.
function renderBonusSprite (
  context:CanvasRenderingContext2D,
  props:BonusProps,
  spriteY:number
) {
  const { x, y, mutation } = props

  if (!isMutatedBonus(mutation)) {
    context.drawImage(Assets.bonusSprite, 0, spriteY, TILE_SIZE, TILE_SIZE, x, y, TILE_SIZE, TILE_SIZE)
    return
  }

  context.save()
  // Descoloração e tom roxo: mantém a silhueta e os pixels do sprite original.
  context.filter = 'grayscale(1) sepia(1) hue-rotate(225deg) saturate(5) contrast(1.4)'
  context.drawImage(Assets.bonusSprite, 0, spriteY, TILE_SIZE, TILE_SIZE, x, y, TILE_SIZE, TILE_SIZE)
  context.filter = 'none'

  // Glitches em pixels para diferenciar o vírus até em sprites claros.
  context.fillStyle = '#fc39bb'
  context.fillRect(x, y, 4, 2)
  context.fillRect(x + TILE_SIZE - 3, y + 7, 3, 2)
  context.fillStyle = '#9bff59'
  context.fillRect(x + TILE_SIZE - 4, y, 4, 2)
  context.fillRect(x, y + TILE_SIZE - 3, 3, 2)
  context.restore()
}

// O benefício usa a informação confirmada pelo servidor, mesmo se
// a animação de revelação do item estiver atrasada neste navegador.
export function applyConfirmedBonus(state:GameState,dto:BonusCollectedDTO):void {
  const player=state.players.myself
  if(!player?.active||player.index!==dto.p||!BONUS[dto.b])return
  const [row,column]=dto.a
  BONUS[dto.b]({axes:dto.a,bonus:dto.b,mutation:dto.mutation,
    revision:dto.revision,x:(column+1)*TILE_SIZE,y:(row+1)*TILE_SIZE}).collect(state)
  playBonusSound(dto.b)
}

// Compartilhado pelo handler de rede e pelos testes do cliente.
export function confirmBonusCollection(state:GameState,dto:BonusCollectedDTO,
  roomId:string,seen:Set<number>):boolean {
  if(dto?.roomId!==roomId||!Number.isSafeInteger(dto.sequence)||dto.sequence<=0||
     seen.has(dto.sequence)||!Array.isArray(dto.a)||dto.a.length!==2||
     !dto.a.every(Number.isInteger)||!Number.isSafeInteger(dto.revision)||
     dto.revision<0||!Number.isInteger(dto.b)||!BONUS[dto.b])return false
  const [row,column]=dto.a
  const cells=state.blocks.blocks[row]
  if(!cells||column<0||column>=cells.length)return false
  seen.add(dto.sequence)
  const cell=cells[column]
  // Não usar destroyBlock(): se o bloco ainda estiver animando,
  // essa função REVELARIA o bônus em vez de consumir o item.
  // A revisão protege uma edição de terreno posterior do Flex.
  if((cell?.t==='B'&&cell.revision===dto.revision)||
     (cell?.t==='D'&&(cell.flexVersion??0)===dto.revision))cells[column]=null
  applyConfirmedBonus(state,dto)
  return true
}
