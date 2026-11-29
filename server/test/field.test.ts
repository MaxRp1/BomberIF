import assert from 'node:assert/strict'
import test from 'node:test'
import { FIELD_STAGE,FIELD_WARNING_MS,fieldPhase,fieldInterval,fieldPlayerCell,rainPlan,rollingPlan,rollPath } from '../../shared/field'
import { initializeFlexBoard,fieldTerrain,destroyFieldTerrain,clearFlexBoard } from '../src/flex'
import type { BlockDTO,GameStateDTO } from '../../shared/dto'
const grid=()=>Array.from({length:11},()=>Array<BlockDTO|null>(13).fill(null))
test('Campo é estágio zero e aviso de 1500ms',()=>{
  assert.equal(FIELD_STAGE,0);assert.equal(FIELD_WARNING_MS,1500)
})
test('intervalo normal varia de 7 a 12 segundos',()=>{
  assert.equal(fieldInterval(0,()=>0),7000)
  assert.equal(fieldInterval(59999,()=>0.99999),12000)
})
test('prorrogação muda nos limites 60/90/120 segundos',()=>{
  for(const [ms,phase,interval] of [[60000,1,7000],[90000,2,5000],[120000,3,3000]]){
    assert.equal(fieldPhase(ms-1),phase-1);assert.equal(fieldPhase(ms),phase)
    assert.equal(fieldInterval(ms),interval)
  }
})
test('chuva sorteia casas distintas, respeita paredes e protege nascimentos no início',()=>{
  const g=grid();g[0][2]={t:'I',x:48,y:16}
  const p=rainPlan(g,10000,()=>0.99)
  assert.equal(p.cells.length,3)
  assert.equal(new Set(p.cells.map(a=>a.join(','))).size,3)
  assert.ok(p.cells.every(([r,c])=>g[r][c]?.t!=='I'))
  const first=rainPlan(g,10000,()=>0)
  assert.deepEqual(first.cells,[[0,3]])
})
test('chuva pode atingir destrutíveis e não repete casas',()=>{
  const g=grid();g[0][2]={t:'D',x:48,y:16,b:2}
  assert.deepEqual(rainPlan(g,10000,()=>0).cells,[[0,2]])
})
test('trajetória horizontal para no primeiro destrutível',()=>{
  const g=grid();g[2][3]={t:'D',x:64,y:48}
  assert.deepEqual(rollPath(g,[2,0],'R'),[[2,0],[2,1],[2,2],[2,3]])
})
test('trajetória vertical respeita indestrutíveis e bordas',()=>{
  const g=grid();g[3][4]={t:'I',x:80,y:64}
  assert.deepEqual(rollPath(g,[0,4],'D'),[[0,4],[1,4],[2,4]])
  assert.deepEqual(rollPath(g,[0,4],'U'),[[0,4]])
  assert.deepEqual(rollPath(g,[3,4],'D'),[])
})
test('bola rasteira tem trajetória válida ou fallback quando não há corredor',()=>{
  const g=grid(),p=rollingPlan(g,()=>0)
  assert.equal(p?.kind,'roll');assert.equal(p?.side,'R');assert.equal(p?.cells.length,13)
  assert.equal(rollingPlan([[{t:'I',x:16,y:16}]],()=>0),null)
})
test('posição dos quatro spawns é convertida para a mesma grade do Player',()=>{
  assert.deepEqual(fieldPlayerCell(17,9),[0,0])
  assert.deepEqual(fieldPlayerCell(209,9),[0,12])
  assert.deepEqual(fieldPlayerCell(17,169),[10,0])
  assert.deepEqual(fieldPlayerCell(209,169),[10,12])
})
test('destruição do Campo usa o terreno do Flex, preserva bônus e não destrói I',()=>{
  const blocks=grid();blocks[0][2]={t:'D',x:48,y:16,b:2};blocks[1][1]={t:'I',x:32,y:32}
  const state:GameStateDTO={stage:0,blast:0,bomb:0,bonus:0,slowFloors:[],blocks}
  initializeFlexBoard('field-test',state)
  try{
    assert.equal(destroyFieldTerrain('field-test',[0,2]),0)
    assert.equal(fieldTerrain('field-test')?.[0][2]?.t,'B')
    assert.equal(destroyFieldTerrain('field-test',[0,2]),null)
    assert.equal(destroyFieldTerrain('field-test',[1,1]),null)
    assert.equal(destroyFieldTerrain('field-test',[-1,0]),null)
  }finally{clearFlexBoard('field-test')}
})
