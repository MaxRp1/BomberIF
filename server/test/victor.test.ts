import assert from 'node:assert/strict'
import test from 'node:test'
import type { PlaceBombDTO } from '../../shared/dto'
import { VICTOR_SPRITE_ID, VICTOR_FUSE_OPTIONS_MS, rollVictorFuse, stampVictorFuse, confirmedVictorFuse, bombFuseDuration } from '../../shared/victor'

const bomb=():PlaceBombDTO=>({a:[1,1],i:'B',p:0,r:2,x:32,y:32,gcEpoch:0})

test('Victor é sprite 5 e as cinco opções têm média de 3s',()=>{
  assert.equal(VICTOR_SPRITE_ID,5)
  assert.deepEqual(VICTOR_FUSE_OPTIONS_MS,[1500,2000,3000,4000,4500])
  assert.equal(VICTOR_FUSE_OPTIONS_MS.reduce<number>((sum,ms)=>sum+ms,0)/5,3000)
})
test('cinco intervalos equiprováveis sem lacunas',()=>{
  for(let i=0;i<5;i++){
    assert.equal(rollVictorFuse(()=>i/5),VICTOR_FUSE_OPTIONS_MS[i])
    assert.equal(rollVictorFuse(()=>(i+1)/5-0.000001),VICTOR_FUSE_OPTIONS_MS[i])
  }
})
test('cada colocação sorteia independentemente e mantém seu resultado',()=>{
  const a=bomb(),b={...bomb(),i:'B2'},c={...bomb(),i:'B3'}
  stampVictorFuse(a,5,()=>0)
  stampVictorFuse(b,5,()=>0.99)
  stampVictorFuse(c,5,()=>0)
  assert.equal(a.victorFuseMs,1500)
  assert.equal(b.victorFuseMs,4500)
  assert.equal(c.victorFuseMs,1500)
})
test('ignora tempo forjado pelo próprio Victor',()=>{
  const dto=bomb()
  dto.victorFuseMs=1
  stampVictorFuse(dto,5,()=>0.5)
  assert.equal(dto.victorFuseMs,3000)
})
test('outros sprites não recebem tempo aleatório nem podem forjá-lo',()=>{
  for(let sprite=0;sprite<12;sprite++){
    if(sprite===5)continue
    const dto={...bomb(),victorFuseMs:1500}
    stampVictorFuse(dto,sprite,()=>{throw Error('não deveria sortear')})
    assert.equal(dto.victorFuseMs,undefined)
  }
})
test('validação do tempo replicado aceita apenas valores previstos',()=>{
  for(const ms of VICTOR_FUSE_OPTIONS_MS)assert.equal(confirmedVictorFuse(ms),ms)
  for(const value of [undefined,null,NaN,0,Infinity,-1,1234,'1500'])assert.equal(confirmedVictorFuse(value),3000)
})
test('chute, arremesso e carregamento reutilizam o tempo-base sem novo sorteio',()=>{
  for(const ms of VICTOR_FUSE_OPTIONS_MS){
    assert.equal(bombFuseDuration(1,1,ms),ms)
    assert.equal(bombFuseDuration(1,2,ms),ms*2)
    assert.equal(bombFuseDuration(1,1,ms),ms)
  }
})
test('bombas comuns e Overclock preservam os multiplicadores anteriores',()=>{
  assert.equal(bombFuseDuration(1,1),3000)
  assert.equal(bombFuseDuration(1,2),6000)
  assert.equal(bombFuseDuration(0.5,1),1500)
  assert.equal(bombFuseDuration(0.5,2),3000)
})
