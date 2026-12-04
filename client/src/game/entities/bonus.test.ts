import type { BonusCollectedDTO } from '#/dto'
import type { GameState } from '~/game/entities/state'
import { emitMove, emitNullifyBlock } from '~/services/socket'
import { playBonusSound } from '~/game/sound/bonus'
import { BonusFactory, confirmBonusCollection } from './bonus'

jest.mock('~/services/socket',()=>({emitMove:jest.fn(),emitNullifyBlock:jest.fn()}))
jest.mock('~/game/sound/bonus',()=>({playBonusSound:jest.fn()}))
jest.mock('~/game/util/assets',()=>({Assets:{}}))
jest.mock('~/game/entities/pass',()=>({PassFactory:jest.fn()}))

const dto:BonusCollectedDTO={roomId:'room',a:[0,0],p:0,sequence:1,revision:0,b:1}
function fixture(index=0){
  const item=BonusFactory({axes:[0,0],bonus:1,x:16,y:16})
  const player={active:true,stunnedUntil:0,index,bombs:1,x:16,y:9,
    moving:1,holding:0,side:'R',speedMultiplier:1}
  const cells=[[item]]
  const state={stage:{name:0},players:{myself:player},blocks:{blocks:cells}} as unknown as GameState
  return {state,player,item,cells,seen:new Set<number>()}
}

beforeEach(()=>jest.clearAllMocks())

test('colisão atualiza posição antes do pedido e não concede nem remove localmente',()=>{
  const f=fixture()
  f.item.tick(f.state)
  expect(emitMove).toHaveBeenCalledTimes(1)
  expect(emitNullifyBlock).toHaveBeenCalledWith({a:[0,0],revision:0})
  expect((emitMove as jest.Mock).mock.invocationCallOrder[0])
    .toBeLessThan((emitNullifyBlock as jest.Mock).mock.invocationCallOrder[0])
  expect(f.player.bombs).toBe(1)
  expect(f.cells[0][0]).toBe(f.item)
  expect(playBonusSound).not.toHaveBeenCalled()
})

test('dois clientes removem o item, somente vencedor recebe efeito e repetição é ignorada',()=>{
  const a=fixture(0),b=fixture(1)
  expect(confirmBonusCollection(a.state,dto,'room',a.seen)).toBe(true)
  expect(confirmBonusCollection(b.state,dto,'room',b.seen)).toBe(true)
  expect(a.cells[0][0]).toBeNull()
  expect(b.cells[0][0]).toBeNull()
  expect(a.player.bombs).toBe(2)
  expect(b.player.bombs).toBe(1)
  expect(confirmBonusCollection(a.state,dto,'room',a.seen)).toBe(false)
  expect(a.player.bombs).toBe(2)
  expect(playBonusSound).toHaveBeenCalledTimes(1)
})

test('confirmação elimina bloco ainda animando, sem recriar bônus',()=>{
  const f=fixture(1)
  const cells=f.state.blocks.blocks
  cells[0][0]={t:'D',b:1,x:16,y:16,flexVersion:0} as any
  confirmBonusCollection(f.state,dto,'room',f.seen)
  expect(cells[0][0]).toBeNull()
})

test('evento de outra sala é ignorado e revisão antiga não remove bloco novo',()=>{
  const f=fixture(1)
  const cells=f.state.blocks.blocks
  const newBlock={t:'D',x:16,y:16,flexVersion:1} as any
  cells[0][0]=newBlock
  expect(confirmBonusCollection(f.state,dto,'other',f.seen)).toBe(false)
  expect(confirmBonusCollection(f.state,dto,'room',f.seen)).toBe(true)
  expect(cells[0][0]).toBe(newBlock)
})
