import assert from 'node:assert/strict'
import test from 'node:test'
import { createCombatPlayer, availableBombs, reserveBomb, releaseBomb, applyCombatPickup,
  canHoldCombatBomb,combatFlingReach,cleanseCombatPenalties,applyBombDamage } from '../src/combatInventory'
import { createMovingBomb,startBombKick,stepBombMotion,bombAxes,holdMovingBomb,flingMovingBomb,
  pushMovingBomb,detonationAxes } from '../src/bombMotion'
import type { ExplosionCell } from '../src/explosions'
const grid=()=>Array.from({length:11},()=>Array<ExplosionCell>(13).fill(null))
test('estoque autoritativo não aceita segunda bomba sem capacidade e só devolve uma vez',()=>{
  const p=createCombatPlayer(0,0)
  assert.equal(reserveBomb(p,'A',0)?.reach,2);assert.equal(availableBombs(p),0)
  assert.equal(reserveBomb(p,'B',0),null);assert.ok(releaseBomb(p,'A'));assert.equal(releaseBomb(p,'A'),false)
  assert.equal(availableBombs(p),1)
})
test('bomba extra coletada e copiada aumenta capacidade sem duplicar coleta do Adriano',()=>{
  const a=createCombatPlayer(0,9),b=createCombatPlayer(1,9)
  applyCombatPickup([a,b],0,1,{b:1},0)
  assert.equal(a.capacity,2);assert.equal(b.capacity,2)
})
test('Função Linear buff, vírus temporário e alcance restaurado',()=>{
  const p=createCombatPlayer(0,0),a=createCombatPlayer(1,9)
  applyCombatPickup([p,a],0,1,{b:2,mutation:'buff'},0)
  applyCombatPickup([p,a],0,1,{b:2,mutation:'virus'},10)
  assert.equal(reserveBomb(p,'A',10)?.reach,0);releaseBomb(p,'A')
  assert.equal(reserveBomb(p,'B',10010)?.reach,5)
  assert.equal(reserveBomb(a,'C',10)?.reach,5)
})
test('Proença e Victor mantêm temporizadores derivados do sprite',()=>{
  assert.equal(reserveBomb(createCombatPlayer(0,2),'A',0)?.fuseMs,1500)
  assert.equal(reserveBomb(createCombatPlayer(0,5),'A',0,()=>0.99)?.fuseMs,4500)
})
test('Troca de Dados normal, buff e vírus respeitam dono e alcance',()=>{
  const p=createCombatPlayer(0,0)
  assert.equal(canHoldCombatBomb(p,0),false)
  applyCombatPickup([p],0,1,{b:3},0);assert.equal(canHoldCombatBomb(p,0),true);assert.equal(canHoldCombatBomb(p,1),false)
  applyCombatPickup([p],0,1,{b:3,mutation:'buff'},0);assert.equal(canHoldCombatBomb(p,1),true)
  applyCombatPickup([p],0,1,{b:3,mutation:'virus'},0);assert.equal(canHoldCombatBomb(p,1),false)
  assert.equal(combatFlingReach(p,8),2);assert.equal(combatFlingReach(p,0),0)
})
test('Cache preserva modalidades positivas mais fortes de Troca e Chute',()=>{
  const p=createCombatPlayer(0,0),a=createCombatPlayer(1,9)
  for(const b of [3,4] as const)applyCombatPickup([a,p],1,1,{b,mutation:'buff'},0)
  for(const b of [3,4] as const)applyCombatPickup([a,p],0,1,{b},10)
  assert.equal(a.holdMode,'buff');assert.equal(a.kickMode,'buff')
})
test('Firewall buff protege por 6s; normal e vírus não protegem',()=>{
  for(const mutation of ['normal','virus'] as const){
    const p=createCombatPlayer(0,0);applyCombatPickup([p],0,1,{b:7,mutation},0)
    assert.equal(applyBombDamage(p,1),'defeat')
  }
  const p=createCombatPlayer(0,0);applyCombatPickup([p],0,1,{b:7,mutation:'buff'},0)
  assert.equal(applyBombDamage(p,5999),'immune');assert.equal(applyBombDamage(p,6000),'defeat')
})
test('Firewall buff de cache não é substituído por normal',()=>{
  const p=createCombatPlayer(0,0),a=createCombatPlayer(1,9)
  applyCombatPickup([p,a],1,1,{b:7,mutation:'buff'},0)
  applyCombatPickup([p,a],0,1,{b:7},1000)
  assert.equal(a.firewallMode,'buff');assert.equal(a.firewallUntil,6000)
})
test('Frank não consome vida extra com Firewall e proteção não reinicia',()=>{
  const p=createCombatPlayer(0,10);applyCombatPickup([p],0,1,{b:7,mutation:'buff'},0)
  assert.equal(applyBombDamage(p,1000),'immune');assert.equal(p.frankUsed,false)
  assert.equal(applyBombDamage(p,6000),'extra-life');assert.equal(applyBombDamage(p,7499),'immune')
  assert.equal(p.protectedUntil,7500);assert.equal(applyBombDamage(p,7500),'defeat')
  assert.equal(applyBombDamage(p,7501),'inactive')
})
test('Joselice limpa supressão e vírus sem apagar alcance ou prolongar Firewall',()=>{
  const p=createCombatPlayer(0,6)
  applyCombatPickup([p],0,1,{b:2,mutation:'buff'},0)
  for(const b of [2,3,4,7] as const)applyCombatPickup([p],0,1,{b,mutation:'virus'},10)
  assert.ok(cleanseCombatPenalties(p,100))
  assert.equal(p.linear.baseReach,5);assert.equal(p.linear.virusUntil,0)
  assert.equal(p.holdMode,null);assert.equal(p.kickMode,'normal');assert.equal(p.firewallMode,'normal');assert.equal(p.firewallUntil,6010)
})
test('chute normal anda duas casas, reseta timer e para em outra bomba',()=>{
  const g=grid(),b=createMovingBomb('A',0,[5,5],3000,0),other=createMovingBomb('B',1,[5,7],3000,0)
  assert.ok(startBombKick(b,'R','normal',1,g,[other],100))
  for(let i=0;i<10;i++)stepBombMotion(b,g,[other],[])
  assert.deepEqual(bombAxes(b),[5,6]);assert.equal(b.mode,'stationary');assert.equal(b.dueAt,3100)
})
test('chute vírus conserva timer original',()=>{
  const b=createMovingBomb('A',0,[5,5],1500,0),g=grid()
  assert.ok(startBombKick(b,'U','virus',1,g,[],100))
  for(let i=0;i<20;i++)stepBombMotion(b,g,[],[])
  assert.deepEqual(bombAxes(b),[3,5]);assert.equal(b.dueAt,1500)
})
test('chute buff detecta impacto sem receber coordenada de cliente',()=>{
  const b=createMovingBomb('A',0,[5,5],3000,0),g=grid();g[5][8]={t:'D'}
  startBombKick(b,'R','buff',1,g,[],100)
  let impact=false
  for(let i=0;i<30&&!impact;i++)impact=stepBombMotion(b,g,[],[]).impact
  assert.equal(impact,true);assert.deepEqual(bombAxes(b),[5,7]);assert.equal(b.mode,'stationary')
})
test('chute buff para antes de jogador vivo',()=>{
  const b=createMovingBomb('A',0,[5,5],3000,0),g=grid()
  startBombKick(b,'R','buff',0,g,[],100)
  const p={index:1,x:113,y:89,alive:true}
  assert.equal(stepBombMotion(b,g,[],[p]).impact,true)
  assert.deepEqual(bombAxes(b),[5,5])
})
test('carregamento segue posição do holder e dobra tempo-base',()=>{
  const b=createMovingBomb('A',0,[5,5],2000,0),g=grid(),p={index:1,x:97,y:89,alive:true}
  assert.ok(holdMovingBomb(b,p,100));assert.equal(b.dueAt,4100)
  p.x=113;stepBombMotion(b,g,[],[p]);assert.equal(b.x,113);assert.equal(b.y,80)
  assert.deepEqual(detonationAxes(b),[5,6])
})
test('arremesso preserva tempo-base, atravessa bloco e procura célula livre',()=>{
  const b=createMovingBomb('A',0,[5,5],1500,0),g=grid(),p={index:0,x:97,y:89,alive:true}
  holdMovingBomb(b,p,0);g[5][7]={t:'I'}
  assert.ok(flingMovingBomb(b,p,'R',100));assert.equal(b.dueAt,1600)
  for(let i=0;i<40&&b.mode==='fling';i++)stepBombMotion(b,g,[],[])
  assert.equal(b.mode,'stationary');assert.deepEqual(bombAxes(b),[5,8])
})
test('arremesso na borda dá a volta sem acessar fora da matriz',()=>{
  const b=createMovingBomb('A',0,[5,12],3000,0),g=grid(),p={index:0,x:209,y:89,alive:true}
  holdMovingBomb(b,p,0);flingMovingBomb(b,p,'R',0)
  for(let i=0;i<40&&b.mode==='fling';i++)stepBombMotion(b,g,[],[])
  assert.equal(b.mode,'stationary');assert.deepEqual(bombAxes(b),[5,0])
})
test('Campo empurra exatamente uma casa sem resetar timer ou entrar em bônus',()=>{
  const b=createMovingBomb('A',0,[5,5],3000,0),g=grid()
  assert.ok(pushMovingBomb(b,'D',g,[],[]));assert.deepEqual(bombAxes(b),[6,5])
  assert.equal(b.dueAt,3000);g[7][5]={t:'B'}
  assert.equal(pushMovingBomb(b,'D',g,[],[]),false)
})
test('holder eliminado solta bomba em vez de manter posição fantasma',()=>{
  const b=createMovingBomb('A',0,[5,5],3000,0),g=grid(),p={index:0,x:97,y:89,alive:true}
  holdMovingBomb(b,p,0);p.alive=false;stepBombMotion(b,g,[],[p])
  assert.equal(b.mode,'stationary');assert.equal(b.holder,undefined)
})
