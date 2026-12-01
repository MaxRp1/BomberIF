import type { GameState } from '~/game/entities/state'
import { discardArmedBombs } from './rianGarbage'

function fixture(){
  const owner={index:0,myself:true,bombs:0,bombId:'',holding:0}
  const holder={index:1,myself:false,bombs:1,bombId:'B-HELD',holding:1}
  const ownBomb={
    id:'B-OWN',armed:true,detonated:false,moving:false,flinging:false,holding:false,
    player:owner,ownerIndex:0,playerIndex:0,getAxes:()=>[1,1],
    detonate:jest.fn(),tick:jest.fn(),render:jest.fn()
  }
  const movedBomb={
    id:'B-MOVE',armed:true,detonated:false,moving:true,flinging:false,holding:false,
    ownerIndex:2,playerIndex:2,getAxes:()=>[1,2],
    detonate:jest.fn(),tick:jest.fn(),render:jest.fn()
  }
  const carriedBomb={
    id:'B-HELD',armed:true,detonated:false,moving:false,flinging:false,holding:true,
    ownerIndex:2,playerIndex:1,getAxes:()=>[1,2],
    detonate:jest.fn(),tick:jest.fn(),render:jest.fn()
  }
  const entities=new Map([
    [ownBomb.id,ownBomb],[movedBomb.id,movedBomb],[carriedBomb.id,carriedBomb]
  ])
  const remove=jest.fn((entity:{id:string})=>entities.delete(entity.id))
  const grid:any[][]=Array.from({length:3},()=>Array(3).fill(null))
  grid[1][1]={t:'O',id:'B-OWN'}
  const state={
    players:{players:[owner,holder],myself:owner},
    entities:{entities,remove},
    blocks:{blocks:grid}
  } as unknown as GameState
  return {state,owner,holder,ownBomb,movedBomb,carriedBomb,entities,remove,grid}
}

describe('Rian — Garbage Collector',()=>{
  test('apaga bombas no chão, em movimento e carregadas sem detonar',()=>{
    const f=fixture()
    expect(discardArmedBombs(f.state)).toBe(3)
    expect(f.entities.size).toBe(0)
    expect(f.ownBomb.armed).toBe(false)
    expect(f.movedBomb.moving).toBe(false)
    expect(f.carriedBomb.holding).toBe(false)
    expect(f.ownBomb.detonate).not.toHaveBeenCalled()
    expect(f.movedBomb.detonate).not.toHaveBeenCalled()
    expect(f.carriedBomb.detonate).not.toHaveBeenCalled()
    expect(f.grid[1][1]).toBeNull()
  })
  test('devolve cada bomba ao arsenal de seu dono, não a quem a carregava',()=>{
    const f=fixture()
    discardArmedBombs(f.state)
    expect(f.owner.bombs).toBe(1)
    expect(f.holder.bombs).toBe(1)
    expect(f.holder.holding).toBe(0)
    expect(f.holder.bombId).toBe('')
  })
  test('cancelamento não pode gerar devoluções duplicadas',()=>{
    const f=fixture()
    expect(discardArmedBombs(f.state)).toBe(3)
    expect(discardArmedBombs(f.state)).toBe(0)
    expect(f.owner.bombs).toBe(1)
  })
  test('rejeição de PB atrasado remove somente a bomba indicada',()=>{
    const f=fixture()
    expect(discardArmedBombs(f.state,'B-OWN')).toBe(1)
    expect(f.owner.bombs).toBe(1)
    expect(f.entities.has('B-MOVE')).toBe(true)
    expect(f.entities.has('B-HELD')).toBe(true)
  })
  test('explosões já iniciadas não são revertidas pela limpeza',()=>{
    const f=fixture()
    f.ownBomb.armed=false
    f.ownBomb.detonated=true
    expect(discardArmedBombs(f.state)).toBe(2)
    expect(f.entities.has('B-OWN')).toBe(true)
    expect(f.ownBomb.detonated).toBe(true)
    expect(f.owner.bombs).toBe(0)
  })
  test('não interfere em entidades não relacionadas',()=>{
    const f=fixture()
    const unrelated={id:'PARTICLE',tick:jest.fn(),render:jest.fn()}
    ;(f.entities as Map<string,any>).set(unrelated.id,unrelated)
    expect(discardArmedBombs(f.state)).toBe(3)
    expect(f.entities.has(unrelated.id)).toBe(true)
  })
})
