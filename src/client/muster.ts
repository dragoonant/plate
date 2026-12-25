// The Muster Point sheet [MUS-5, MENU-1]: level up, travel, plates, canisters and the workbench. It shows what
// query.muster says and sends commands; it does no rules maths.
import type { MusterMenu } from '../engine/query.ts'
import type { Command } from '../engine/types.ts'

export type MusterTab = 'level' | 'plates' | 'bench' | 'stims' | 'travel'
const TABS: [MusterTab, string][] = [['level', 'LEVEL'], ['plates', 'PLATES'], ['bench', 'BENCH'], ['stims', 'CANISTERS'], ['travel', 'TRAVEL']]

export interface MusterView {
  tab: MusterTab
  render(m: MusterMenu): void
  setTab(t: MusterTab): void
  note(text: string): void
}

export function createMuster(root: HTMLElement): MusterView {
  const q = <T extends HTMLElement>(sel: string) => root.querySelector<T>(sel)!
  const name = q('[data-m-name]'), tally = q('[data-m-tally]'), level = q('[data-m-level]'), stock = q('[data-m-stock]'), load = q('[data-m-load]')
  const tabs = q('[data-m-tabs]'), body = q('[data-m-body]'), noteEl = q('[data-m-note]')
  const btn = (title: string, sub: string, attrs: Record<string, string>, off = false): HTMLButtonElement => {
    const b = document.createElement('button')
    const a = document.createElement('span'); a.textContent = title
    const s = document.createElement('span'); s.className = 'sub'; s.textContent = sub
    b.append(a, s)
    for (const [k, v] of Object.entries(attrs)) b.dataset[k] = v
    b.classList.toggle('off', off)
    return b
  }
  const cmd = (title: string, sub: string, c: Command, off = false) => btn(title, sub, { action: 'cmd', cmd: JSON.stringify(c) }, off)
  const head = (text: string) => { const h = document.createElement('div'); h.className = 'm-head'; h.textContent = text; return h }
  const line = (text: string) => { const p = document.createElement('p'); p.className = 'm-line'; p.textContent = text; return p }
  const view: MusterView = {
    tab: 'level',
    setTab(t) { view.tab = t },
    note(text) { noteEl.textContent = text },
    render(m) {
      name.textContent = m.name
      tally.textContent = `Tally ${m.tally}`
      level.textContent = `Level ${m.level}`
      stock.textContent = `Rivet stock ${m.rivets} · Bar stock ${m.barStock}`
      load.textContent = `Load ${m.load}`
      tabs.replaceChildren(...TABS.map(([id, label]) => { const b = btn(label, '', { action: 'tab', tab: id }); b.classList.toggle('on', id === view.tab); return b }))
      const rows: HTMLElement[] = []
      if (view.tab === 'level') {
        rows.push(line(m.canLevel ? `The next level costs ${m.cost} Tally. Pick what to raise.` : `The next level costs ${m.cost} Tally. You hold ${m.tally}.`))
        for (const a of m.attrs) rows.push(cmd(`${a.label} ${a.value}`, a.does, { type: 'level', attr: a.id }, !a.can))
      } else if (view.tab === 'plates') {
        rows.push(head('Worn'))
        for (const w of m.worn) rows.push(w.plate ? cmd(`${w.zoneLabel} · ${w.name}`, 'Take it off and stow it', { type: 'stow', zone: w.zone }) : btn(`${w.zoneLabel} · bare`, 'Nothing worn here', { action: 'none' }, true))
        rows.push(head('Armory'))
        if (!m.armory.length) rows.push(line('No spare plates. Take what your foes drop.'))
        for (const a of m.armory) rows.push(cmd(`${a.name}`, `${a.zoneLabel} · weight ${a.weight} · integrity ${a.integrity} · wear it`, { type: 'wear', plate: a.plate }))
      } else if (view.tab === 'bench') {
        rows.push(head('Weapons'))
        for (const w of m.weapons) rows.push(cmd(`${w.name}${w.tier ? ' +' + w.tier : ''}`, w.can ? `Work it: ${w.cost} · ${w.scale}` : `${w.why} · ${w.scale}`, { type: 'upgrade', id: w.id }, !w.can))
        rows.push(head('Plates'))
        for (const w of m.worn) if (w.plate) rows.push(cmd(`${w.name}${w.tier ? ' +' + w.tier : ''}`, w.canUpgrade ? 'Harden it: 1 Rivet stock' : w.why, { type: 'upgrade', id: w.plate }, !w.canUpgrade))
        if (m.wrecked.length) rows.push(head('Wrecked'))
        for (const w of m.wrecked) rows.push(cmd(w.name, w.can ? `Reforge: ${w.cost}` : `${w.why} · ${w.cost}`, { type: 'reforge', plate: w.plate }, !w.can))
      } else if (view.tab === 'stims') {
        rows.push(line(`You carry ${m.split.total} canisters. A stim mends you; a weld mends your worst plate.`))
        rows.push(cmd(`Stims ${m.split.stim} · Welds ${m.split.weld}`, 'One more stim, one fewer weld', { type: 'split', stim: m.split.stim + 1 }, m.split.weld < 1))
        rows.push(cmd(`Welds ${m.split.weld} · Stims ${m.split.stim}`, 'One more weld, one fewer stim', { type: 'split', stim: m.split.stim - 1 }, m.split.stim < 1))
      } else {
        if (m.travel.length < 2) rows.push(line('Light another Muster Point to travel between them.'))
        for (const t of m.travel) rows.push(cmd(t.name, t.here ? 'You are here' : 'Travel and rest there', { type: 'travel', to: t.id }, !t.can))
      }
      const menu = document.createElement('nav'); menu.className = 'menu'
      menu.append(...rows)
      body.replaceChildren(menu)
    },
  }
  return view
}
