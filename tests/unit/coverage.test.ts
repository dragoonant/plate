// Every rule id in the spec is named by at least one test, unit or end-to-end; and the look check of UI-5.
import { describe, expect, it } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8')
const testFiles = (rel: string) => readdirSync(new URL(rel, import.meta.url)).filter((f) => /\.(test|spec)\.ts$/.test(f)).map((f) => read(rel + f))

describe('spec coverage', () => {
  it('every spec rule id appears in a test name', () => {
    const ids = [...new Set([...read('../../docs/spec/10-rules.md').matchAll(/^- \*\*([A-Z]+-\d+)\*\*/gm)].map((m) => m[1]))]
    expect(ids.length).toBeGreaterThan(50)
    const titles = [...testFiles('./'), ...testFiles('../e2e/')].flatMap((src) => [...src.matchAll(/\b(?:it|test)\(\s*[`'"]([^\n]*)/g)].map((m) => m[1]))
    const missing = ids.filter((id) => !titles.some((t) => new RegExp(`\\b${id}\\b`).test(t)))
    expect(missing).toEqual([])
  })

  it('UI-5 the stylesheet uses none of the sibling games typefaces or palette colours', () => {
    const css = read('../../src/style.css').toLowerCase()
    // project-vanguard ("reactor-sync cockpit") and project-x ("precinct dispatch"), read 2026-12-24
    const fonts = ['bahnschrift', 'din alternate', 'arial narrow', 'ui-monospace', 'cascadia', 'sf mono', 'consolas', 'liberation mono', 'system-ui', 'segoe ui']
    const colours = ['#9fe8ff', '#fff2d8', '#fff3df', '#ffb35c', '#ffb347', '#c9c2ae', '#ffd27a', '#ff8a5a', '#ff5a3a', '#ff4a2a', '#b9b19c', '#0b0d10', '#5ff3e0',
      '#2a3330', '#36423d', '#1b2420', '#05070a', '#7a2a22', '#3a4152', '#26302c', '#0a0e0d', '#ffc233', '#ffb000', '#ff8a1f', '#ff1f4b']
    expect(fonts.filter((f) => css.includes(f))).toEqual([])
    expect(colours.filter((c) => css.includes(c))).toEqual([])
    // and nothing glows: the concept allows no blur shadows or text glow
    expect(css).not.toMatch(/text-shadow:[^;]*\d+px\s+\d+px\s+[1-9]\d*px/)
    expect(css).not.toMatch(/backdrop-filter|blur\(/)
    // the concept's own faces are the ones in use
    expect(css).toContain('saira stencil one')
    expect(css).toContain('courier prime')
  })
})
