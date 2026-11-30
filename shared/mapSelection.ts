import { STAGES } from './constants'
export type MapChoice = number|null
export function validMapChoice(value:unknown):value is MapChoice {
  return value===null||(typeof value==='number'&&Number.isInteger(value)&&value>=0&&value<STAGES)
}
export function resolveMapChoice(choice:MapChoice,random:()=>number=Math.random):number {
  return choice===null?Math.floor(random()*STAGES):choice
}
export function lobbyHost<T extends {socketId:string}>(players:readonly T[]):string|null {
  return players[0]?.socketId??null
}
