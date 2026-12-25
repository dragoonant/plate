// What the game sounds like [AUD-2, AUD-3]: each engine event becomes zero or more cues, placed where it happened.
// Pure: no audio here, so the mapping is unit-tested. The ids are entries of src/data/audio.json.
import type { GameEvent, GameState } from '../../engine/types.ts'
import type { MusicState, Vec3 } from './engine.ts'

export interface Cue { id: string; at?: Vec3; gain?: number; rate?: number }

const EAR_Y = 1.4

/** Where somebody named in an event stands (the player or a target), or nowhere if they are gone. */
function where(s: GameState, who: string): Vec3 | undefined {
  if (who === 'player') return undefined // at the ear
  const t = s.targets.find((q) => q.id === who)
  return t ? { x: t.pos.x, y: EAR_Y, z: t.pos.z } : undefined
}
const kindOf = (s: GameState, who: string): string => s.targets.find((q) => q.id === who)?.kind ?? 'player'

export function cuesFor(e: GameEvent, s: GameState): Cue[] {
  switch (e.type) {
    case 'roll': case 'backstep': return [{ id: 'roll' }]
    case 'dodgeRefused': case 'refused': case 'doorRefused': case 'lockNone': return [{ id: 'refuse' }]
    case 'swing': {
      if (kindOf(s, e.who) === 'hound') return [{ id: 'hound-bark', at: where(s, e.who) }]
      return [{ id: e.kind === 'heavy' ? 'swing-heavy' : 'swing-light', at: where(s, e.who) }]
    }
    case 'hit': {
      const at = where(s, e.to) ?? where(s, e.from)
      if (e.blocked) return [{ id: 'block', at }]
      const out: Cue[] = []
      if (e.plateBefore !== 'exposed') out.push({ id: 'hit-plate', at, gain: e.crit ? 1.2 : 1 })
      else out.push({ id: (e.raw.slash ?? 0) + (e.raw.pierce ?? 0) > (e.raw.blunt ?? 0) ? 'hit-cut' : 'hit-flesh', at, gain: e.crit ? 1.2 : 1 })
      return out
    }
    case 'crack': return [{ id: 'crack', at: where(s, e.who) }]
    case 'shear': return [{ id: 'shear', at: where(s, e.who) }]
    case 'parry': return [{ id: 'parry', at: where(s, e.who) ?? where(s, e.from) }]
    case 'guardBreak': return [{ id: 'guard-break', at: where(s, e.who) }]
    case 'stim': return [{ id: 'stim' }]
    case 'weld': return [{ id: 'weld' }]
    case 'felled': return [{ id: kindOf(s, e.who) === 'hound' ? 'hound-yelp' : 'felled', at: where(s, e.who) }]
    case 'death': return [{ id: 'death' }]
    case 'shot': return [{ id: 'bolt-shot', at: where(s, e.who) }]
    case 'shotEnd': return e.hit ? [] : [{ id: 'bolt-hit', at: { x: e.x, y: EAR_Y, z: e.z } }]
    case 'door': return [{ id: e.how === 'broken' ? 'door-panel' : 'door-shutter' }]
    case 'pickup': return [{ id: 'pickup' }]
    case 'salvage': return [{ id: 'salvage' }]
    case 'fitted': return [{ id: 'fitted' }]
    case 'rest': return [{ id: 'rest' }]
    case 'tally': return [{ id: 'tally' }]
    case 'tagDropped': case 'tagTaken': return [{ id: 'tag' }]
    case 'bossStart': return [{ id: 'gate-slam' }]
    case 'bossOrder': return [{ id: 'whistle', at: where(s, e.who) }]
    case 'command': return [{ id: e.what === 'level' || e.what === 'upgrade' || e.what === 'reforge' ? 'level' : 'ui-confirm' }]
    case 'swap': case 'itemPick': return [{ id: 'ui-move' }]
    default: return []
  }
}

export interface MusicInput {
  screen: 'title' | 'play' | 'pause' | 'muster'
  boss: GameState['boss']
  /** somebody is fighting the player */
  fighting: boolean
  dead: boolean
  /** seconds since the boss fell, or -1 */
  sinceWon: number
}

/** The track for the moment [AUD-4]. */
export function musicFor(i: MusicInput): MusicState | null {
  if (i.screen === 'title') return null
  if (i.screen === 'muster') return 'muster'
  if (i.dead) return 'defeat'
  if (i.sinceWon >= 0 && i.sinceWon < 20) return 'victory'
  if (i.boss === 'fight') return 'boss'
  return i.fighting ? 'fight' : 'explore'
}

/** A footstep is due each time the player has covered a stride on foot [AUD-3]. Returns the distance carried over. */
export function stride(carried: number, moved: number, onFoot: boolean, sprinting: boolean): { carried: number; step: boolean } {
  if (!onFoot) return { carried: 0, step: false }
  const len = sprinting ? 1.25 : 0.82
  const d = carried + moved
  return d >= len ? { carried: d - len, step: true } : { carried: d, step: false }
}
