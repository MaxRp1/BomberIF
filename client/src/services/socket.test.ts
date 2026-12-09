import type { MoveDTO } from '#/dto'
import { emitMove, emitMovementSnapshot, emitNullifyBlock, emitPlaceBomb,
  setGarbageEpoch, setMovementEpoch, socket } from './socket'

jest.mock('socket.io-client',()=>({
  __esModule:true,
  default:jest.fn(()=>({emit:jest.fn(),volatile:{emit:jest.fn()}}))
}))

const movement:MoveDTO={h:0,m:1,p:0,s:'R',x:65,y:57,v:1}
beforeEach(()=>{
  jest.clearAllMocks()
  setMovementEpoch(3)
  setGarbageEpoch(2)
})

test('snapshot é volatile e conserva geração do Backtracking',()=>{
  emitMovementSnapshot(movement)
  expect(socket.volatile.emit).toHaveBeenCalledWith('mv',{...movement,q:3,snapshot:true})
  expect(socket.emit).not.toHaveBeenCalled()
})

test('parada não pode ser descartada, mesmo se chamada como snapshot',()=>{
  emitMovementSnapshot({...movement,m:0})
  expect(socket.emit).toHaveBeenCalledWith('mv',{...movement,m:0,q:3})
  expect(socket.volatile.emit).not.toHaveBeenCalled()
})

test('posição antes da coleta é confiável mesmo com m=1',()=>{
  emitMove(movement)
  emitNullifyBlock({a:[3,3],revision:0})
  expect((socket.emit as jest.Mock).mock.calls).toEqual([
    ['mv',{...movement,q:3}],['nb',{a:[3,3],revision:0}]
  ])
  expect(socket.volatile.emit).not.toHaveBeenCalled()
})

test('posição e bomba permanecem ordenadas e preservam suas gerações',()=>{
  emitMove({...movement,snapshot:true})
  const bomb={a:[3,3] as [number,number],i:'bomb',p:0,r:2,x:64,y:64}
  emitPlaceBomb(bomb)
  expect((socket.emit as jest.Mock).mock.calls).toEqual([
    ['mv',{...movement,q:3}],['pb',{...bomb,gcEpoch:2}]
  ])
  expect(socket.volatile.emit).not.toHaveBeenCalled()
})
