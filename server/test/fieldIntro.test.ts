import assert from 'node:assert/strict'
import test from 'node:test'
import { FIELD_INTRO_STORAGE_KEY,FIELD_INTRO_FIRST_DURATION_MS,FIELD_INTRO_REPEAT_DURATION_MS,fieldIntroModeForStage,fieldIntroDuration } from '../../shared/fieldIntro'
import { LAB_INTRO_STORAGE_KEY,labIntroModeForStage,mayAnnounceRoundReady } from '../../shared/labIntro'

test('Campo usa tutorial completo na primeira visita e compacto nas demais',()=>{
  assert.equal(fieldIntroModeForStage(0,false),'full')
  assert.equal(fieldIntroModeForStage(0,true),'compact')
})
test('Campo não interfere no aviso do Laboratório nem no Refeitório',()=>{
  for(const seen of [true,false]){
    assert.equal(fieldIntroModeForStage(1,seen),null)
    assert.equal(fieldIntroModeForStage(2,seen),null)
    assert.equal(labIntroModeForStage(0,seen),null)
    assert.equal(labIntroModeForStage(1,seen),seen?'compact':'full')
  }
})
test('histórico de visita independente e tempos próprios de leitura',()=>{
  assert.notEqual(FIELD_INTRO_STORAGE_KEY,LAB_INTRO_STORAGE_KEY)
  assert.equal(fieldIntroDuration('full'),12000)
  assert.equal(fieldIntroDuration('compact'),4000)
  assert.equal(FIELD_INTRO_FIRST_DURATION_MS,12000)
  assert.equal(FIELD_INTRO_REPEAT_DURATION_MS,4000)
})
test('ready exige recursos e conclusão do aviso e só pode ser emitido uma vez',()=>{
  for(const loaded of [false,true])for(const finished of [false,true])for(const announced of [false,true]){
    assert.equal(mayAnnounceRoundReady(loaded,finished,announced),loaded&&finished&&!announced)
  }
})
