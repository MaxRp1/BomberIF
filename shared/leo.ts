export const LEO_SPRITE_ID=13
export const LEO_INVISIBLE_MS=10000
export const LEO_COOLDOWN_MS=30000
export const LEO_SELF_OPACITY=.35
export type LeoEndReason='bomb'|'hold'|'fling'|'stun'
export interface LeoStateDTO {
  roomId:string
  p:number
  activeMs:number
  readyInMs:number
  reason?:LeoEndReason|'unavailable'|'stunned'|'not-ready'|'cooldown'|'holding'
}
export function leoWindow(now:number) {
  return {activeUntil:now+LEO_INVISIBLE_MS,readyAt:now+LEO_INVISIBLE_MS+LEO_COOLDOWN_MS}
}
export function leoEnd(activeUntil:number,readyAt:number,now:number) {
  return activeUntil>now?{activeUntil:0,readyAt:now+LEO_COOLDOWN_MS}:{activeUntil,readyAt}
}
export function leoOpacity(spriteId:number,active:boolean,myself:boolean,until:number,now:number) {
  return spriteId===LEO_SPRITE_ID&&active&&until>now?(myself?LEO_SELF_OPACITY:0):1
}
export function characterSpritePath(spriteId:number):string {
  return '/sprites/chars/'+spriteId+(spriteId===LEO_SPRITE_ID?'.webp':'.png')
}
