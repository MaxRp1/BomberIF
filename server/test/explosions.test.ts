import assert from 'node:assert/strict'
import test from 'node:test'
import { ExplosionRound, traceExplosion } from '../src/explosions'
import type { ExplosionCell, RegisteredExplosionBomb } from '../src/explosions'
import type { TileAxes } from '../../shared/chainReaction'

const grid = () => Array.from({length:11},()=>Array<ExplosionCell>(13).fill(null))
const bomb = (id:string, axes:TileAxes, dueAt=1000, reach=3, diagonal=false):RegisteredExplosionBomb =>
  ({id,owner:0,axes,dueAt,reach,diagonal})

test('cruz inclui o centro e respeita o alcance',()=>{
  const t=traceExplosion(grid(),[5,5],3)
  assert.equal(t.damage.length,9)
  assert.deepEqual(t.directions,{up:3,right:3,down:3,left:3})
  assert.ok(t.damage.some(a=>a[0]===3&&a[1]===5))
  assert.ok(!t.damage.some(a=>a[0]===4&&a[1]===4))
})
test('paredes e bordas interrompem os raios',()=>{
  const g=grid();g[0][2]={t:'D'};g[2][0]={t:'I'}
  const t=traceExplosion(g,[0,0],20)
  assert.deepEqual(t.damage,[[0,0],[0,1],[1,0]])
  assert.deepEqual(t.destructible,[[0,2]])
  assert.deepEqual(t.directions,{up:1,right:2,down:2,left:1})
})
test('bônus e bombas não bloqueiam a propagação',()=>{
  const g=grid();g[5][6]={t:'B'};g[5][7]={t:'O'}
  const t=traceExplosion(g,[5,5],4)
  assert.deepEqual(t.bonuses,[[5,6]])
  assert.ok(t.damage.some(a=>a[0]===5&&a[1]===8))
  assert.equal(g[5][6]?.t,'B')
})
test('diagonais de Adriana não atingem eixos e param em blocos',()=>{
  const g=grid();g[4][4]={t:'D'};g[4][6]={t:'I'}
  const t=traceExplosion(g,[5,5],3,true)
  assert.deepEqual(t.destructible,[[4,4]])
  assert.deepEqual(t.damage,[[5,5],[6,6],[7,7],[6,4],[7,3]])
})
test('raio zero, inválido ou origem fora do mapa não causa dano',()=>{
  for(const reach of [0,-1,NaN,2.5]) assert.equal(traceExplosion(grid(),[5,5],reach).damage.length,0)
  assert.equal(traceExplosion(grid(),[11,5],3).damage.length,0)
})
test('não explode antes do prazo; explode uma vez no prazo',()=>{
  const r=new ExplosionRound();r.register(bomb('A',[5,5]))
  assert.equal(r.nextDue(),1000)
  assert.equal(r.resolve(999,grid()).blasts.length,0)
  assert.equal(r.resolve(1000,grid()).blasts.length,1)
  assert.equal(r.resolve(1001,grid()).blasts.length,0)
  assert.equal(r.nextDue(),undefined)
  assert.equal(r.register(bomb('A',[5,5])),false)
})
test('cascata de três bombas com prazos diferentes e ciclo sem duplicação',()=>{
  const r=new ExplosionRound()
  r.register(bomb('C',[5,9],4000));r.register(bomb('B',[5,7],3000));r.register(bomb('A',[5,5]))
  assert.deepEqual(r.resolve(1000,grid()).blasts.map(b=>b.id),['A','B','C'])
  assert.equal(r.resolve(5000,grid()).blasts.length,0)
})
test('bloco destrutível protege bomba atrás dele',()=>{
  const g=grid();g[5][6]={t:'D'}
  const r=new ExplosionRound();r.register(bomb('A',[5,5]));r.register(bomb('B',[5,7],3000))
  const b=r.resolve(1000,g)
  assert.deepEqual(b.blasts.map(x=>x.id),['A']);assert.deepEqual(b.destroyed,[[5,6]])
  assert.equal(r.nextDue(),3000)
})
test('duas explosões simultâneas usam o mesmo snapshot e deduplicam terreno',()=>{
  const g=grid();g[5][5]={t:'D'}
  const r=new ExplosionRound();r.register(bomb('Z',[5,6]));r.register(bomb('A',[5,4]))
  const b=r.resolve(1000,g)
  assert.deepEqual(b.blasts.map(x=>x.id),['A','Z'])
  assert.deepEqual(b.destroyed,[[5,5]])
  assert.ok(b.blasts.every(x=>!x.damage.some(a=>a[0]===5&&a[1]===5)))
  assert.equal(g[5][5]?.t,'D')
})
test('diagonal aciona bombas nas diagonais mas não no eixo',()=>{
  const r=new ExplosionRound()
  r.register(bomb('A',[5,5],1000,2,true));r.register(bomb('B',[6,6],2000,1));r.register(bomb('C',[5,6],2000,1))
  assert.deepEqual(r.resolve(1000,grid()).blasts.map(b=>b.id),['A','B'])
  assert.equal(r.nextDue(),2000)
})
test('raio zero não aciona outra bomba na mesma casa',()=>{
  const r=new ExplosionRound();r.register(bomb('A',[5,5],1000,0));r.register(bomb('B',[5,5],2000))
  const b=r.resolve(1000,grid());assert.equal(b.blasts.length,1);assert.equal(b.blasts[0].damage.length,0)
})
test('forçar impacto registrado não depende do temporizador',()=>{
  const r=new ExplosionRound();r.register(bomb('A',[5,5],3000))
  assert.deepEqual(r.resolve(1000,grid(),['fantasma','A','A']).blasts.map(b=>b.id),['A'])
  assert.equal(r.resolve(3000,grid()).blasts.length,0)
})
test('reposicionar e recalcular prazo e alcance altera a explosão futura',()=>{
  const r=new ExplosionRound();r.register(bomb('A',[5,5]))
  assert.ok(r.relocate('A',[2,3],1));assert.ok(r.reschedule('A',2000));assert.ok(r.setReach('A',1))
  assert.equal(r.resolve(1000,grid()).blasts.length,0)
  const b=r.resolve(2000,grid()).blasts[0]
  assert.deepEqual(b.axes,[2,3]);assert.equal(b.holder,1);assert.deepEqual(b.damage,[[2,3]])
})
test('cancelamento de Rian remove armadas sem detonação e mantém IDs usados',()=>{
  const r=new ExplosionRound();r.register(bomb('A',[5,5]));r.register(bomb('B',[5,6]))
  assert.deepEqual(r.cancelAll(),['A','B']);assert.equal(r.resolve(2000,grid()).blasts.length,0)
  assert.equal(r.register(bomb('B',[5,6])),false);assert.equal(r.cancel('A'),false)
})
test('janela de dano permanece 500ms e não é alterável pelo consumidor',()=>{
  const r=new ExplosionRound();r.register(bomb('A',[5,5]))
  const b=r.resolve(1000,grid()).blasts[0];b.damage.length=0
  assert.deepEqual(r.damagingBombs([5,5],999),[])
  assert.deepEqual(r.damagingBombs([5,5],1000),['A'])
  assert.deepEqual(r.damagingBombs([5,5],1499),['A'])
  assert.deepEqual(r.damagingBombs([5,5],1500),[])
})
test('rodadas independentes e descarte definitivo da rodada encerrada',()=>{
  const a=new ExplosionRound(),b=new ExplosionRound()
  a.register(bomb('A',[5,5]));b.register(bomb('A',[5,5],2000))
  a.resolve(1000,grid());a.close()
  assert.deepEqual(a.damagingBombs([5,5],1100),[]);assert.equal(a.register(bomb('B',[5,5])),false)
  assert.equal(b.resolve(1000,grid()).blasts.length,0);assert.equal(b.resolve(2000,grid()).blasts.length,1)
})
test('rejeita parâmetros inválidos e alterações de bombas desconhecidas',()=>{
  const r=new ExplosionRound()
  for(const b of [bomb('',[5,5]),bomb('A',[-1,0]),bomb('A',[5,5],Infinity),bomb('A',[5,5],1000,2.5),{...bomb('A',[5,5]),owner:4}]) assert.equal(r.register(b),false)
  assert.equal(r.relocate('fantasma',[1,1]),false);assert.equal(r.reschedule('fantasma',1000),false)
  assert.equal(r.setReach('fantasma',1),false)
  const a:TileAxes=[5,5];r.register(bomb('A',a));a[0]=0
  assert.deepEqual(r.resolve(1000,grid()).blasts[0].axes,[5,5])
})
