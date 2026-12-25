// AUD-1..4: the manifest, the event-to-cue table, placement and the music rule. The engine that plays them needs a
// browser; tests/e2e/audio.spec.ts covers that.
import { describe, expect, it } from 'vitest'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import audio from '../../src/data/audio.json' with { type: 'json' }
import { cuesFor, musicFor, stride } from '../../src/client/audio/cues.ts'
import { placement } from '../../src/client/audio/engine.ts'
import { createGame } from '../../src/engine/index.ts'
import type { GameEvent, HitReport } from '../../src/engine/types.ts'

const pub = (f: string) => fileURLToPath(new URL('../../public/' + f, import.meta.url))
const ids = new Set(audio.sounds.map((s) => s.id))
const s = createGame({ levelId: 'test-corridor', seed: 1 })
const hit = (o: Partial<HitReport>): GameEvent => ({ type: 'hit', from: 'player', to: 'warden-1', move: 'batonL1', zone: 'torso', blocked: false, crit: false, raw: { blunt: 20 }, plateBefore: 'intact', plateAfter: 'intact', plateDamage: 10, flesh: 2, poise: 5, stance: 5, guardStamina: 0, killed: false, ...o })

describe('sound', () => {
  it('AUD-1 every enabled entry has its files, ids are unique, and nothing enabled is missing', () => {
    expect(ids.size).toBe(audio.sounds.length)
    const missing = [...audio.sounds.filter((x) => x.enabled).flatMap((x) => x.files), ...audio.music.filter((m) => m.enabled).map((m) => m.file)].filter((f) => !existsSync(pub(f)))
    expect(missing).toEqual([])
    for (const x of audio.sounds) { expect(x.gain).toBeGreaterThan(0); expect(x.gain).toBeLessThanOrEqual(1); expect(x.files.length).toBeGreaterThan(0) }
  })

  it('AUD-2 every event a player should hear has a cue that names a manifest entry', () => {
    const events: GameEvent[] = [
      { type: 'roll', dir: { x: 0, z: 1 } }, { type: 'backstep' }, { type: 'dodgeRefused', reason: 'stamina' }, { type: 'refused', what: 'attack', reason: 'stamina' },
      { type: 'swing', who: 'player', move: 'batonL1', kind: 'light' }, { type: 'swing', who: 'warden-1', move: 'wOverhead', kind: 'heavy' }, { type: 'swing', who: 'hound-1', move: 'bite', kind: 'light' },
      hit({}), hit({ plateBefore: 'exposed' }), hit({ plateBefore: 'exposed', raw: { slash: 20 } }), hit({ blocked: true }),
      { type: 'crack', who: 'warden-1', zone: 'head' }, { type: 'shear', who: 'warden-1', zone: 'head', drop: 'd1' }, { type: 'parry', who: 'player', from: 'warden-1' }, { type: 'guardBreak', who: 'warden-1' },
      { type: 'stim', healed: 40, left: 2 }, { type: 'weld', zone: 'head', restored: 10, left: 0 }, { type: 'felled', who: 'warden-1' }, { type: 'felled', who: 'hound-1' }, { type: 'death' },
      { type: 'shot', who: 'marks-1' }, { type: 'shotEnd', x: 0, z: 0, hit: false }, { type: 'door', id: 'shutter-row', how: 'opened' }, { type: 'door', id: 'panel-store', how: 'broken' }, { type: 'doorRefused', id: 'shutter-row' },
      { type: 'pickup', id: 'rivet-pass', item: 'rivet', n: 2 }, { type: 'salvage', plate: 'lineHelm', own: false }, { type: 'fitted', zone: 'head', plate: 'lineHelm' }, { type: 'rest', muster: 'ns-bay' },
      { type: 'tally', n: 10, from: 'warden-1' }, { type: 'tagDropped', tally: 10 }, { type: 'tagTaken', tally: 10 }, { type: 'bossStart', who: 'voss' }, { type: 'bossOrder', who: 'voss' },
      { type: 'command', what: 'level' }, { type: 'command', what: 'wear' }, { type: 'swap', weapon: 'Blade' }, { type: 'itemPick', item: 'weld' },
    ]
    const heard = new Set<string>()
    for (const e of events) {
      const cues = cuesFor(e, s)
      expect(cues.length, e.type).toBeGreaterThan(0)
      for (const c of cues) { expect(ids.has(c.id), `${e.type} -> ${c.id}`).toBe(true); heard.add(c.id) }
    }
    // the table reaches every effect but the two the client plays itself
    expect([...ids].filter((id) => !heard.has(id)).sort()).toEqual(['ambience', 'step'])
    expect(cuesFor(hit({}), s)[0].id).toBe('hit-plate')
    expect(cuesFor(hit({ plateBefore: 'exposed' }), s)[0].id).toBe('hit-flesh')
    expect(cuesFor(hit({ plateBefore: 'exposed', raw: { slash: 20, blunt: 2 } }), s)[0].id).toBe('hit-cut')
    expect(cuesFor(hit({ blocked: true }), s)[0].id).toBe('block')
    expect(cuesFor({ type: 'felled', who: 'hound-1' }, s)[0].id).toBe('hound-yelp')
  })

  it('AUD-3 others are heard from where they stand, the player at the ear, and footsteps follow the stride', () => {
    const w = s.targets.find((t) => t.id === 'warden-1')!
    expect(cuesFor({ type: 'swing', who: 'warden-1', move: 'wSwing1', kind: 'light' }, s)[0].at).toMatchObject({ x: w.pos.x, z: w.pos.z })
    expect(cuesFor({ type: 'swing', who: 'player', move: 'batonL1', kind: 'light' }, s)[0].at).toBeUndefined()
    const ear = { x: 0, y: 1.4, z: 0 }, right = { x: 1, z: 0 }
    expect(placement({ x: 6, y: 1.4, z: 0 }, ear, right).pan).toBeGreaterThan(0.5)
    expect(placement({ x: -6, y: 1.4, z: 0 }, ear, right).pan).toBeLessThan(-0.5)
    expect(placement({ x: 0, y: 1.4, z: 5 }, ear, right)).toEqual({ gain: 1, pan: 0 })
    expect(placement({ x: 0, y: 1.4, z: 60 }, ear, right).gain).toBeLessThan(0.4)
    // a walk steps about every 0.8 m, a sprint takes longer strides, and standing or rolling resets the count
    let c = 0, steps = 0
    for (let i = 0; i < 100; i++) { const r = stride(c, 0.05, true, false); c = r.carried; if (r.step) steps++ }
    expect(steps).toBe(6)
    c = 0; let run = 0
    for (let i = 0; i < 100; i++) { const r = stride(c, 0.05, true, true); c = r.carried; if (r.step) run++ }
    expect(run).toBe(4)
    expect(stride(0.7, 0.3, false, false)).toEqual({ carried: 0, step: false })
  })

  it('AUD-4 the music follows the moment', () => {
    const base = { screen: 'play' as const, boss: 'idle' as const, fighting: false, dead: false, sinceWon: -1 }
    expect(musicFor({ ...base, screen: 'title' })).toBeNull()
    expect(musicFor(base)).toBe('explore')
    expect(musicFor({ ...base, fighting: true })).toBe('fight')
    expect(musicFor({ ...base, boss: 'fight', fighting: true })).toBe('boss')
    expect(musicFor({ ...base, boss: 'won', sinceWon: 3 })).toBe('victory')
    expect(musicFor({ ...base, boss: 'won', sinceWon: 30 })).toBe('explore')
    expect(musicFor({ ...base, dead: true, fighting: true })).toBe('defeat')
    expect(musicFor({ ...base, screen: 'muster' })).toBe('muster')
    expect(musicFor({ ...base, screen: 'pause', fighting: true })).toBe('fight')
    const states = new Set(audio.music.map((m) => m.state))
    for (const st of ['explore', 'fight', 'boss', 'muster', 'victory', 'defeat']) expect(states.has(st), st).toBe(true)
  })
})
