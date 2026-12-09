import type { BonusCollectedDTO } from '#/dto'
import type { GameState } from '~/game/entities/state'
import { emitMove, emitNullifyBlock } from '~/services/socket'
import { playBonusSound } from '~/game/sound/bonus'
import { BonusFactory, confirmBonusCollection } from './bonus'
import { BlocksFactory, applyFlexRemoval } from './block'
import { newPibuwrClient } from './pibuwr'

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


test('Flex revela power-up com a revisão confirmada e envia coleta válida',()=>{
  const a=fixture(0),b=fixture(1)
  for(const f of [a,b]){
    f.state.blocks=BlocksFactory([[{t:'D',x:16,y:16,b:1}]])
    expect(applyFlexRemoval(f.state.blocks,[0,0],1)).toBe(true)
    const item=f.state.blocks.getBlock([0,0])
    expect(item).toMatchObject({t:'B',bonus:1,revision:1})
  }
  const item=a.state.blocks.getBlock([0,0])
  if(item?.t!=='B')throw new Error('power-up não revelado')
  item.tick(a.state)
  expect(emitNullifyBlock).toHaveBeenCalledWith({a:[0,0],revision:1})
  expect(a.player.bombs).toBe(1)
  const confirmed={...dto,revision:1}
  expect(confirmBonusCollection(a.state,confirmed,'room',a.seen)).toBe(true)
  expect(confirmBonusCollection(b.state,confirmed,'room',b.seen)).toBe(true)
  expect(a.state.blocks.getBlock([0,0])).toBeNull()
  expect(b.state.blocks.getBlock([0,0])).toBeNull()
  expect(a.player.bombs).toBe(2)
  expect(b.player.bombs).toBe(1)
  // A repetição da edição não pode ressuscitar o item consumido.
  expect(applyFlexRemoval(a.state.blocks,[0,0],1)).toBe(false)
  expect(a.state.blocks.getBlock([0,0])).toBeNull()
})

test('Flex atualiza a revisão de bônus já revelado por explosão local',()=>{
  const f=fixture()
  expect(applyFlexRemoval(f.state.blocks,[0,0],1)).toBe(true)
  expect(f.cells[0][0]).toBe(f.item)
  expect(f.item.revision).toBe(1)
  f.item.tick(f.state)
  expect(emitNullifyBlock).toHaveBeenCalledWith({a:[0,0],revision:1})
  expect(applyFlexRemoval(f.state.blocks,[0,0],1)).toBe(false)
})

test('remoção do Flex preserva tipo de bônus, ignora revisões antigas e remove blocos vazios',()=>{
  const blocks=BlocksFactory([[{t:'D',x:16,y:16,b:2,mutation:'virus',flexVersion:2},
    {t:'D',x:32,y:16,flexVersion:3},{t:'I',x:48,y:16}]])
  expect(applyFlexRemoval(blocks,[0,0],2)).toBe(false)
  expect(applyFlexRemoval(blocks,[0,0],3)).toBe(true)
  expect(blocks.getBlock([0,0])).toMatchObject({t:'B',bonus:2,revision:3})
  expect(applyFlexRemoval(blocks,[0,1],4)).toBe(true)
  expect(blocks.getBlock([0,1])).toBeNull()
  expect(applyFlexRemoval(blocks,[0,2],1)).toBe(false)
  expect(blocks.getBlock([0,2])?.t).toBe('I')
})

test('Pibuwr recebe uma carga extra por coleta confirmada sem duplicar o efeito',()=>{
  const f=fixture()
  f.state.players.myself!.pibuwr=newPibuwrClient()
  expect(confirmBonusCollection(f.state,dto,'room',f.seen)).toBe(true)
  expect(f.state.players.myself!.pibuwr!.capacity).toBe(2)
  expect(f.player.bombs).toBe(2)
  expect(confirmBonusCollection(f.state,dto,'room',f.seen)).toBe(false)
  expect(f.state.players.myself!.pibuwr!.capacity).toBe(2)
})

test('Troca de Dados não concede carregamento a Pibuwr nem com mutação',()=>{
  for(const mutation of ['normal','buff','virus'] as const){
    const f=fixture()
    const p=f.state.players.myself!
    p.pibuwr=newPibuwrClient();p.hold=false;p.holdMutation=null
    f.state.blocks.blocks[0][0]=BonusFactory({axes:[0,0],bonus:3,mutation,x:16,y:16})
    confirmBonusCollection(f.state,{...dto,b:3,mutation},'room',f.seen)
    expect(p.hold).toBe(false)
    expect(p.holdMutation).toBeNull()
    expect(p.pibuwr.capacity).toBe(1)
  }
})
