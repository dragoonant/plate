// Save and Continue [SAV-1..4]. One slot under `plate-save`. The snapshot is the plain-JSON state and is what reopens.
// Never silent: every refusal says why and offers to discard.
import type { GameState } from '../engine/types.ts'
import type { SaveSummary } from '../engine/query.ts'
import { query } from '../engine/query.ts'
import { levelIds } from '../engine/tuning.ts'

export const SAVE_KEY = 'plate-save'
export const SAVE_VERSION = 3

export interface SaveEnvelope { game: 'plate'; version: number; savedAt: number; summary: SaveSummary; snapshot: GameState }
export type SaveRead = { ok: true; save: SaveEnvelope } | { ok: false; reason: string } | null

export let storageError: string | null = null

/** [SAV-1] */
export function makeEnvelope(state: GameState, now: number): SaveEnvelope {
  return { game: 'plate', version: SAVE_VERSION, savedAt: now, summary: query.saveSummary(state), snapshot: state }
}

/** [SAV-4] Reads stored text: null for nothing there, a reason for anything that cannot be continued. */
export function parseSave(text: string | null): SaveRead {
  if (!text) return null
  let raw: unknown
  try { raw = JSON.parse(text) } catch { return { ok: false, reason: 'The saved duty could not be read (the save data is damaged).' } }
  const env = raw as Partial<SaveEnvelope> | null
  if (!env || typeof env !== 'object' || env.game !== 'plate') return { ok: false, reason: 'The save in this slot belongs to a different game.' }
  if (env.version !== SAVE_VERSION) return { ok: false, reason: `The save is from another version of the game (save v${String(env.version)}, game v${SAVE_VERSION}).` }
  const snap = env.snapshot as Partial<GameState> | undefined
  const p = snap?.player
  const whole = !!snap && snap.v === 3 && Array.isArray(snap.doors) && Array.isArray(snap.shots) && !!p && !!p.attrs && Array.isArray(snap.drops) && !!p && !!p.plates && !!snap.setup && !!p && !!p.pos && !!p.vel && !!p.held && Array.isArray(snap.targets) && Array.isArray(snap.lit) && Array.isArray(snap.rng) && !!snap.respawn && !!snap.stats
    && [p.pos.x, p.pos.z, p.yaw, p.hp, p.stamina, snap.tick].every((n) => typeof n === 'number' && Number.isFinite(n))
  if (!whole || !env.summary || typeof env.savedAt !== 'number') return { ok: false, reason: 'The saved duty is incomplete.' }
  if (!levelIds().includes(snap!.setup!.levelId)) return { ok: false, reason: `The saved duty is in a place that is no longer in the game (${String(snap!.setup!.levelId)}).` }
  return { ok: true, save: env as SaveEnvelope }
}

export function writeSave(state: GameState): boolean {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(makeEnvelope(state, Date.now())))
    storageError = null
    return true
  } catch (e) {
    storageError = `Saving is off: this browser refused storage (${e instanceof Error ? e.name : 'unknown error'}).`
    return false
  }
}

export function clearSave(): void {
  try { localStorage.removeItem(SAVE_KEY) } catch { /* storage refused; nothing to clear */ }
}

export function readSave(): SaveRead {
  let text: string | null
  try { text = localStorage.getItem(SAVE_KEY) } catch (e) {
    storageError = `Saving is off: this browser refused storage (${e instanceof Error ? e.name : 'unknown error'}).`
    return null
  }
  return parseSave(text)
}

export function ago(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000))
  if (s < 60) return 'just now'
  const m = Math.round(s / 60)
  if (m < 60) return `${m} min ago`
  const h = Math.round(m / 60)
  if (h < 48) return `${h} h ago`
  return `${Math.round(h / 24)} days ago`
}
