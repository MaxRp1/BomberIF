import assert from 'node:assert/strict'
import test from 'node:test'
import { CombatRound } from '../src/combatRound'
import type { CombatPeer,CombatTerrain } from '../src/combatRound'
import type { TileAxes } from '../../shared/chainReaction'
import type { ExplosionCell } from '../src/explosions'

function fixture(sprites=[0,8],stage=1){
  const grid=Array.from({length:11},()=>Array<ExplosionCell>(13).fill(null))
  const revision=grid.map(row=>row.map(()=>0))
  const hidden=new Set<string>()
  const terrain:CombatTerrain={grid:()=>grid,
    destroy:([r,c])=>{if(grid[r]?.[c]?.t!=='D')return null
      grid[r][c]=hidden.has(r+','+c)?{t:'B'}:null;return revision[r][c]},
    burn:([r,c])=>{if(grid[r]?.[c]?.t!=='B')return null;grid[r][c]=null;return revision[r][c]}}
  const peers:CombatPeer[]=sprites.map((sprite,index)=>({sprite,index,x:17+index*192,y:9,alive:true,stunnedUntil:0}))
  const round=new CombatRound('room',stage,terrain,peers,0,()=>0)
  const move=(p:number,a:TileAxes)=>{peers[p].x=(a[1]+1)*16+1;peers[p].y=a[0]*16+9}
  return {round,grid,revision,hidden,peers,move}
}
test('colocação deriva posição e alcance; estoque e IDs são autoritativos',()=>{
  const f=fixture(),p=f.peers[0]
  assert.equal(f.round.place(p,'A',0)?.reach,2)
  assert.equal(f.round.place(p,'B',0),null)
  f.move(0,[3,3]);assert.equal(f.round.place(p,'B',0),null)
  assert.equal(f.round.available(0),0)
  const first=f.round.advance(0,f.peers)!
  assert.equal(first.sequence,1);assert.deepEqual(first.stock,[{p:0,available:0}])
  const blast=f.round.advance(3000,f.peers)!
  assert.deepEqual(blast.blasts.map(b=>b.id),['A']);assert.deepEqual(blast.stock,[{p:0,available:1}])
  assert.equal(f.round.place(p,'A',3000),null)
})
test('rejeita casa ocupada, parede, bônus, jogador morto ou atordoado',()=>{
  const f=fixture();const p=f.peers[0]
  for(const t of ['D','I','B'] as const){f.grid[0][0]={t};assert.equal(f.round.place(p,'A',0),null)}
  f.grid[0][0]=null;p.stunnedUntil=10;assert.equal(f.round.place(p,'A',0),null)
  p.stunnedUntil=0;p.alive=false;assert.equal(f.round.place(p,'A',0),null)
  p.alive=true;assert.ok(f.round.place(p,'A',0));f.move(1,[0,0])
  assert.equal(f.round.place(f.peers[1],'B',0),null)
})
test('explosão destrói e revela item com revisão; item anterior no raio é queimado',()=>{
  const f=fixture();f.grid[0][1]={t:'D'};f.hidden.add('0,1');f.revision[0][1]=3;f.grid[1][0]={t:'B'}
  f.round.place(f.peers[0],'A',0);f.move(0,[4,4])
  const out=f.round.advance(3000,f.peers)!
  assert.deepEqual(out.destroyed,[{a:[0,1],revision:3}]);assert.deepEqual(out.burned,[{a:[1,0],revision:0}])
  assert.equal(f.grid[0][1]?.t,'B');assert.equal(f.grid[1][0],null)
})
test('coleta validada altera alcance, cache compartilha e restaura após vírus',()=>{
  const f=fixture([0,9]);f.round.pickup(f.peers,0,{b:2,mutation:'buff'},0)
  f.round.pickup(f.peers,0,{b:2,mutation:'virus'},1)
  assert.equal(f.round.place(f.peers[0],'A',1)?.reach,0)
  assert.equal(f.round.place(f.peers[1],'B',1)?.reach,5)
  f.round.cancelAll(2);assert.equal(f.round.place(f.peers[0],'C',10001)?.reach,5)
})
test('detonação simultânea produz uma decisão de dano e consome Frank uma vez',()=>{
  const f=fixture([10,0]);f.move(0,[4,4]);f.move(1,[4,5])
  f.round.place(f.peers[0],'A',0);f.round.place(f.peers[1],'B',0)
  const out=f.round.advance(3000,f.peers)!
  assert.deepEqual(out.blasts.map(b=>b.id),['A','B']);assert.deepEqual(out.frank,[0]);assert.deepEqual(out.defeated,[1])
  assert.equal(f.round.advance(3100,f.peers),null)
})
test('dano permanece ativo e atinge quem entra antes dos 500 ms',()=>{
  const f=fixture([0,0,0]);f.round.place(f.peers[0],'A',0);f.move(0,[5,5]);f.move(1,[5,6]);f.move(2,[5,7])
  assert.deepEqual(f.round.advance(3000,f.peers)!.defeated,[])
  f.move(1,[0,1]);assert.deepEqual(f.round.advance(3499,f.peers)!.defeated,[1])
  f.move(2,[0,1]);assert.equal(f.round.advance(3500,f.peers),null)
})
test('Firewall buff protege do servidor sem depender de declaração do jogador',()=>{
  const f=fixture([10,0]);f.round.pickup(f.peers,0,{b:7,mutation:'buff'},0)
  f.round.place(f.peers[0],'A',0)
  const out=f.round.advance(3000,f.peers)!
  assert.deepEqual(out.frank,[]);assert.deepEqual(out.defeated,[])
})
test('Rian cancela todas as bombas e devolve estoque, sem explosão ou reciclagem de IDs',()=>{
  const f=fixture();f.round.place(f.peers[0],'A',0);f.round.place(f.peers[1],'B',0)
  const out=f.round.cancelAll(1)!
  assert.deepEqual(out.canceled,['A','B']);assert.equal(out.blasts.length,0)
  assert.deepEqual(out.stock,[{p:0,available:1},{p:1,available:1}]);assert.equal(f.round.advance(4000,f.peers),null)
  assert.equal(f.round.place(f.peers[0],'A',4000),null)
})
test('chute exige coleta, contato e direção válidos e impacto é decidido no servidor',()=>{
  const f=fixture();f.move(0,[4,4]);f.round.place(f.peers[0],'A',0)
  assert.equal(f.round.kick(f.peers[1],'A','R',0),false)
  f.round.pickup(f.peers,1,{b:4,mutation:'buff'},0)
  assert.equal(f.round.kick(f.peers[1],'A','R',0),false)
  f.move(1,[4,4]);f.grid[4][6]={t:'I'};assert.ok(f.round.kick(f.peers[1],'A','R',0))
  f.move(0,[8,8]);f.move(1,[8,9])
  const out=f.round.advance(300,f.peers)!
  assert.deepEqual(out.blasts[0].axes,[4,5]);assert.equal(f.round.hasBomb('A'),false)
})
test('somente carregador autorizado arremessa; raio vírus é limitado',()=>{
  const f=fixture();f.move(0,[4,4]);f.round.pickup(f.peers,0,{b:2,mutation:'buff'},0);f.round.place(f.peers[0],'A',0)
  assert.equal(f.round.hold(f.peers[0],'A',0),false)
  f.round.pickup(f.peers,0,{b:3,mutation:'virus'},0);assert.ok(f.round.hold(f.peers[0],'A',1))
  assert.equal(f.round.fling(f.peers[1],'A','R',2),false)
  assert.ok(f.round.fling(f.peers[0],'A','R',2))
  const out=f.round.advance(2,f.peers)!
  assert.equal(out.bombs[0].reach,2);assert.equal(out.bombs[0].mode,'fling')
})
test('carregar bomba de raio zero preserva dano direto ao holder',()=>{
  const f=fixture();f.round.pickup(f.peers,0,{b:2,mutation:'virus'},0)
  f.round.pickup(f.peers,0,{b:3},0);f.round.place(f.peers[0],'A',0)
  assert.ok(f.round.hold(f.peers[0],'A',0));f.move(0,[4,4])
  const out=f.round.advance(6000,f.peers)!
  assert.deepEqual(out.blasts[0].damage,[]);assert.deepEqual(out.defeated,[0])
})
test('Adriana carimba padrão no momento de colocar, não quando detona',()=>{
  const f=fixture([3,0]);f.move(0,[4,4]);f.peers[0].rotationUntil=50
  f.round.place(f.peers[0],'A',0);f.move(0,[8,8])
  const out=f.round.advance(3000,f.peers)!
  assert.equal(out.blasts[0].diagonal,true);assert.ok(out.blasts[0].damage.some(a=>a[0]===3&&a[1]===3))
})
test('chuva força bomba e bola empurra uma única vez por evento',()=>{
  const f=fixture();f.round.place(f.peers[0],'A',0);f.move(0,[5,5])
  const pushed=new Set<string>()
  const out=f.round.fieldImpact(100,f.peers,[[0,0]],'roll','R',pushed)!
  assert.equal(out.bombs[0].x,32)
  assert.equal(f.round.fieldImpact(200,f.peers,[[0,1]],'roll','R',pushed),null)
  const blast=f.round.fieldImpact(300,f.peers,[[0,1]],'rain',undefined,new Set())!
  assert.deepEqual(blast.blasts[0].axes,[0,1])
})
test('fechamento impede eventos atrasados e salas não compartilham bombas ou estoque',()=>{
  const a=fixture(),b=fixture();a.round.place(a.peers[0],'A',0);b.round.place(b.peers[0],'A',0)
  a.round.close();assert.equal(a.round.advance(3000,a.peers),null);assert.equal(a.round.place(a.peers[0],'B',3000),null)
  assert.equal(b.round.advance(3000,b.peers)!.blasts.length,1)
})
test('parede súbita pode cancelar bomba da casa sem apagar outras',()=>{
  const f=fixture();f.round.place(f.peers[0],'A',0);f.round.place(f.peers[1],'B',0)
  assert.deepEqual(f.round.cancelAt([0,0],1)!.canceled,['A']);assert.equal(f.round.hasBomb('B'),true)
})

test('Distorção não permite colocar bomba nem carregar, mas preserva chute',()=>{
  const f=fixture([12,0]);f.move(0,[4,4]);f.move(1,[4,4])
  assert.equal(f.round.place(f.peers[0],'fake',0),null)
  f.round.place(f.peers[1],'A',0)
  f.round.pickup(f.peers,0,{b:3,mutation:'buff'},0)
  assert.equal(f.round.hold(f.peers[0],'A',0),false)
  f.round.pickup(f.peers,0,{b:4},0)
  assert.equal(f.round.kick(f.peers[0],'A','R',0),true)
})
test('onda: dano imediato poupa dono, respeita Frank e não queima bônus',()=>{
  const f=fixture([12,10,0]);f.move(0,[4,4]);f.move(1,[4,4]);f.move(2,[4,5])
  f.grid[4][4]={t:'B'}
  const out=f.round.waveImpact(10,f.peers,[4,4],0)!
  assert.deepEqual(out.frank,[1]);assert.deepEqual(out.defeated,[]);assert.equal(f.grid[4][4]?.t,'B')
  f.move(2,[4,4]);assert.equal(f.round.advance(20,f.peers),null)
})
test('onda força cadeia e explosões de bombas podem atingir Pibuwr',()=>{
  const f=fixture([12,0,0]);f.move(0,[4,4]);f.move(1,[4,5]);f.move(2,[4,6])
  f.round.place(f.peers[1],'A',0);f.round.place(f.peers[2],'B',0)
  const out=f.round.waveImpact(10,f.peers,[4,5],0)!
  assert.deepEqual(out.blasts.map(b=>b.id),['A','B']);assert.ok(out.defeated.includes(0))
  assert.ok(out.defeated.includes(1));assert.ok(out.defeated.includes(2))
  assert.deepEqual(out.stock,[{p:1,available:1},{p:2,available:1}])
})

test('Backtracking valida terreno vivo, bombas e adversários no servidor',()=>{
  const f=fixture([0,1]);f.move(0,[4,4]);f.move(1,[4,5])
  assert.equal(f.round.destinationSafe(0,81,73,f.peers),true)
  f.grid[4][4]={t:'D'};assert.equal(f.round.destinationSafe(0,81,73,f.peers),false)
  f.grid[4][4]=null;f.round.place(f.peers[0],'A',0)
  assert.equal(f.round.destinationSafe(0,81,73,f.peers),false)
  f.round.cancelAll(1);assert.equal(f.round.destinationSafe(0,97,73,f.peers),false)
  assert.equal(f.round.destinationSafe(0,81,73,f.peers),true)
})
