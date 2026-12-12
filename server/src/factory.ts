import { resetLeo } from '~/leo'
import { lobbyHost, resolveMapChoice, validMapChoice } from '#/mapSelection'
import type { MapChoice } from '#/mapSelection'
import { initializeFieldRound } from '~/field'
import { Server } from 'socket.io'
import { assignLabPowerupMutations, canDropLabPowerup, LAB_ONLY_MUTATED_DROPS_FOR_TESTS } from '#/virus'
import { BLASTS, BOMBS, BONUS, BONUSES, INITIAL_POSITION, SPRITES } from '#/constants'
import {
  BlockDTO,
  GameStateDTO,
  LobbyDTO,
  SlowFloorDTO,
  StartGameDTO
} from '#/dto'
import { Socket } from '~/extends'
import { beginRankingRound } from '~/ranking'
import { initializeBacktrackingForSocket } from '~/backtracking'
import { initializeFlexBoard } from '~/flex'
import { initializeRianRound } from '~/rian'
import { initializePibuwrRound } from '~/pibuwr'

const CAFETERIA_STAGE = 2
const SLOW_FLOOR_COUNT = 12

// Estabelece os jogadores e o estado inicial do jogo
export function startGameFactory (
  io: Server,
  roomId: string,
  mapChoice:MapChoice=null
): StartGameDTO | null {

  // Obtém os jogadores conectados à sala
  const room = io.sockets.adapter.rooms.get(roomId)

  if (!room) return null

  const players: StartGameDTO['players'] = []
  const playerIds: string[] = []

  for (const socketId of room) {
    const p: Socket | undefined = io.sockets.sockets.get(socketId)

    if (!p) continue

    // Registra o jogador no sistema de ranking
    playerIds.push(socketId)

    // O servidor sempre decide o sprite efetivo; null mantém o modo aleatório.
    const selected = p.data.selectedSprite
    const sprite = typeof selected === 'number' && Number.isInteger(selected) && selected >= 0 && selected < SPRITES
      ? selected
      : Math.floor(Math.random() * SPRITES)
    const size = players.push({
      nick: p.data.nick,
      sprite,
      wins: p.data.wins ?? 0
    })

    const index = size - 1

    // Os parâmetros de combate do Mamedes vivem apenas durante a rodada.
    p.data.index = index
    p.data.spriteId = sprite
    p.data.playerX = INITIAL_POSITION[index][0]
    p.data.playerY = INITIAL_POSITION[index][1]
    p.data.alive = true
    p.data.frankLifeUsed = false
    p.data.skillReadyAt = 0
    p.data.joseliceSkillReadyAt = 0
    p.data.flexSkillReadyAt = 0
    p.data.rianGcReadyAt = 0
    p.data.adrianaRotationUntil = 0
    p.data.adrianaReadyAt = 0
    resetLeo(p)
    p.data.flexFacing = 'D'
    p.data.stunnedUntil = 0
    p.data.pendingKickImpacts = new Set<string>()
    p.emit('myself', index)
  }

  if (!players.length) return null

  // Cria o estado inicial da partida
  const state = stateFactory(mapChoice)

  // Copia o mapa da rodada para validar todas as alterações de Flex.
  initializeFlexBoard(roomId,state)
  initializeRianRound(roomId)

  // Cada rodada limpa a geração, recarga e posições históricas de Valkenedy.
  const historyStartedAt=Date.now()
  for (const socketId of playerIds) {
    const player=io.sockets.sockets.get(socketId) as Socket|undefined
    if (player) {
      player.data.gameStage=state.stage
      initializeBacktrackingForSocket(player,state,historyStartedAt)
    }
  }

  // Inicializa o acompanhamento de vitórias da rodada
  beginRankingRound(roomId, playerIds, state)
  initializePibuwrRound(roomId,playerIds.map(id=>io.sockets.sockets.get(id) as Socket|undefined).filter((p):p is Socket=>!!p))
  initializeFieldRound(roomId,state.stage,playerIds)

  return { roomId, players, state }
}

// atualiza a lista de jogadores na lobby
export function updateLobbyFactory (io : Server, lobbyId : string) : LobbyDTO|null {
  const lobby = io.sockets.adapter.rooms.get(lobbyId)
  if (!lobby) return null
  const players:LobbyDTO['players'] = []
  for (const socketId of lobby) {
    const p:Socket|undefined = io.sockets.sockets.get(socketId)
    if (!p || !p.connected || p.data.lobbyId!==lobbyId) continue
    players.push({
      nick: p.data.nick,
      socketId: p.id,
      wins: p.data.wins ?? 0,
      selectedSprite: p.data.selectedSprite ?? null,
      ready: p.data.isReady === true
    })
  }
  if (players.length) {
    // A ordem de entrada do Set do adaptador Socket.IO define o ADM.
    const hostId=lobbyHost(players)
    const host=hostId?io.sockets.sockets.get(hostId) as Socket|undefined:undefined
    const canChoose=players.every(p=>p.ready)&&players.every(p=>
      (io.sockets.sockets.get(p.socketId) as Socket|undefined)?.data.isPairing!==true)
    if(!canChoose){
      for(const p of players){
        const peer=io.sockets.sockets.get(p.socketId) as Socket|undefined
        if(peer)peer.data.mapPreview=null
      }
    }
    const stage=host?.data.mapPreview
    return {lobbyId,players,hostId,mapSelection:canChoose?{stage:validMapChoice(stage)?stage:null}:null}
  }
  return null
}

function slowFloorsFactory (
  blocks:(BlockDTO|null)[][]
) : SlowFloorDTO[] {
  const available:SlowFloorDTO[] = []

  const protectedSpawnAreas = new Set([
    '0,0', '0,1', '1,0',
    '0,11', '0,12', '1,12',
    '9,0', '10,0', '10,1',
    '9,12', '10,11', '10,12'
  ])

  for (let row = 0; row < blocks.length; row++) {
    for (let column = 0; column < blocks[row].length; column++) {
      if (blocks[row][column] !== null) continue

      const key = `${row},${column}`

      if (protectedSpawnAreas.has(key)) continue

      available.push({
        axes: [row, column]
      })
    }
  }

  for (let i = available.length - 1; i > 0; i--) {
    const randomIndex = Math.floor(
      Math.random() * (i + 1)
    )

    const temporary = available[i]

    available[i] = available[randomIndex]
    available[randomIndex] = temporary
  }

  return available.slice(0, SLOW_FLOOR_COUNT)
}

// estabelece o estado inicial do jogo
function stateFactory (mapChoice:MapChoice=null) : GameStateDTO {
  // Seleção fixa do ADM ou sorteio entre Campo (0), Laboratório (1) e Refeitório (2).
  // As mutações continuam restritas ao Laboratório.
  const stage=resolveMapChoice(mapChoice)
  const blocks = bonusFactory(blocksFactory(), stage)

  const blast = Math.floor(Math.random() * BLASTS)
  const bomb = Math.floor(Math.random() * BOMBS)
  const bonus = Math.floor(Math.random() * BONUS)

  // Modo normal: 50% dos itens elegíveis permanecem normais,
  // 25% recebem buff e 25% vírus, somente no Laboratório.
  assignLabPowerupMutations(blocks, stage, Math.random, LAB_ONLY_MUTATED_DROPS_FOR_TESTS)

  const slowFloors =
    stage === CAFETERIA_STAGE
      ? slowFloorsFactory(blocks)
      : []

  console.log('STAGE:', stage)
  console.log('SLOW FLOORS:', slowFloors)

  return {
    blast,
    blocks,
    bomb,
    bonus,
    stage,
    slowFloors
  }
}

// posição dos blocos destrutíveis aleatória
function blocksFactory () : (BlockDTO|null)[][] {
  const removal = [3,2,3,2,3,2,3,2,3,2,3]
  const blocks:(BlockDTO|null)[][] = [
    [null, null, {t:'D',x:48,y:16}, {t:'D',x:64,y:16}, {t:'D',x:80,y:16}, {t:'D',x:96,y:16}, {t:'D',x:112,y:16}, {t:'D',x:128,y:16}, {t:'D',x:144,y:16}, {t:'D',x:160,y:16}, {t:'D',x:176,y:16}, null, null],
    [null, {t:'I',x:32,y:32}, {t:'D',x:48,y:32}, {t:'I',x:64,y:32}, {t:'D',x:80,y:32}, {t:'I',x:96,y:32}, {t:'D',x:112,y:32}, {t:'I',x:128,y:32}, {t:'D',x:144,y:32}, {t:'I',x:160,y:32}, {t:'D',x:176,y:32}, {t:'I',x:192,y:32}, null],
    [{t:'D',x:16,y:48}, {t:'D',x:32,y:48}, {t:'D',x:48,y:48}, {t:'D',x:64,y:48}, {t:'D',x:80,y:48}, {t:'D',x:96,y:48}, {t:'D',x:112,y:48}, {t:'D',x:128,y:48}, {t:'D',x:144,y:48}, {t:'D',x:160,y:48}, {t:'D',x:176,y:48}, {t:'D',x:192,y:48}, {t:'D',x:208,y:48}],
    [{t:'D',x:16,y:64}, {t:'I',x:32,y:64}, {t:'D',x:48,y:64}, {t:'I',x:64,y:64}, {t:'D',x:80,y:64}, {t:'I',x:96,y:64}, {t:'D',x:112,y:64}, {t:'I',x:128,y:64}, {t:'D',x:144,y:64}, {t:'I',x:160,y:64}, {t:'D',x:176,y:64}, {t:'I',x:192,y:64}, {t:'D',x:208,y:64}],
    [{t:'D',x:16,y:80}, {t:'D',x:32,y:80}, {t:'D',x:48,y:80}, {t:'D',x:64,y:80}, {t:'D',x:80,y:80}, {t:'D',x:96,y:80}, {t:'D',x:112,y:80}, {t:'D',x:128,y:80}, {t:'D',x:144,y:80}, {t:'D',x:160,y:80}, {t:'D',x:176,y:80}, {t:'D',x:192,y:80}, {t:'D',x:208,y:80}],
    [{t:'D',x:16,y:96}, {t:'I',x:32,y:96}, {t:'D',x:48,y:96}, {t:'I',x:64,y:96}, {t:'D',x:80,y:96}, {t:'I',x:96,y:96}, {t:'D',x:112,y:96}, {t:'I',x:128,y:96}, {t:'D',x:144,y:96}, {t:'I',x:160,y:96}, {t:'D',x:176,y:96}, {t:'I',x:192,y:96}, {t:'D',x:208,y:96}],
    [{t:'D',x:16,y:112}, {t:'D',x:32,y:112}, {t:'D',x:48,y:112}, {t:'D',x:64,y:112}, {t:'D',x:80,y:112}, {t:'D',x:96,y:112}, {t:'D',x:112,y:112}, {t:'D',x:128,y:112}, {t:'D',x:144,y:112}, {t:'D',x:160,y:112}, {t:'D',x:176,y:112}, {t:'D',x:192,y:112}, {t:'D',x:208,y:112}],
    [{t:'D',x:16,y:128}, {t:'I',x:32,y:128}, {t:'D',x:48,y:128}, {t:'I',x:64,y:128}, {t:'D',x:80,y:128}, {t:'I',x:96,y:128}, {t:'D',x:112,y:128}, {t:'I',x:128,y:128}, {t:'D',x:144,y:128}, {t:'I',x:160,y:128}, {t:'D',x:176,y:128}, {t:'I',x:192,y:128}, {t:'D',x:208,y:128}],
    [{t:'D',x:16,y:144}, {t:'D',x:32,y:144}, {t:'D',x:48,y:144}, {t:'D',x:64,y:144}, {t:'D',x:80,y:144}, {t:'D',x:96,y:144}, {t:'D',x:112,y:144}, {t:'D',x:128,y:144}, {t:'D',x:144,y:144}, {t:'D',x:160,y:144}, {t:'D',x:176,y:144}, {t:'D',x:192,y:144}, {t:'D',x:208,y:144}],
    [null, {t:'I',x:32,y:160}, {t:'D',x:48,y:160}, {t:'I',x:64,y:160}, {t:'D',x:80,y:160}, {t:'I',x:96,y:160}, {t:'D',x:112,y:160}, {t:'I',x:128,y:160}, {t:'D',x:144,y:160}, {t:'I',x:160,y:160}, {t:'D',x:176,y:160}, {t:'I',x:192,y:160}, null],
    [null, null, {t:'D',x:48,y:176}, {t:'D',x:64,y:176}, {t:'D',x:80,y:176}, {t:'D',x:96,y:176}, {t:'D',x:112,y:176}, {t:'D',x:128,y:176}, {t:'D',x:144,y:176}, {t:'D',x:160,y:176}, {t:'D',x:176,y:176}, null, null]
  ]
  for (let i = 0; i < removal.length; i++) {
    for (let j = 0; j < removal[i]; j++) {
      const where = Math.floor(Math.random() * blocks[i].length)
      if (!blocks[i][where] || blocks[i][where]?.t !== 'D') {
        j--
        continue
      }
      blocks[i][where] = null
    }
  }
  return blocks
}
// distribui (ao menos tenta) os bônus aleatoriamente entre os blocos destrutíveis
function bonusFactory (
  blocks:(BlockDTO|null)[][],
  stage:number
) : (BlockDTO|null)[][] {
  const positions:number[][] = []
  blocks.forEach((row,i) => row.forEach((block,j) => {
    if (block && block.t === 'D') positions.push([i, j])
  }))
  for (let bonus = 1; bonus < BONUSES.length; bonus++) {
    // Em condições normais todos os itens são distribuídos.
    // A filtragem do Laboratório só é usada se o modo de testes voltar.
    if (!canDropLabPowerup(stage, bonus)) continue
    for (let quantity = BONUSES[bonus]; quantity > 0; quantity--) {
      const where = Math.floor(Math.random() * positions.length)
      blocks[positions[where][0]][positions[where][1]]!.b = bonus as BlockDTO['b']
      positions.splice(where, 1)
    }
  }
  return blocks
}