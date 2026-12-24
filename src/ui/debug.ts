import type { GameData } from '../data/game.ts'
import type { Kind } from '../data/objects.ts'
import type { Command, GlobalField } from '../sim/world/build.ts'
import type { Info } from '../worker/protocol.ts'
import { button, byId, el } from './dom.ts'
import { NAMES } from './names.ts'

const GLOBALS: [GlobalField, string][] = [
  ['unlockAll', 'Vše odemčené (1 ano, 0 ne)'],
  ['beltSpeed', 'Pás (pole/s)'], ['walkSpeed', 'Chůze (pole/s)'], ['arrivalWindow', 'Příchody letu (s)'],
  ['turnaround', 'Pauza mezi lety (s)'], ['returnCapacity', 'Boxů u vratného bodu'],
  ['returnRange', 'Dosah vratného bodu'], ['reclaimLimit', 'Prázdných boxů u výstupu'], ['porterCarry', 'Nosič uveze'],
  ['porterSeconds', 'Nakládání nosiče (s)'], ['dayLength', 'Herní den (s)'], ['lanePrice', 'Pásky fronty (Kč/pole)'],
  ['freeTime', 'Volný čas (s)'], ['shopVisits', 'Nejvýš obchodů'], ['beepShare', 'Rám pípne (%)'], ['handSeconds', 'Prověření na místě (s)'],
]

export type Scene = 'empty' | 'line' | 'branched' | 'shared' | 'secured' | 'loop' | 'stress'

export interface DebugActions {
  tune: (c: Command) => void
  /** Nová hra s upravenými rozměry. */
  restart: (data: GameData, scene: Scene) => void
}

/** Ladicí panel vývojové verze. */
export class Debug {
  private readonly perf = el('pre')
  private readonly body = el('div')
  private readonly actions: DebugActions
  private data: GameData | null = null
  private shown = ''

  constructor(actions: DebugActions) {
    this.actions = actions
    byId('debug').append(el('h2', {}, 'Ladění'), this.perf, this.body)
  }

  toggle(): void {
    byId('debug').hidden = !byId('debug').hidden
  }

  setData(data: GameData): void {
    this.data = data
    const text = JSON.stringify(data)
    // Překreslit, jen když se hodnoty opravdu změnily, jinak by se ztratil rozepsaný vstup.
    if (text === this.shown) return
    this.shown = text
    const next = structuredClone(data)

    const input = (value: number, apply: (v: number) => boolean) => {
      const i = el('input', { type: 'number', value: String(value), step: 'any', min: '0' })
      i.onchange = () => i.classList.toggle('bad', i.value === '' || !apply(Number(i.value)))
      return i
    }
    const live = (kind: Kind | null, field: string, value: number) =>
      input(value, (v) => { this.actions.tune({ type: 'tune', kind, field, value: v } as Command); return v >= 0 })
    const size = (value: number, set: (v: number) => void) =>
      input(value, (v) => { const ok = Number.isInteger(v) && v > 0; if (ok) set(v); return ok })

    const kinds = Object.entries(data.objects)
    this.body.replaceChildren(
      el('h3', {}, 'Scéna'),
      el('div', { className: 'row' },
        button('Prázdná', () => this.actions.restart(next, 'empty')),
        button('Základní linka', () => this.actions.restart(next, 'line')),
        button('Rozvětvená', () => this.actions.restart(next, 'branched')),
        button('Dvě společnosti', () => this.actions.restart(next, 'shared')),
        button('Kontrola a obchod', () => this.actions.restart(next, 'secured')),
        button('Vratný pás', () => this.actions.restart(next, 'loop')),
        button('Zátěž 1000 lidí', () => this.actions.restart(next, 'stress'))),
      el('p', { className: 'small' }, 'Ve scénách je stavění zdarma a hra se neukládá.'),
      el('div', { className: 'row' },
        button('+50 000 Kč', () => this.actions.tune({ type: 'grant', money: 50_000, reputation: 0 })),
        button('+100 reputace', () => this.actions.tune({ type: 'grant', money: 0, reputation: 100 }))),
      el('h3', {}, 'Platí hned'),
      el('table', {}, ...GLOBALS.map(([f, name]) => el('tr', {}, el('td', {}, name), el('td', {}, live(null, f, data[f]))))),
      el('table', {},
        el('tr', {}, ...['', 'Čas (s)', 'Míst', 'Fronta', 'Mzda', 'Cena'].map((t) => el('th', {}, t))),
        ...kinds.map(([k, d]) => el('tr', {},
          el('td', {}, NAMES[k as Kind]),
          ...(['seconds', 'slots', 'queue', 'wage', 'price'] as const).map((f) => el('td', {}, d[f] > 0 ? live(k as Kind, f, d[f]) : ''))))),
      el('h3', {}, 'Rozměry, platí po spuštění scény'),
      el('table', {},
        el('tr', {}, el('td', {}, 'Boxů na začátku'), el('td', {}, size(next.traysStart, (v) => { next.traysStart = v }))),
        el('tr', {}, el('td', {}, 'Mapa: šířka'), el('td', {}, size(next.map.width, (v) => { next.map.width = v }))),
        el('tr', {}, el('td', {}, 'Mapa: výška'), el('td', {}, size(next.map.height, (v) => { next.map.height = v }))),
        el('tr', {}, el('td', {}, 'Sloupec stěny'), el('td', {}, size(next.map.wallX, (v) => { next.map.wallX = v })))),
      el('table', {},
        el('tr', {}, ...['', 'Délka', 'Šířka'].map((t) => el('th', {}, t))),
        ...kinds.filter(([k]) => ['counter', 'deposit', 'reclaim', 'gate'].includes(k)).map(([k, d]) => el('tr', {},
          el('td', {}, NAMES[k as Kind]),
          el('td', {}, size(d.length, (v) => { next.objects[k as Kind].length = v })),
          el('td', {}, k === 'gate' ? size(d.width, (v) => { next.objects[k as Kind].width = v }) : '')))),
    )
  }

  update(info: Info, frameTimes: number[], drawTimes: number[]): void {
    if (byId('debug').hidden || !this.data) return
    const t = [...frameTimes].sort((a, b) => a - b)
    const d = [...drawTimes].sort((a, b) => a - b)
    const mean = t.reduce((a, b) => a + b, 0) / (t.length || 1)
    this.perf.textContent = [
      `FPS          ${(1000 / mean).toFixed(0)}`,
      `Snímek p95   ${(t[Math.floor(t.length * 0.95)] ?? 0).toFixed(1)} ms`,
      `Hlavní vlákno ${(d[d.length >> 1] ?? 0).toFixed(1)} ms, p95 ${(d[Math.floor(d.length * 0.95)] ?? 0).toFixed(1)} ms`,
      `Tik          ${info.tickMs.toFixed(2)} ms`,
      `Lidé / boxy  ${info.people} / ${info.boxes}`,
    ].join('\n')
  }
}
