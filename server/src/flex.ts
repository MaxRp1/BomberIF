import type { Server } from 'socket.io'
import type { BlockDTO, FlexEditApplyDTO, FlexEditRejectDTO, FlexEditRequestDTO, FlexTerrainDestroyedDTO, GameStateDTO } from '#/dto'
import { FLEX_EDIT_COOLDOWN_MS, FLEX_SPRITE_ID, flexBlockDTO, flexEditForCell, flexFrontCell, flexTargetOverlapsPlayer } from '#/flex'
import type { SIDES } from '#/dto'
import type { Socket } from '~/extends'

// O BomberIF ainda simula explosões no navegador. As mensagens de
// conclusão da destruição atualizam a cópia do tabuleiro no servidor;
// uma revisão evita que destruições atrasadas apaguem blocos recém-criados.
export interface RevealedBonus { t:'B'; b:NonNullable<BlockDTO['b']>; mutation?:BlockDTO['mutation'] }
type Cell=BlockDTO|RevealedBonus|null
interface Board {
  cells:Cell[][]
  revision:number[][]
  cacheSequence:number
  revealing:Map<string,{a:[number,number];revision:number;at:number}>
  bombs:Map<string,{row:number;column:number;until:number}>
}
const boards=new Map<string,Board>()
function validAxes(board:Board,row:number,column:number):boolean {
  return Number.isInteger(row)&&Number.isInteger(column)&&row>=0&&
    row<board.cells.length&&column>=0&&column<board.cells[row].length
}
export function initializeFlexBoard(roomId:string,state:GameStateDTO) {
  boards.set(roomId,{
    cells:state.blocks.map(row=>row.map(block=>block?{...block}:null)),
    revision:state.blocks.map(row=>row.map(()=>0)),
    cacheSequence:0,
    revealing:new Map(),
    bombs:new Map()
  })
}
// O Campo consulta o mesmo terreno acompanhado pelo Flex.
export function fieldTerrain(roomId:string){
  return boards.get(roomId)?.cells
}
export const COMBAT_REVEAL_MS=600
// O bloco D continua limitando raios durante a mesma animação legada.
// O servidor revela o item após 600 ms, sem depender de render ou ACK.
export function destroyCombatTerrain(roomId:string,a:[number,number],now:number):number|null{
  const board=boards.get(roomId),[r,c]=a,k=r+','+c
  if(!board||!validAxes(board,r,c)||board.cells[r][c]?.t!=='D'||board.revealing.has(k))return null
  const revision=board.revision[r][c]
  board.revealing.set(k,{a:[r,c],revision,at:now+COMBAT_REVEAL_MS})
  return revision
}
export function finishCombatReveals(roomId:string,now:number):void{
  const board=boards.get(roomId)
  if(!board)return
  for(const [k,v] of board.revealing){
    if(v.at>now)continue
    board.revealing.delete(k)
    if(board.revision[v.a[0]][v.a[1]]===v.revision)destroyFieldTerrain(roomId,v.a)
  }
}
export function destroyFieldTerrain(roomId:string,a:[number,number]):number|null {
  const board=boards.get(roomId)
  const [r,c]=a
  if(!board||!validAxes(board,r,c))return null
  const cell=board.cells[r][c]
  if(cell?.t!=='D')return null
  board.revealing.delete(r+','+c)
  board.cells[r][c]=cell.b?{t:'B',b:cell.b,mutation:cell.mutation}:null
  return board.revision[r][c]
}
export function burnCombatBonus(roomId:string,a:[number,number]):number|null {
  const board=boards.get(roomId),[r,c]=a
  if(!board||!validAxes(board,r,c)||board.cells[r][c]?.t!=='B')return null
  board.cells[r][c]=null
  return board.revision[r][c]
}
export function landCombatWall(roomId:string,a:[number,number]):boolean {
  const board=boards.get(roomId),[r,c]=a
  if(!board||!validAxes(board,r,c))return false
  board.revealing.delete(r+','+c)
  board.revision[r][c]++
  board.cells[r][c]={t:'I',x:(c+1)*16,y:(r+1)*16,flexVersion:board.revision[r][c]}
  return true
}
export function syncCombatBombPositions(roomId:string,bombs:{id:string;axes:[number,number]}[]):void {
  const board=boards.get(roomId)
  if(!board)return
  board.bombs.clear()
  for(const {id,axes:[row,column]} of bombs)if(validAxes(board,row,column))
    board.bombs.set(id,{row,column,until:Number.MAX_SAFE_INTEGER})
}
export function clearFlexBoard(roomId:string) {boards.delete(roomId)}
export function clearFlexBombTracking(roomId:string):void {
  boards.get(roomId)?.bombs.clear()
}

export function onFlexBlockDestroyed(socket:Socket,dto:FlexTerrainDestroyedDTO):void {
  if(socket.data.combatAuthority)return
  const roomId=socket.data.roomId
  const board=boards.get(roomId)
  if (!board || !socket.rooms.has(roomId) || socket.data.backtrackRoundReady!==true) return
  const a=dto?.a
  if (!Array.isArray(a)||a.length!==2||!validAxes(board,a[0],a[1])||
      !Number.isInteger(dto.revision)) return
  const [row,column]=a
  if (board.revision[row][column]!==dto.revision) return
  const current=board.cells[row][column]
  if (current?.t!=='D') return
  board.cells[row][column]=current.b?{t:'B',b:current.b,mutation:current.mutation}:null
}
export function onFlexBonusPicked(socket:Socket,a:unknown,revision?:number):{bonus:RevealedBonus;sequence:number;revision:number}|null {
  const roomId=socket.data.roomId
  const board=boards.get(roomId)
  if(!board||!socket.connected||!socket.rooms.has(roomId)||
     socket.data.alive!==true||socket.data.backtrackRoundReady!==true||
     !Number.isInteger(socket.data.index)||!Array.isArray(a)||a.length!==2||
     !validAxes(board,a[0],a[1])) return null
  if(socket.data.combatAuthority)finishCombatReveals(roomId,Date.now())
  const [row,column]=a
  if(revision!==undefined&&(!Number.isSafeInteger(revision)||board.revision[row][column]!==revision))return null
  if(!flexTargetOverlapsPlayer(row,column,socket.data.playerX,socket.data.playerY))
    return null
  const current=board.cells[row][column]
  if(current?.t!=='B')return null
  board.cells[row][column]=null
  return {bonus:current,sequence:++board.cacheSequence,revision:board.revision[row][column]}
}

export function onFlexBombPlaced(socket:Socket,id:unknown,a:unknown,fuseMs=3000):void {
  const board=boards.get(socket.data.roomId)
  if(!board||!socket.rooms.has(socket.data.roomId)||!socket.data.alive||
     typeof id!=='string'||!id||!Array.isArray(a)||a.length!==2||
     !validAxes(board,a[0],a[1])) return
  board.bombs.set(id,{row:a[0],column:a[1],until:Date.now()+Math.max(4000,fuseMs+1000)})
}

function reject(socket:Socket,reason:FlexEditRejectDTO['reason'],remainingMs?:number) {
  const dto:FlexEditRejectDTO={reason}
  if(remainingMs!==undefined)dto.remainingMs=Math.max(0,remainingMs)
  socket.emit('flex_edit_reject',dto)
}

export function onFlexEdit(io:Server,socket:Socket,dto:FlexEditRequestDTO):void {
  const roomId=socket.data.roomId,now=Date.now()
  const room=io.sockets.adapter.rooms.get(roomId)
  const board=boards.get(roomId)
  if(!board||!room||!room.has(socket.id)||!socket.connected||
     !socket.rooms.has(roomId)||socket.data.spriteId!==FLEX_SPRITE_ID||
     socket.data.alive!==true||socket.data.backtrackRoundReady!==true||
     (socket.data.stunnedUntil??0)>now||!Number.isInteger(socket.data.index)||
     Array.from(room).some(id=>(io.sockets.sockets.get(id) as Socket|undefined)?.data.backtrackRoundReady!==true)) {
    return reject(socket,'unavailable')
  }
  const readyAt=socket.data.flexSkillReadyAt??0
  if(now<readyAt) return reject(socket,'cooldown',readyAt-now)
  const side=socket.data.flexFacing as SIDES|undefined
  const target=flexFrontCell(socket.data.playerX,socket.data.playerY,side??'D')
  if(!target||!validAxes(board,target.row,target.column))return reject(socket,'blocked')
  const {row,column}=target
  if(socket.data.combatAuthority){
    finishCombatReveals(roomId,now)
    if(board.revealing.has(row+','+column))return reject(socket,'blocked')
  }
  const current=board.cells[row][column]
  const mode=flexEditForCell(current?.t??null)
  if(!mode||!dto||(dto.expected!=='place'&&dto.expected!=='remove')||dto.expected!==mode)
    return reject(socket,'blocked')
  if(mode==='place') {
    // Colisão por hitbox, inclusive no próprio Flex; impede aprisionar
    // jogadores com um bloco criado no meio do personagem.
    for(const id of room){
      const player=io.sockets.sockets.get(id) as Socket|undefined
      if(!player||player.data.alive!==true)continue
      if(flexTargetOverlapsPlayer(row,column,player.data.playerX,player.data.playerY)) {
        return reject(socket,'occupied')
      }
    }
    for(const [id,bomb] of board.bombs) {
      if(bomb.until<=now){board.bombs.delete(id);continue}
      if(bomb.row===row&&bomb.column===column)return reject(socket,'occupied')
    }
  }
  const revision=++board.revision[row][column]
  if(mode==='remove')board.cells[row][column]=current?.t==='D'&&current.b?
    {t:'B',b:current.b,mutation:current.mutation}:null
  else board.cells[row][column]=flexBlockDTO(row,column,revision)
  socket.data.flexSkillReadyAt=now+FLEX_EDIT_COOLDOWN_MS
  const applied:FlexEditApplyDTO={
    roomId,p:socket.data.index,a:[row,column],mode,revision,
    cooldownMs:FLEX_EDIT_COOLDOWN_MS
  }
  io.to(roomId).emit('flex_edit_apply',applied)
}
