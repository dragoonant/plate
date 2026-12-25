import { expect, type Page } from '@playwright/test'

export const errorsOf = (page: Page): string[] => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  return errors
}

/** A pad the page can read: tests set window.__pad's axes and buttons and switch it on with window.__padOn. */
export async function fakePad(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as unknown as { __pad: unknown; __padOn: boolean }
    w.__pad = { axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })), connected: true, index: 0, id: 'test pad', mapping: 'standard', timestamp: 0 }
    w.__padOn = false
    navigator.getGamepads = () => (w.__padOn ? [w.__pad as Gamepad] : [])
  })
}

export async function boot(page: Page, search = '?seed=7'): Promise<void> {
  await page.goto('./' + search)
  await page.waitForFunction(() => !!window.__plate)
  await expect.poll(() => page.evaluate(() => window.__plate.screen())).toBe('title')
}

/** From the title into play, answering the "replace the save" question if it comes up. */
export async function newDuty(page: Page, how: 'click' | 'tap' = 'click'): Promise<void> {
  await page.evaluate(() => window.__plate.freeze(true)) // tests step the game themselves
  await page.getByRole('button', { name: 'NEW DUTY' })[how]()
  if ((await page.evaluate(() => window.__plate.modal())) === 'confirm') await page.getByRole('button', { name: 'YES' })[how]()
  await expect.poll(() => page.evaluate(() => window.__plate.screen())).toBe('play')
}

/** Hold one input for `sec` seconds of game time, then let go for two ticks. */
export async function press(page: Page, input: Record<string, number | boolean>, sec = 0.05): Promise<void> {
  await page.evaluate(([i, s]) => { const p = window.__plate; p.drive(i as never); p.advance(s as number); p.drive({}); p.advance(2 / 60); p.drive(null) }, [input, sec] as const)
}

/** Everything a layout check looks at [UI-3]. Returns a list of problems, empty when the screen fits. */
export async function layoutProblems(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const vw = window.innerWidth, vh = window.innerHeight
    const out: string[] = []
    const name = (el: Element) => `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${el.getAttribute('data-action') ? `[${el.getAttribute('data-action')}]` : ''} "${(el.textContent ?? '').trim().slice(0, 24)}"`
    const shown = (el: Element) => {
      const r = el.getBoundingClientRect(), cs = getComputedStyle(el)
      return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && !el.closest('[hidden]')
    }
    const doc = document.documentElement
    if (doc.scrollWidth > vw || doc.scrollHeight > vh) out.push(`the page scrolls (${doc.scrollWidth}x${doc.scrollHeight} in ${vw}x${vh})`)
    const els = [...document.querySelectorAll('#ui button, #ui h1, #ui h2, #ui p, #ui .kicker, #ui [data-hud], #ui table, #ui td, #ui th, #ui .sheet, #ui .board-col, #ui .slip, #ui kbd, #ui dt, #ui dd, #ui i, #ui span, #ui label, #ui .bar')].filter(shown)
    for (const el of els) {
      const r = el.getBoundingClientRect()
      if (r.left < -0.5 || r.top < -0.5 || r.right > vw + 0.5 || r.bottom > vh + 0.5) out.push(`${name(el)} leaves the window (${Math.round(r.left)},${Math.round(r.top)} to ${Math.round(r.right)},${Math.round(r.bottom)})`)
      const h = el as HTMLElement
      if (getComputedStyle(el).display !== 'inline' && (h.scrollWidth > h.clientWidth + 1 || (h.scrollHeight > h.clientHeight + 1 && getComputedStyle(el).overflowY !== 'visible')) && !h.matches('.sheet, .board-col, table, #stick, #touch')) out.push(`${name(el)} has cut-off content (${h.scrollWidth}x${h.scrollHeight} in ${h.clientWidth}x${h.clientHeight})`)
    }
    // a panel's own content stays inside it
    for (const box of [...document.querySelectorAll('#ui .sheet, #ui .board-col, #ui .card, #ui .tag')].filter(shown)) {
      const b = box.getBoundingClientRect()
      for (const kid of [...box.querySelectorAll('*')].filter(shown)) {
        const r = kid.getBoundingClientRect()
        if (r.left < b.left - 1 || r.right > b.right + 1 || r.top < b.top - 1 || r.bottom > b.bottom + 1) out.push(`${name(kid)} spills out of ${name(box)}`)
      }
    }
    // HUD blocks never overlap each other
    const hudBlocks = [...document.querySelectorAll('#ui [data-hud], #ui .slip')].filter(shown)
    for (let i = 0; i < hudBlocks.length; i++) for (let j = i + 1; j < hudBlocks.length; j++) {
      const a = hudBlocks[i].getBoundingClientRect(), b = hudBlocks[j].getBoundingClientRect()
      if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) out.push(`${name(hudBlocks[i])} overlaps ${name(hudBlocks[j])}`)
    }
    // every button can be reached: nothing lies on top of its centre
    for (const b of [...document.querySelectorAll('#ui button')].filter(shown)) {
      const r = b.getBoundingClientRect()
      // a row scrolled out of its list is not covered: it is reached by scrolling the list
      const list = b.closest('.m-body, .tune-list')?.getBoundingClientRect()
      if (list && (r.top + r.height / 2 < list.top || r.top + r.height / 2 > list.bottom)) continue
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
      const over = top?.closest('.layer') // a form opened over this screen is meant to cover it
      if (over && over !== b.closest('.layer')) continue
      if (!top || !(top === b || b.contains(top))) out.push(`${name(b)} is covered by ${top ? name(top) : 'nothing'}`)
    }
    // sibling buttons in one menu do not overlap
    for (const m of [...document.querySelectorAll('#ui .menu')].filter(shown)) {
      const bs = [...m.querySelectorAll('button')].filter(shown).map((x) => x.getBoundingClientRect())
      for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) if (bs[i].left < bs[j].right - 1 && bs[j].left < bs[i].right - 1 && bs[i].top < bs[j].bottom - 1 && bs[j].top < bs[i].bottom - 1) out.push('two menu buttons overlap')
    }
    return out
  })
}

/** A finished rest opens the Muster Point sheet [MUS-5]; tests that only wanted the rest go back to duty. */
export async function leaveMuster(page: Page): Promise<void> {
  if ((await page.evaluate(() => window.__plate.screen())) === 'muster') await page.evaluate(() => window.__plate.action('leave'))
}
