// Tuning and level lookup. Every number the engine uses comes from here [ARCH-6].
import tuningJson from '../data/tuning.json' with { type: 'json' }
import levelsJson from '../data/levels.json' with { type: 'json' }
import type { LevelDef, LoadTier, Setup, Tuning } from './types.ts'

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
export const setupLoad = (T: Tuning, setup: Setup): number => (typeof setup.load === 'number' && Number.isFinite(setup.load) && setup.load >= 0 ? setup.load : T.load.default)
