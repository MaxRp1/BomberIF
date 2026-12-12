import { Blocks } from './block'
import { Entities } from './factory'
import { Players } from './players'
import { SlowFloors } from './slowFloor'
import { Stage } from './stage'

export interface GameState {
  roomId?: string // identidade da rodada para pedidos de ataque alternativo
  combatProtocol?:1
  blast      : number
  blocks     : Blocks
  bomb       : number
  bonus      : number
  entities   : Entities
  players    : Players
  slowFloors : SlowFloors
  stage      : Stage
}