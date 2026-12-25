import { describe, expect, it } from 'vitest'
import { SAVE_KEY, SAVE_VERSION, makeEnvelope, parseSave, ago } from '../../src/client/save.ts'
import { game, run } from './helpers.ts'

describe('save', () => {
  it('SAV-1 the envelope names the game, the version, the time, a summary and the state itself, under plate-save', () => {
    const s = game(); s.player.pos = { x: 4.5, z: 6 }
    run(s, { interact: true }, 120)
    const env = makeEnvelope(s, 1234)
    expect(SAVE_KEY).toBe('plate-save')
    expect(env).toMatchObject({ game: 'plate', version: SAVE_VERSION, savedAt: 1234 })
    expect(env.summary).toEqual({ place: 'Sub-basement B-03', muster: 'B-03 Duty Station', rests: 1, seconds: 2 })
    expect(env.snapshot).toBe(s)
    const back = parseSave(JSON.stringify(env))
    expect(back && back.ok && back.save.snapshot).toEqual(s)
  })

  it('SAV-4 damaged, foreign, other-version and incomplete saves are refused with a reason', () => {
    const env = makeEnvelope(game(), 1)
    const reason = (text: string) => { const r = parseSave(text); return r && !r.ok ? r.reason : 'accepted' }
    expect(parseSave(null)).toBeNull()
    expect(parseSave('')).toBeNull()
    expect(reason('{not json')).toMatch(/damaged/)
    expect(reason(JSON.stringify({ ...env, game: 'project-vanguard' }))).toMatch(/different game/)
    expect(reason('7')).toMatch(/different game/)
    expect(reason(JSON.stringify({ ...env, version: 99 }))).toMatch(/another version .*v99/)
    expect(reason(JSON.stringify({ ...env, snapshot: { v: 1 } }))).toMatch(/incomplete/)
    expect(reason(JSON.stringify({ ...env, snapshot: { ...env.snapshot, player: { ...env.snapshot.player, pos: { x: null, z: 0 } } } }))).toMatch(/incomplete/)
    expect(reason(JSON.stringify({ ...env, snapshot: { ...env.snapshot, setup: { levelId: 'gone', seed: 1 } } }))).toMatch(/no longer in the game \(gone\)/)
    expect(ago(30_000)).toBe('just now'); expect(ago(600_000)).toBe('10 min ago'); expect(ago(7_200_000)).toBe('2 h ago')
  })
})
