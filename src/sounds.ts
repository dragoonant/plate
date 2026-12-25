// The listening page [AUD-6]: every sound and track in src/data/audio.json with a button per file, so the owner can
// judge them by ear. Nothing here is the game; it plays the same files the game does.
import '@fontsource/saira-stencil-one/400.css'
import '@fontsource/courier-prime/latin-400.css'
import '@fontsource/courier-prime/latin-700.css'
import './sounds.css'
import audio from './data/audio.json' with { type: 'json' }

const root = document.querySelector<HTMLElement>('#root')!
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e }
const url = (f: string) => import.meta.env.BASE_URL + f
let now: HTMLAudioElement | null = null
function play(file: string, btn: HTMLButtonElement, gain: number): void {
  if (now) { now.pause(); document.querySelector('button.playing')?.classList.remove('playing') }
  const a = new Audio(url(file))
  a.volume = Math.max(0, Math.min(1, gain))
  now = a
  btn.classList.add('playing')
  a.addEventListener('ended', () => btn.classList.remove('playing'))
  a.addEventListener('error', () => { btn.classList.remove('playing'); btn.classList.add('missing'); btn.textContent = 'missing' })
  void a.play().catch(() => btn.classList.remove('playing'))
}

root.append(el('div', 'kicker', 'FORM 12 · SOUND REGISTER'), el('h1', '', 'Plate sounds'))
const enabled = audio.sounds.filter((s) => s.enabled).length + audio.music.filter((m) => m.enabled).length
const total = audio.sounds.length + audio.music.length
root.append(el('p', 'note', `${enabled} of ${total} entries are switched on in the game. Every file was made on the owner's PC with Audio Studio and levelled by measurement. None has been judged by ear yet: listen here, and tell the build which to redo.`))
const link = el('a', 'back', 'Back to the game'); link.href = './'
root.append(link)

const section = (title: string) => { root.append(el('h2', '', title)); const t = el('div', 'rows'); root.append(t); return t }
const fx = section(`Effects (${audio.sounds.length})`)
for (const s of audio.sounds) {
  const row = el('div', 'row' + (s.enabled ? '' : ' off'))
  row.dataset.id = s.id
  const head = el('div', 'what')
  head.append(el('b', '', s.id), el('span', '', `${s.event}${s.enabled ? '' : ' · off'}`))
  const btns = el('div', 'btns')
  s.files.forEach((f, i) => { const b = el('button', '', s.files.length > 1 ? `take ${i + 1}` : 'play'); b.dataset.file = f; b.addEventListener('click', () => play(f, b, 1)); btns.append(b) })
  row.append(head, btns, el('p', 'prompt', s.prompt))
  fx.append(row)
}
const mu = section(`Music (${audio.music.length})`)
for (const m of audio.music) {
  const row = el('div', 'row' + (m.enabled ? '' : ' off'))
  row.dataset.id = m.state
  const head = el('div', 'what')
  head.append(el('b', '', m.state), el('span', '', `${m.seconds} s · ${m.bpm} bpm · ${m.key}${m.enabled ? '' : ' · off'}`))
  const btns = el('div', 'btns')
  const b = el('button', '', 'play'); b.dataset.file = m.file; b.addEventListener('click', () => play(m.file, b, 0.8))
  const stop = el('button', '', 'stop'); stop.addEventListener('click', () => { now?.pause(); document.querySelector('button.playing')?.classList.remove('playing') })
  btns.append(b, stop)
  row.append(head, btns, el('p', 'prompt', m.prompt))
  mu.append(row)
}
;(window as unknown as { __sounds: unknown }).__sounds = { ready: true, entries: total, enabled }
