import { BlocksFactory } from './block'
import { Assets } from '~/game/util/assets'
import type { GameState } from './state'

jest.mock('~/game/util/assets',()=>({Assets:{stageSprite:{}}}))
jest.mock('~/game/entities/bonus',()=>({BonusFactory:jest.fn()}))
jest.mock('~/services/socket',()=>({emitFlexTerrainDestroyed:jest.fn()}))

function fixture(){
  const blocks=BlocksFactory([[{t:'I',x:16,y:16},null,null]])
  const drawImage=jest.fn()
  const context={drawImage} as unknown as CanvasRenderingContext2D
  const state={blocks} as GameState
  return {blocks,drawImage,context,state}
}

test('paredes indestrutíveis iniciais não são desenhadas novamente',()=>{
  const f=fixture()
  f.blocks.render(f.context,f.state)
  expect(f.drawImage).not.toHaveBeenCalled()
})

test('bloco de morte súbita permanece visível depois de cair',()=>{
  const f=fixture()
  f.blocks.putBlock({t:'I',x:32,y:16},[0,1])
  expect(f.blocks.getBlock([0,1])?.t).toBe('I')
  f.blocks.render(f.context,f.state)
  f.blocks.render(f.context,f.state)
  expect(f.drawImage).toHaveBeenCalledTimes(2)
  expect(f.drawImage).toHaveBeenLastCalledWith(Assets.stageSprite,0,208,16,16,32,16,16,16)
})

test('bloco destrutível criado pelo Flex mantém sprite próprio e pode ser destruído',()=>{
  const f=fixture()
  f.blocks.putBlock({t:'D',x:48,y:16},[0,2])
  f.blocks.render(f.context,f.state)
  expect(f.drawImage).toHaveBeenCalledWith(Assets.stageSprite,16,208,16,16,48,16,16,16)
  const block=f.blocks.getBlock([0,2])
  if(block?.t!=='D')throw Error('esperado bloco D')
  const clock=jest.spyOn(Date,'now').mockReturnValue(1000)
  try{
    block.destroy()
    clock.mockReturnValue(1601)
    f.blocks.render(f.context,f.state)
    expect(f.blocks.getBlock([0,2])).toBeNull()
  }finally{clock.mockRestore()}
})
