// The tuning panel [TUNE-1]: with ?tune in the address, every number in tuning.json can be changed while playing.
// A change is written into the running game's setup, which the engine reads on its next tick. It is a tool for the
// owner's balance passes, so it is plain: a tab on the left edge, a list of groups, number boxes.
import tuningJson from '../data/tuning.json' with { type: 'json' }
import type { GameState, TuningOverride } from '../engine/types.ts'

const KEY = 'plate-tune'
type Groups = Record<string, Record<string, unknown>>

export function readTune(): TuningOverride {
  try { const j = JSON.parse(localStorage.getItem(KEY) ?? '{}') as unknown; return j && typeof j === 'object' && !Array.isArray(j) ? (j as TuningOverride) : {} } catch { return {} }
}

export function createTunePanel(host: HTMLElement, state: () => GameState): { changed(): TuningOverride } {
  const base = tuningJson as unknown as Groups
  const over = readTune() as unknown as Groups
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e }
  const tab = el('button', 'tune-tab', 'TUNE')
  tab.dataset.tune = 'tab'
  const panel = el('aside', 'tune-panel')
  panel.hidden = true
  const head = el('div', 'tune-head')
  const find = el('input'); find.type = 'search'; find.placeholder = 'find a number'; find.dataset.tune = 'find'
  const count = el('span', 'tune-count')
  const copy = el('button', '', 'COPY'); copy.dataset.tune = 'copy'
  const reset = el('button', '', 'RESET'); reset.dataset.tune = 'reset'
  const close = el('button', '', 'CLOSE'); close.dataset.tune = 'close'
  head.append(find, count, copy, reset, close)
  const list = el('div', 'tune-list')
  const out = el('textarea', 'tune-out'); out.readOnly = true; out.rows = 3; out.dataset.tune = 'out'
  panel.append(head, list, out)
  host.append(tab, panel)

  const rows: { row: HTMLElement; name: string; input: HTMLInputElement; g: string; k: string }[] = []
  const store = (): void => {
    try { localStorage.setItem(KEY, JSON.stringify(over)) } catch { /* storage refused: the change still holds for this page */ }
    const n = Object.values(over).reduce((a, g) => a + Object.keys(g).length, 0)
    count.textContent = n ? `${n} changed` : 'none changed'
    out.value = JSON.stringify(over)
  }
  const apply = (): void => { state().setup.tuning = JSON.parse(JSON.stringify(over)) as TuningOverride }
  for (const g of Object.keys(base)) {
    const group = base[g]
    if (!group || typeof group !== 'object') continue
    const keys = Object.keys(group).filter((k) => typeof group[k] === 'number')
    if (!keys.length) continue
    list.append(el('div', 'tune-group', g))
    for (const k of keys) {
      const row = el('label', 'tune-row')
      const input = el('input'); input.type = 'number'; input.step = 'any'; input.dataset.key = `${g}.${k}`
      const was = group[k] as number
      input.value = String((over[g]?.[k] as number | undefined) ?? was)
      row.classList.toggle('changed', over[g]?.[k] !== undefined)
      input.addEventListener('change', () => {
        const v = Number(input.value)
        if (!Number.isFinite(v) || v === was) { if (over[g]) { delete over[g][k]; if (!Object.keys(over[g]).length) delete over[g] } input.value = String(Number.isFinite(v) ? v : was) }
        else (over[g] ??= {})[k] = v
        row.classList.toggle('changed', over[g]?.[k] !== undefined)
        store(); apply()
      })
      // typing in a box is not playing: keys stay in the box
      for (const t of ['keydown', 'keyup'] as const) input.addEventListener(t, (e) => e.stopPropagation())
      row.append(el('span', '', k), input)
      list.append(row)
      rows.push({ row, name: `${g}.${k}`.toLowerCase(), input, g, k })
    }
  }
  for (const t of ['keydown', 'keyup'] as const) find.addEventListener(t, (e) => e.stopPropagation())
  find.addEventListener('input', () => { const q = find.value.trim().toLowerCase(); for (const r of rows) r.row.hidden = !!q && !r.name.includes(q) })
  tab.addEventListener('click', () => { panel.hidden = false; tab.hidden = true })
  close.addEventListener('click', () => { panel.hidden = true; tab.hidden = false })
  copy.addEventListener('click', () => { out.select(); void navigator.clipboard?.writeText(out.value).catch(() => undefined) })
  reset.addEventListener('click', () => {
    for (const g of Object.keys(over)) delete over[g]
    for (const r of rows) { r.input.value = String(base[r.g][r.k]); r.row.classList.remove('changed') }
    store(); apply()
  })
  // taps on the panel are not taps on the game
  for (const t of ['pointerdown', 'pointerup', 'pointermove', 'click', 'wheel'] as const) for (const n of [panel, tab]) n.addEventListener(t, (e) => e.stopPropagation())
  store()
  return { changed: () => JSON.parse(JSON.stringify(over)) as TuningOverride }
}
