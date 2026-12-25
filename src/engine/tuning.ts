// Tuning and level lookup. Every number the engine uses comes from here [ARCH-6].
import tuningJson from '../data/tuning.json' with { type: 'json' }
import levelsJson from '../data/levels.json' with { type: 'json' }
import type { LevelDef, LoadTier, Setup, Tuning } from './types.ts'
export type { Setup }

const cache = new Map<string, Tuning>()
const isPlainObject = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v)

/** [ARCH-1] Defaults merged per group with `setup.tuning` (arrays are replaced whole). Cached per override set. */
export function resolveTuning(setup: Pick<Setup, 'tuning'>): Tuning {
  const over = isPlainObject(setup.tuning) ? (setup.tuning as Record<string, unknown>) : {}
  const key = JSON.stringify(over)
  const hit = cache.get(key)
  if (hit) return hit
  const base = structuredClone(tuningJson) as Record<string, unknown>
  delete base.$comment
  for (const g of Object.keys(over)) {
    const v = over[g]
    if (isPlainObject(v) && isPlainObject(base[g])) base[g] = { ...(base[g] as object), ...structuredClone(v) }
  }
  const t = base as unknown as Tuning
  cache.set(key, t)
  return t
}

const levels = new Map<string, LevelDef>((levelsJson.levels as unknown as LevelDef[]).map((l) => [l.id, l]))
export const levelIds = (): string[] => [...levels.keys()]
export const defaultLevelId = (): string => levelIds()[0]
/** An unknown id falls back to the first level, so a stale save or a bad setup never throws [ARCH-2]. */
export function getLevel(id: string): LevelDef {
  return levels.get(id) ?? levels.get(defaultLevelId())!
}

const TIERS: readonly LoadTier[] = ['light', 'standard', 'heavy', 'over']
/** [LOAD-1] 0 light, 1 standard, 2 heavy, 3 over. */
export function loadTierIndex(T: Tuning, load: number): number {
  if (load > T.load.overFrom) return 3
  if (load >= T.load.heavyFrom) return 2
  if (load >= T.load.lightBelow) return 1
  return 0
}
export const loadTier = (T: Tuning, load: number): LoadTier => TIERS[loadTierIndex(T, load)]

const doored = new Map<string, LevelDef>()
/** [DOOR-1] The level with its closed doors standing as solids. Cached per set of open doors. */
export function levelWith(L: LevelDef, open: readonly string[]): LevelDef {
  if (!L.doors || L.doors.length === 0) return L
  const key = L.id + '|' + L.doors.filter((d) => open.includes(d.id)).map((d) => d.id).join(',')
  let hit = doored.get(key)
  if (!hit) {
    hit = { ...L, solids: [...L.solids, ...L.doors.filter((d) => !open.includes(d.id)).map((d) => ({ id: d.id, x0: d.x0, z0: d.z0, x1: d.x1, z1: d.z1, h: d.h }))] }
    doored.set(key, hit)
  }
  return hit
}
/** [UI-9] The name of the place a point is in. */
export function areaName(L: LevelDef, x: number, z: number): string {
  for (const a of L.areas ?? []) if (x >= a.x0 && x <= a.x1 && z >= a.z0 && z <= a.z1) return a.name
  return L.name
}
