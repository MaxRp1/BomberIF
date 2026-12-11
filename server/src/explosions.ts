// Fase 1: núcleo determinístico, ainda NÃO conectado aos sockets de produção.
// O chamador fornece relógio e terreno do servidor, nunca dados brutos do cliente.
import type { BlastReach, TileAxes } from '../../shared/chainReaction'

export const EXPLOSION_WINDOW_MS = 500
export type ExplosionCell = Readonly<{ t: 'D' | 'I' | 'B' | 'O' }> | null
export type ExplosionGrid = ReadonlyArray<ReadonlyArray<ExplosionCell>>
export interface BlastTrace {
  directions: BlastReach
  damage: TileAxes[]
  destructible: TileAxes[]
  bonuses: TileAxes[]
}
export interface RegisteredExplosionBomb {
  id: string
  owner: number
  axes: TileAxes
  reach: number
  diagonal: boolean
  dueAt: number
  holder?: number
}
export interface ResolvedExplosion extends BlastTrace {
  id: string
  owner: number
  axes: TileAxes
  diagonal: boolean
  holder?: number
  at: number
  expiresAt: number
}
export interface ExplosionBatch {
  blasts: ResolvedExplosion[]
  destroyed: TileAxes[]
  burned: TileAxes[]
}
const cardinal = [
  ['up', -1, 0], ['right', 0, 1], ['down', 1, 0], ['left', 0, -1]
] as const
const diagonals = [[-1,-1],[-1,1],[1,1],[1,-1]] as const
const key = ([r,c]: TileAxes) => r + ',' + c
const copyAxes = ([r,c]: TileAxes): TileAxes => [r,c]
const validAxes = (a: TileAxes) => Array.isArray(a) && a.length === 2 &&
  a.every(n => Number.isSafeInteger(n) && n >= 0)
const validTime = (n: number) => Number.isSafeInteger(n) && n >= 0 && n <= Number.MAX_SAFE_INTEGER - EXPLOSION_WINDOW_MS
const validPlayer = (n: number) => Number.isInteger(n) && n >= 0 && n < 4
const unique = (cells: TileAxes[]) => [...new Map(cells.map(a => [key(a), a])).values()]
const inGrid = (grid: ExplosionGrid, a: TileAxes) => validAxes(a) && grid[a[0]]?.[a[1]] !== undefined

// O alcance inclui o centro. Destrutível recebe destruição, mas não dano;
// parede indestrutível e limite param o raio. Bônus e bombas não o bloqueiam.
export function traceExplosion(grid: ExplosionGrid, center: TileAxes, reach: number, diagonal = false): BlastTrace {
  const result: BlastTrace = {directions:{up:0,right:0,down:0,left:0},damage:[],destructible:[],bonuses:[]}
  if (!Number.isSafeInteger(reach) || reach <= 0 || !inGrid(grid,center)) return result
  const [r,c] = center
  const middle = grid[r][c]
  if (middle?.t === 'I') return result
  if (middle?.t === 'D') { result.destructible.push(copyAxes(center)); return result }
  result.damage.push(copyAxes(center))
  if (middle?.t === 'B') result.bonuses.push(copyAxes(center))
  const scan = (dr: number, dc: number): number => {
    let count = 1
    for (let step = 1; step < reach; step++) {
      const a: TileAxes = [r+dr*step,c+dc*step]
      if (!inGrid(grid,a)) break
      const block = grid[a[0]][a[1]]
      if (block?.t === 'I') break
      if (block?.t === 'D') { result.destructible.push(a); break }
      result.damage.push(a)
      if (block?.t === 'B') result.bonuses.push(a)
      count++
    }
    return count
  }
  if (diagonal) for (const [dr,dc] of diagonals) scan(dr,dc)
  else for (const [side,dr,dc] of cardinal) result.directions[side] = scan(dr,dc)
  return result
}

// Uma instância por rodada. Nenhum timer global; a integração futura chamará
// resolve no relógio do servidor e descartará a instância ao encerrar a rodada.
// IDs são únicos durante toda a rodada, inclusive depois de detonar/cancelar.
export class ExplosionRound {
  private readonly armed = new Map<string,RegisteredExplosionBomb>()
  private readonly seen = new Set<string>()
  private readonly active = new Map<string,ResolvedExplosion>()
  private closed = false

  register(bomb: RegisteredExplosionBomb): boolean {
    if (this.closed || typeof bomb.id !== 'string' || !bomb.id || bomb.id.length > 64 ||
        this.seen.has(bomb.id) || !validPlayer(bomb.owner) || !validAxes(bomb.axes) ||
        !Number.isSafeInteger(bomb.reach) || bomb.reach < 0 || !validTime(bomb.dueAt) ||
        typeof bomb.diagonal !== 'boolean' || (bomb.holder !== undefined && !validPlayer(bomb.holder))) return false
    this.seen.add(bomb.id)
    this.armed.set(bomb.id,{...bomb,axes:copyAxes(bomb.axes)})
    return true
  }

  // Coordenadas de movimento já calculadas pelo servidor. A física de chutes,
  // arremessos, carregamento e Campo não é implementada por este método.
  relocate(id: string, axes: TileAxes, holder?: number): boolean {
    const bomb = this.armed.get(id)
    if (!bomb || !validAxes(axes) || (holder !== undefined && !validPlayer(holder))) return false
    bomb.axes = copyAxes(axes)
    bomb.holder = holder
    return true
  }

  reschedule(id: string, dueAt: number): boolean {
    const bomb = this.armed.get(id)
    if (!bomb || !validTime(dueAt)) return false
    bomb.dueAt = dueAt
    return true
  }

  // Alteração de alcance após arremesso, calculada externamente pelo servidor.
  setReach(id: string, reach: number): boolean {
    const bomb = this.armed.get(id)
    if (!bomb || !Number.isSafeInteger(reach) || reach < 0) return false
    bomb.reach = reach
    return true
  }

  cancel(id: string): boolean { return this.armed.delete(id) }
  cancelAll(): string[] {
    const ids = [...this.armed.keys()].sort()
    this.armed.clear()
    return ids
  }
  nextDue(): number | undefined {
    let next: number | undefined
    for (const b of this.armed.values()) if (next === undefined || b.dueAt < next) next = b.dueAt
    return next
  }

  // Um lote usa o mesmo snapshot do terreno. Um bloco atingido protege
  // todos os raios deste lote; só o adaptador altera o terreno após o lote.
  // Decisão provisória para eliminar a dependência da ordem de rede/frames.
  // forcedIds: eventos autorizados pelo servidor, ex. impacto do Campo.
  resolve(now: number, grid: ExplosionGrid, forcedIds: readonly string[] = []): ExplosionBatch {
    const batch: ExplosionBatch = {blasts:[],destroyed:[],burned:[]}
    if (this.closed || !validTime(now)) return batch
    this.expire(now)
    const forced = new Set(forcedIds)
    const compare = (a: RegisteredExplosionBomb,b: RegisteredExplosionBomb) =>
      a.dueAt - b.dueAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
    const queue = [...this.armed.values()].filter(b => b.dueAt <= now || forced.has(b.id)).sort(compare)
    const scheduled = new Set(queue.map(b => b.id))
    for (let index=0;index<queue.length;index++) {
      const b=queue[index]
      // Remover antes de seguir a cascata: ciclos e timers antigos são inofensivos.
      if (!this.armed.delete(b.id)) continue
      const trace=traceExplosion(grid,b.axes,b.reach,b.diagonal)
      const blast: ResolvedExplosion = { ...trace,id:b.id,owner:b.owner,axes:copyAxes(b.axes),
        diagonal:b.diagonal,holder:b.holder,at:now,expiresAt:now+EXPLOSION_WINDOW_MS }
      batch.blasts.push(blast)
      batch.destroyed.push(...trace.destructible)
      batch.burned.push(...trace.bonuses)
      // Guardar cópia para impedir que o consumidor altere a janela de dano.
      this.active.set(b.id,{...blast,axes:copyAxes(blast.axes),directions:{...blast.directions},
        damage:blast.damage.map(copyAxes),destructible:blast.destructible.map(copyAxes),bonuses:blast.bonuses.map(copyAxes)})
      const affected=new Set(trace.damage.map(key))
      const targets=[...this.armed.values()].filter(other => !scheduled.has(other.id) && affected.has(key(other.axes))).sort(compare)
      for(const target of targets) { scheduled.add(target.id); queue.push(target) }
    }
    batch.destroyed=unique(batch.destroyed)
    batch.burned=unique(batch.burned)
    return batch
  }

  // Consulta geométrica da janela de 500 ms; imunidades, vida extra e
  // eliminação ainda serão tratadas no adaptador de combate, não aqui.
  damagingBombs(axes: TileAxes, now: number): string[] {
    if (this.closed || !validTime(now) || !validAxes(axes)) return []
    this.expire(now)
    return [...this.active.values()].filter(b => b.at <= now && b.damage.some(a => key(a) === key(axes))).map(b=>b.id)
  }
  private expire(now: number): void {
    for (const [id,blast] of this.active) if (blast.expiresAt <= now) this.active.delete(id)
  }
  close(): void {
    this.closed = true
    this.armed.clear()
    this.active.clear()
    this.seen.clear()
  }
}
