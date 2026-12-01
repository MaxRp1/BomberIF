import type { LabIntroMode } from './labIntro'
import { FIELD_STAGE } from './field'

export const FIELD_INTRO_STORAGE_KEY = 'bomberif.field-intro-seen.v1'
export const FIELD_INTRO_FIRST_DURATION_MS = 12000
export const FIELD_INTRO_REPEAT_DURATION_MS = 4000

export function fieldIntroModeForStage(stage:number, seen:boolean):LabIntroMode|null {
  if(stage!==FIELD_STAGE)return null
  return seen?'compact':'full'
}
export function fieldIntroDuration(mode:LabIntroMode):number {
  return mode==='full'?FIELD_INTRO_FIRST_DURATION_MS:FIELD_INTRO_REPEAT_DURATION_MS
}
