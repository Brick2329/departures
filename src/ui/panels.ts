import { airlines } from '../data/airlines.ts'
import type { Kind } from '../data/objects.ts'
import { Problem, TICKS_PER_SECOND } from '../sim/state.ts'
import type { BuildError } from '../sim/world/build.ts'
import type { Info, MapObject } from '../worker/protocol.ts'
import { button, byId, el } from './dom.ts'
import { NAMES } from './names.ts'

const SPEEDS = [0, 1, 2, 4]

const ERRORS: Record<BuildError, string> = {
  outOfMap: 'Sem se objekt nevejde.',
  occupied: 'Pole je obsazené.',
  wrongZone: 'Do této části letiště objekt nepatří.',
  noRoomForPeople: 'Lidé by neměli kam ustoupit.',
  notFound: 'Objekt už neexistuje.',
  badValue: 'Tuhle hodnotu nejde použít.',
}
export const errorText = (e: BuildError): string => ERRORS[e]

const MISSING = ['Chybí přepážka', 'Chybí odkládací zóna', 'Chybí magnetický rám', 'Chybí vyzvedávací zóna', 'Chybí gate']
const NO_PATH = ['K přepážce', 'K odkládací zóně', 'K rámu', 'K vyzvedávací zóně', 'Ke gatu']

/** Kroky první linky. Pás se počítá, až když spojuje odkládání s vyzvednutím. */
const STEPS: [Kind, string][] = [
  ['entrance', 'Vstup'], ['counter', 'Přepážka'], ['deposit', 'Odkládací zóna'], ['xray', 'Rentgen ve stěně'],
  ['reclaim', 'Vyzvedávací zóna'], ['belt', 'Pásy mezi nimi'], ['frame', 'Rám ve stěně'], ['gate', 'Gate'],
]
const HINTS: Partial<Record<Kind, string>> = {
  belt: 'Táhni myší od odkládání k rentgenu a od rentgenu k vyzvednutí.',
  xray: 'Přilne ke stěně. Vlevo přijímá boxy, vpravo je pouští.',
  frame: 'Přilne ke stěně. Cestující jím projdou zleva doprava.',
}

export interface PanelActions {
  setSpeed: (v: number) => void
  rotate: () => void
  move: () => void
  remove: () => void
}

export class Panels {
  private readonly stats: Record<'time' | 'flow' | 'people' | 'departed', HTMLElement>
  private readonly speeds: HTMLButtonElement[]
  private readonly actions: PanelActions
  private toast = ''
  private toastTimer = 0
  private problems: string[] = []

  constructor(actions: PanelActions, openDebug: (() => void) | null) {
    this.actions = actions
    const stat = () => el('b', {}, '0')
    this.stats = { time: stat(), flow: stat(), people: stat(), departed: stat() }
    this.speeds = SPEEDS.map((v) => button(v === 0 ? 'Pauza' : `${v}×`, () => actions.setSpeed(v), v === 0 ? 'Mezerník' : ''))
    byId('top').append(
      el('h1', {}, 'Departures'),
      el('div', { className: 'speeds' }, ...this.speeds),
      el('span', { className: 'stat' }, 'Čas', this.stats.time),
      el('span', { className: 'stat', title: 'Kolik lidí nastoupilo za poslední minutu simulace' }, 'Cestující za minutu', this.stats.flow),
      el('span', { className: 'stat' }, 'Na letišti', this.stats.people),
      el('span', { className: 'stat' }, 'Odletělo', this.stats.departed),
    )
    if (openDebug) {
      const b = button('Ladění', openDebug)
      b.className = 'right'
      byId('top').append(b)
    }
  }

  showSpeed(v: number): void {
    this.speeds.forEach((b, i) => b.setAttribute('aria-pressed', String(SPEEDS[i] === v)))
  }

  update(info: Info, selected: MapObject | null, slots: number, gates: number[]): void {
    const s = Math.floor(info.tick / TICKS_PER_SECOND)
    this.stats.time.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
    this.stats.flow.textContent = String(info.perMinute)
    this.stats.people.textContent = String(info.people)
    this.stats.departed.textContent = String(info.departed)
    this.updateBoard(info, gates)
    this.updateInspector(info, selected, slots)

    this.problems = info.blockers.map((b) => {
      const what = b.problem === Problem.NO_STATION ? MISSING[b.stage]
        : b.problem === Problem.NO_PATH ? `${NO_PATH[b.stage]} nevede cesta`
        : 'Odkládací zóna není spojená pásem přes rentgen s vyzvednutím'
      return `${what}. Čeká lidí: ${b.count}`
    })
    if (info.stranded > 0) this.problems.push(`Boxy bez cesty k vyzvednutí: ${info.stranded}`)
    this.drawNotice()
  }

  say(text: string): void {
    this.toast = text
    clearTimeout(this.toastTimer)
    this.toastTimer = window.setTimeout(() => { this.toast = ''; this.drawNotice() }, 2500)
    this.drawNotice()
  }

  private drawNotice(): void {
    byId('notice').replaceChildren(
      ...this.problems.slice(0, 3).map((p) => el('div', { className: 'problem' }, p)),
      ...(this.toast ? [el('div', {}, this.toast)] : []),
    )
  }

  private updateBoard(info: Info, gates: number[]): void {
    const rows = info.flights.slice(0, 8).map((f) => {
      const airline = airlines[f.airline]
      const code = el('td', {}, el('span', { className: 'code', title: airline?.name ?? '' }, `VA ${100 + f.id}`))
      ;(code.firstChild as HTMLElement).style.borderColor = airline?.color ?? '#fff'
      const gate = gates.indexOf(f.gate) + 1
      return el('tr', {}, code, el('td', {}, gate ? String(gate) : 'chybí'), el('td', {}, String(f.outside)), el('td', {}, `${f.boarded}/${f.total}`))
    })
    byId('board').replaceChildren(
      el('h2', {}, 'ODLETY'),
      rows.length
        ? el('table', {}, el('tr', {}, ...['Let', 'Gate', 'Venku', 'Na palubě'].map((t) => el('th', {}, t))), ...rows)
        : el('p', { className: 'note' }, 'Žádný let. Postav gate.'),
      ...(info.flights.length > 8 ? [el('p', { className: 'note' }, `a další lety: ${info.flights.length - 8}`)] : []),
    )
  }

  private updateInspector(info: Info, o: MapObject | null, slots: number): void {
    const box = byId('inspector')
    box.hidden = !o
    const s = info.selected
    if (!o || !s || s.id !== o.id) return
    const facts: [string, string][] = []
    const line = o.kind === 'gate' ? 'Čeká na nástup' : 'Fronta'
    if (o.spots.length > 0 && o.kind !== 'reclaim') facts.push([line, o.chain.length ? `${s.queue} z ${o.chain.length}` : String(s.queue)])
    if (o.kind !== 'entrance' && o.spots.length > 0 && o.kind !== 'reclaim' && o.kind !== 'gate') facts.push(['Na cestě sem', String(s.coming)])
    if (slots > 0) facts.push(['Obsazená místa', `${s.busy} z ${slots}`])
    if (['deposit', 'xray', 'reclaim', 'belt', 'merger', 'splitter', 'crossing'].includes(o.kind)) facts.push(['Boxy uvnitř', String(s.boxes)])
    if (slots > 0 || o.kind === 'gate') facts.push(['Lidí za minutu', String(s.perMinute)])
    if (o.kind === 'xray') facts.push(['Boxů za minutu', String(s.perMinute)])
    // Tlačítka zůstávají stejná, jinak by se kliknutí mohlo ztratit při obnovení.
    if (box.dataset.id !== String(o.id)) {
      box.dataset.id = String(o.id)
      const wall = o.kind === 'xray' || o.kind === 'frame'
      box.replaceChildren(
        el('h2', {}, NAMES[o.kind]), el('div', {}),
        el('div', { className: 'row' },
          wall ? null : button('Otočit (R)', this.actions.rotate),
          button('Přesunout (M)', this.actions.move),
          button('Zbourat (Del)', this.actions.remove)),
      )
    }
    box.children[1].replaceChildren(
      ...(o.usable ? [] : [el('p', { className: 'bad' }, o.kind === 'deposit' && o.spots.length > 0
        ? 'Není spojená pásem přes rentgen s vyzvednutím.' : 'Nemá volné pole, odkud by přistoupili lidé.')]),
      el('dl', {}, ...facts.flatMap(([k, v]) => [el('dt', {}, k), el('dd', {}, v)])),
    )
  }

  updateGuide(objects: MapObject[], departed: number): void {
    const guide = byId('guide')
    if (departed > 0) { guide.hidden = true; return }
    guide.hidden = false
    const linked = objects.some((o) => o.kind === 'deposit' && o.usable)
    const done = (k: Kind) => (k === 'belt' ? linked : objects.some((o) => o.kind === k))
    const next = STEPS.find(([k]) => !done(k))?.[0]
    guide.replaceChildren(
      el('h2', {}, 'První linka'),
      el('ol', {}, ...STEPS.map(([k, text]) => el('li', { className: done(k) ? 'done' : k === next ? 'next' : '' }, text))),
      el('p', {}, next ? HINTS[next] ?? 'Kroužky u náhledu ukazují, odkud přistoupí lidé.' : 'Hotovo. Teď sleduj cestující až do odletu.'),
    )
  }
}
