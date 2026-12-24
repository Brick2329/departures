import { airlines } from '../data/airlines.ts'
import { contractDefs, type Contract } from '../data/contracts.ts'
import type { Kind } from '../data/objects.ts'
import { shopName } from '../render/iso/shops.ts'
import { FILTER_ALERT, PorterState, Problem, Stage } from '../sim/state.ts'
import type { BuildError } from '../sim/world/build.ts'
import type { GameData } from '../data/game.ts'
import type { Info, MapObject } from '../worker/protocol.ts'
import { goals, rankOf } from '../data/goals.ts'
import { button, byId, el, logo } from './dom.ts'
import { icon } from './icons.ts'
import { overview } from './overview.ts'
import { loadOf } from './load.ts'
import { czk, NAMES } from './names.ts'

const SPEEDS = [0, 1, 2, 4]

const ERRORS: Record<BuildError, string> = {
  outOfMap: 'Sem se objekt nevejde.',
  occupied: 'Pole je obsazené.',
  wrongZone: 'Do této části letiště objekt nepatří.',
  noRoomForPeople: 'Lidé by neměli kam ustoupit.',
  notFound: 'Objekt už neexistuje.',
  badValue: 'Tuhle hodnotu nejde použít.',
  noMoney: 'Na to nemáš dost peněz.',
  locked: 'Odemkne se s kontraktem druhé společnosti.',
  reserve: 'Musí ti zbýt na základní linku.',
  fixed: 'Vstupy, gaty a nakládka stojí na kraji napevno, posunou se s pozemkem.',
  laneStart: 'Začni tah u přepážky, odkládání nebo rámu.',
  laneShape: 'Fronta musí mít aspoň dvě pole a nesmí se křížit.',
  reputation: 'Na tohle ještě nemáš dost vysokou reputaci.',
  maxLevel: 'Víc už vylepšit nejde.',
  laneExit: 'Lidé by neměli kudy odejít od stanice nebo dojít na konec fronty.',
}
export const errorText = (e: BuildError): string => ERRORS[e]

const MISSING = ['Chybí přepážka', 'Chybí odkládací zóna', 'Chybí magnetický rám', 'Chybí vyzvedávací zóna', 'Chybí gate', '', '']
const NO_PATH = ['K přepážce', 'K odkládací zóně', 'K rámu', 'K vyzvedávací zóně', 'Ke gatu', 'K obchodu', 'K prohlídce']

/** Kroky první linky. Pás se počítá, až když spojuje odkládání s vyzvednutím. */
const STEPS: [Kind | 'bags', string][] = [
  ['gate', 'Společnost pro gate'], ['counter', 'Přepážka'], ['deposit', 'Odkládací zóna'], ['returns', 'Vratný bod boxů'], ['xray', 'Rentgen ve stěně'],
  ['reclaim', 'Vyzvedávací zóna'], ['belt', 'Pásy mezi nimi'], ['frame', 'Rám ve stěně'],
  ['bags', 'Pás kufrů od přepážky k nakládce'],
]
const HINTS: Partial<Record<Kind | 'bags', string>> = {
  belt: 'Táhni myší od odkládání k rentgenu a od rentgenu k vyzvednutí.',
  xray: 'Přilne ke stěně. Boxy přijímá ze strany haly a pouští je na stranu gatů.',
  returns: 'Dej ho k odkládání. Bere si odtud boxy a nosič je sem vozí zpátky.',
  gate: 'Gaty jsou vpravo dole na kraji. Klikni na prázdný gate a vyber společnost.',
  counter: 'Pás v přepážce se sám otočí na tu stranu, kam napojíš další.',
  bags: 'Vyber Pás a táhni od přepážky přes stěnu až k nákladovému otvoru vedle gatu. Tunel ve stěně vznikne sám.',
  frame: 'Přilne ke stěně. Cestující jím projdou zleva doprava.',
}

const ISSUES = {
  space: 'Nemá volné pole, odkud by přistoupili lidé.',
  belt: 'Není spojená pásem přes rentgen s vyzvednutím.',
  returns: 'Nemá v dosahu vratný bod boxů.',
  deposit: 'V dosahu není žádná odkládací zóna.',
  feed: 'Nic nekontroluje. Musí do ní vést pás z rentgenu a z ní dál k vyzvednutí.',
}

export interface PanelActions {
  setSpeed: (v: number) => void
  rotate: () => void
  move: () => void
  remove: () => void
  toggleOverlay: () => void
  addTrays: (count: number) => void
  assign: (airline: number) => void
  clearLane: () => void
  upgrade: () => void
  filter: (airline: number, out: number) => void
  accept: (id: number) => void
  endContract: (id: number) => void
  expand: (dir: number) => void
  previewLand: (dir: number | null) => void
  menu: () => void
  mute: () => void
  /** Postaví zbytek první linky za hráče. */
  autoBuild: () => void
  /** Otevře okno s obsahem. */
  open: (title: string, content: HTMLElement) => void
  sound: (name: 'tab') => void
}

/** Doba v herních sekundách tak, jak se čte. */
const minutes = (seconds: number): string => (seconds < 90 ? `${Math.round(seconds)} s` : `${Math.round(seconds / 60)} min`)

const TABS = ['contracts', 'land'] as const
export type Tab = (typeof TABS)[number]

/** Strany mapy tak, jak je hráč vidí v izometrii. */
const SIDES = ['Vpravo dole', 'Vlevo dole', 'Vlevo nahoře', 'Vpravo nahoře']
const ARROWS = ['→', '↓', '←', '↑']

export const flightCode = (airline: number, id: number): string => `${airlines[airline]?.code ?? '?'} ${100 + id}`

export class Panels {
  private readonly stats: Record<'money' | 'reputation' | 'income' | 'wages' | 'flow' | 'trays' | 'mood', HTMLElement>
  private readonly tabs: Record<Tab, HTMLButtonElement>
  private readonly clock = el('b')
  private readonly place = el('b')
  private readonly rank = el('small')
  private readonly sound: HTMLButtonElement
  private info: Info | null = null
  /** Co je v panelech vypsané. Překreslí se jen po změně, aby se neztratilo kliknutí. */
  private readonly shown = new Map<string, string>()
  private readonly speeds: HTMLButtonElement[]
  private readonly overlay: HTMLButtonElement
  private readonly actions: PanelActions
  private toasts: { text: string; kind: string; until: number }[] = []
  private problems: string[] = []
  private warnings: string[] = []

  constructor(actions: PanelActions, openDebug: (() => void) | null) {
    this.actions = actions
    const stat = () => el('b', {}, '0')
    this.stats = { money: stat(), reputation: stat(), income: stat(), wages: stat(), flow: stat(), trays: stat(), mood: stat() }
    const tab = (t: Tab, name: string, key = '') => button(name, () => this.toggleTab(t), key)
    this.tabs = { contracts: tab('contracts', 'Kontrakty', 'Kontrakty (K)'), land: tab('land', 'Pozemek', 'Pozemek (L)') }
    this.tabs.contracts.prepend(icon('contracts'))
    this.tabs.land.prepend(icon('land'))
    this.overlay = button('Vytížení', actions.toggleOverlay, 'Vytížení stanic (Q)')
    this.overlay.prepend(icon('load'))
    const stats = button('Přehled', () => this.openOverview(), 'Cíle a statistika (T)')
    stats.prepend(icon('stats'))
    this.sound = button(null, actions.mute, 'Zvuk (N)')
    const menu = button(icon('menu'), actions.menu, 'Menu (Esc)')
    menu.setAttribute('aria-label', 'Menu')
    this.speeds = SPEEDS.map((v, i) => {
      const b = button(icon((['pause', 'play', 'fast', 'faster'] as const)[i]), () => actions.setSpeed(v), v === 0 ? 'Pauza (mezerník)' : `Rychlost ${v}×`)
      b.setAttribute('aria-label', v === 0 ? 'Pauza' : `Rychlost ${v}×`)
      return b
    })
    byId('top').append(
      el('div', { className: 'place' }, this.place, this.rank),
      el('div', { className: 'time' }, this.clock, el('div', { className: 'speeds' }, ...this.speeds)),
      el('span', { className: 'stat' }, 'Peníze', this.stats.money),
      el('span', { className: 'stat', title: 'Roste s odlety, za spokojené cestující dvakrát rychleji' }, 'Reputace', this.stats.reputation),
      el('span', { className: 'stat', title: 'Kolik lidí z posledních letů došlo ke gatu, než jim vypršel volný čas' }, 'Spokojení', this.stats.mood),
      el('span', { className: 'stat', title: 'Odměny za lety a tržby obchodů od začátku herního dne' }, 'Dnes', this.stats.income),
      el('span', { className: 'stat', title: 'Mzdy za herní den, platí se na jeho konci' }, 'Mzdy', this.stats.wages),
      el('span', { className: 'stat extra', title: 'Kolik lidí nastoupilo za poslední minutu simulace' }, 'Lidí/min', this.stats.flow),
      el('span', { className: 'stat', title: 'Boxy připravené u vratných bodů ze všech, které máš' }, 'Boxy', this.stats.trays),
      el('div', { className: 'right row' }, this.tabs.contracts, this.tabs.land, stats, this.overlay, openDebug && button('Ladění', openDebug), this.sound, menu),
    )
    this.showOverlay(false)
    this.toggleTab(null)
  }

  /** Otevře jeden panel vlevo, podruhé ho zavře. */
  toggleTab(tab: Tab | null): void {
    if (tab) this.actions.sound('tab')
    for (const t of TABS) {
      const open = t === tab && byId(t).hidden
      byId(t).hidden = !open
      this.tabs[t].setAttribute('aria-pressed', String(open))
    }
    this.actions.previewLand(null)
  }

  /** Vrátí true, když se obsah od posledně změnil. */
  private changed(key: string, value: unknown): boolean {
    const text = JSON.stringify(value)
    if (this.shown.get(key) === text) return false
    this.shown.set(key, text)
    return true
  }

  /** Jiná hra, nic z předchozí nesmí zůstat na obrazovce. */
  reset(): void {
    this.info = null
    this.shown.clear()
    this.toasts = []
    this.toggleTab(null)
  }

  showMuted(on: boolean): void {
    this.sound.replaceChildren(icon(on ? 'mute' : 'sound'))
    this.sound.setAttribute('aria-label', on ? 'Zapnout zvuk' : 'Vypnout zvuk')
  }

  openOverview(): void {
    if (this.info) this.actions.open('Přehled', overview(this.info))
  }

  showSpeed(v: number): void {
    this.speeds.forEach((b, i) => b.setAttribute('aria-pressed', String(SPEEDS[i] === v)))
  }

  showOverlay(on: boolean): void {
    this.overlay.setAttribute('aria-pressed', String(on))
    byId('load').hidden = !on
  }

  /** Přehled provozu podle druhů stanic. */
  updateLoad(info: Info, objects: MapObject[], data: GameData): void {
    const box = byId('load')
    if (box.hidden) return
    const status = new Map(info.status.map((s) => [s.id, s]))
    const kinds: Kind[] = ['counter', 'deposit', 'xray', 'frame', 'reclaim', 'gate', 'returns', 'tunnel', 'loader', 'check', 'search', 'shop']
    const rows = kinds.flatMap((kind) => {
      const list = objects.filter((o) => o.kind === kind && !(o.airline < 0 && (kind === 'gate' || kind === 'loader'))).map((o) => status.get(o.id)).filter((s) => s !== undefined)
      if (list.length === 0) return []
      const mean = (f: 'working' | 'blocked') => Math.round((list.reduce((n, s) => n + s[f], 0) / list.length) * 100)
      const loads = list.map(loadOf)
      const worst = loads.includes('jam') ? 'jam' : loads.includes('busy') ? 'busy' : loads.includes('good') ? 'good' : 'idle'
      const def = data.objects[kind]
      return [el('tr', {},
        el('td', {}, el('i', { className: worst }), `${NAMES[kind]}${list.length > 1 ? ` ×${list.length}` : ''}`),
        el('td', {}, `${mean('working')} %`), el('td', {}, `${mean('blocked')} %`),
        el('td', {}, def.staff ? czk(def.staff * def.wage * list.length) : '–'))]
    })
    box.replaceChildren(
      el('h2', {}, 'Vytížení'),
      rows.length ? el('table', {}, el('tr', {}, ...['', 'Pracuje', 'Stojí', 'Mzda'].map((t) => el('th', {}, t))), ...rows) : el('p', {}, 'Zatím tu nic nestojí.'),
      el('p', { className: 'legend' },
        el('i', { className: 'good' }), 'plynule ', el('i', { className: 'busy' }), 'na hraně ', el('i', { className: 'jam' }), 'stojí'),
el('p', { className: 'legend' }, `Den ${info.day}, na letišti ${info.people} lidí, odletělo letů: ${info.departed}`),
      el('p', { className: 'legend' }, `Obchody dnes utržily ${czk(info.salesToday)}`),
      el('p', { className: 'legend' }, `Mzdy zaplacené celkem ${czk(info.wages.paid)}`),
    )
  }

  /** Herní den má 24 hodin, začíná v šest ráno. */
  private showClock(info: Info): void {
    const minutes = Math.floor((info.dayPart * 24 + 6) * 6) * 10
    this.clock.textContent = `Den ${info.day}, ${String(Math.floor(minutes / 60) % 24).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
    this.place.textContent = info.name
    this.rank.textContent = info.goal.index >= 0 ? rankOf(info.goal.index) : 'Volné stavění'
  }

  /** Aktuální cíl. Ukáže se, až první linka odbaví let a průvodce zmizí. */
  private updateGoal(info: Info): void {
    const box = byId('goal')
    const g = goals[info.goal.index]
    box.hidden = !g || !byId('guide').hidden
    if (box.hidden) return
    const value = Math.min(info.goal.value, g.target)
    if (!this.changed('goal', [info.goal.index, value])) return
    const bar = el('i')
    bar.style.width = `${(value / g.target) * 100}%`
    const unit = g.measure === 'sales' ? czk : (n: number) => n.toLocaleString('cs-CZ') + (g.measure === 'mood' ? ' %' : '')
    box.replaceChildren(
      el('header', {}, icon('goal', 16), el('h2', {}, g.title), el('small', {}, `${info.goal.index + 1}/${goals.length}`)),
      el('p', {}, g.text),
      el('div', { className: 'bar' }, bar),
      el('p', { className: 'state' }, el('span', {}, `${unit(value)} z ${unit(g.target)}`), el('b', {}, `+${czk(g.reward)}`)),
      el('p', { className: 'small' }, g.hint))
  }

  update(info: Info, selected: MapObject | null, objects: MapObject[], data: GameData): void {
    this.info = info
    this.showClock(info)
    this.stats.money.textContent = info.sandbox ? 'volné stavění' : czk(info.money)
    this.stats.money.className = info.money < 0 && !info.sandbox ? 'minus' : ''
    this.stats.reputation.textContent = String(info.reputation)
    this.stats.mood.textContent = info.mood < 0 ? '–' : `${info.mood} %`
    this.stats.income.textContent = czk(info.incomeToday)
    this.stats.wages.textContent = czk(info.wages.perDay)
    this.stats.flow.textContent = String(info.perMinute)
    this.stats.trays.textContent = `${info.trays.ready}/${info.trays.total}`
    this.updateContracts(info)
    this.updateLand(info, data)
    const gates = objects.filter((o) => o.kind === 'gate')
    this.updateBoard(info, gates.map((g) => g.id))
    this.updateInspector(info, selected, objects, data)
    const lost = new Map(info.status.filter((s) => s.held > 0).map((s) => [s.id, s.held]))
    const held = (kind: Kind) => (lost.size === 0 ? 0 : objects.reduce((n, o) => n + (o.kind === kind ? lost.get(o.id) ?? 0 : 0), 0))

    const warnings: string[] = []
    this.problems = info.blockers.flatMap((b) => {
      if (b.problem === Problem.NO_TRAYS) { warnings.push(`Došly boxy, u odkládání čeká lidí: ${b.count}`); return [] }
      const company = airlines[b.airline]?.name ?? ''
      const what = b.problem === Problem.NO_BAG_ROUTE ? `Od přepážky ${company} nevedou kufry přes tunel k nakládce`
        : b.problem === Problem.NO_STATION ? MISSING[b.stage] + (b.stage === Stage.COUNTER || b.stage === Stage.GATE ? ` společnosti ${company}` : '')
        : b.problem === Problem.NO_PATH ? `${NO_PATH[b.stage]} nevede cesta`
        : b.problem === Problem.NO_RETURNS ? 'Odkládací zóna nemá v dosahu vratný bod boxů'
        : 'Odkládací zóna není spojená pásem přes rentgen s vyzvednutím'
      return `${what}. Čeká lidí: ${b.count}`
    })
    if (info.stranded > 0) this.problems.push(`Boxy nebo kufry bez cesty k cíli: ${info.stranded}`)
    // Kontrakt bez gatu nic neposílá a hráč by nevěděl proč.
    for (const a of new Set(info.contracts.map((c) => c.airline))) {
      if (gates.length > 0 && !gates.some((g) => g.airline === a)) warnings.push(`${airlines[a].name} nemá gate, její lety nepřiletí`)
    }
    gates.forEach((g, i) => {
      if (g.airline >= 0 && !g.fed) warnings.push(`Ke gatu ${i + 1} nevede pás kufrů od přepážky ${airlines[g.airline].name}, lety sem nepřiletí`)
    })
    // Zdržení se připomene, až když je znát, a jen dokud na něj není stavba.
    if (held('xray') > 120 && !objects.some((o) => o.kind === 'check')) warnings.push(`Podezřelé boxy dnes zdržely rentgen o ${minutes(held('xray'))}. Pomůže dodatečná kontrola`)
    if (held('frame') > 180 && !objects.some((o) => o.kind === 'search')) warnings.push(`Pípání dnes zdrželo rám o ${minutes(held('frame'))}. Pomůže stanoviště prohlídky`)
    this.warnings = warnings.slice(0, 3)
    for (const d of info.departures) this.say(`Let ${flightCode(d.airline, d.flight)} odletěl, ${info.sandbox ? '' : `+${czk(d.reward)}, `}spokojených ${d.happy} %`, 'good', 3500)
    for (const n of info.news) {
      if (n.type === 'goal') this.say(`Cíl splněn: ${goals[n.index].title}, +${czk(goals[n.index].reward)}`, 'goal', 6000)
      else if (n.record.boarded > 0) this.say(`${n.record.day}. den: ${n.record.boarded} lidí, příjmy ${czk(n.record.income)}, mzdy ${czk(n.record.wages)}`, 'day', 5000)
    }
    this.drawNotice()
  }

  say(text: string, kind = '', ms = 2800): void {
    const now = performance.now()
    // Stejná hláška se neopakuje, jen vydrží déle.
    this.toasts = this.toasts.filter((t) => t.until > now && t.text !== text).slice(-2)
    this.toasts.push({ text, kind, until: now + ms })
    setTimeout(() => this.drawNotice(), ms + 20)
    this.drawNotice()
  }

  private drawNotice(): void {
    const now = performance.now()
    this.toasts = this.toasts.filter((t) => t.until > now)
    const list: [string, string][] = [
      ...this.problems.slice(0, 3).map((p): [string, string] => ['problem', p]),
      ...this.warnings.map((p): [string, string] => ['warning', p]),
      ...this.toasts.map((t): [string, string] => [t.kind, t.text]),
    ]
    if (!this.changed('notice', list)) return
    byId('notice').replaceChildren(...list.map(([kind, text]) => el('div', { className: kind }, text)))
  }

  private updateBoard(info: Info, gates: number[]): void {
    const state = (f: Info['flights'][number]) => (f.gate < 0 ? 'čeká na gate' : f.open ? (f.boarded === f.total ? 'nakládka' : 'nástup') : 'odbavení')
    const flights = info.flights.map((f) => [flightCode(f.airline, f.id), f.airline, gates.indexOf(f.gate) + 1, `${f.boarded}/${f.total}`, `${f.loaded}/${f.bags}`, state(f), f.outside] as const)
    if (!this.changed('board', [flights, info.name])) return
    const rows = flights.slice(0, 7).map(([text, a, gate, people, bags, now, outside]) => {
      const airline = airlines[a]
      const code = el('span', { className: 'code', title: airline?.name ?? '' }, text)
      if (airline) code.prepend(logo(airline, 14), ' ')
      return el('tr', { title: outside > 0 ? `Venku ještě čeká: ${outside}` : '' }, el('td', {}, code), el('td', {}, gate ? String(gate) : '–'), el('td', {}, people), el('td', {}, bags), el('td', { className: now === 'nástup' ? 'on' : '' }, now))
    })
    byId('board').replaceChildren(
      el('h2', {}, 'Odlety'),
      rows.length
        ? el('table', {}, el('tr', {}, ...['Let', 'Gate', 'Lidé', 'Kufry', 'Stav'].map((t) => el('th', {}, t))), ...rows)
        : el('p', { className: 'note' }, 'Žádný let. Klikni na gate a vyber společnost.'),
      ...(info.flights.length > 7 ? [el('p', { className: 'note' }, `a další lety: ${info.flights.length - 7}`)] : []),
    )
  }

  private updateInspector(info: Info, o: MapObject | null, objects: MapObject[], data: GameData): void {
    const box = byId('inspector')
    box.hidden = !o
    const s = info.selected
    if (!o || !s || s.id !== o.id) return
    const { slots } = s
    const facts: [string, string][] = []
    const line = o.kind === 'gate' ? 'Čeká na nástup' : 'Fronta'
    const queues = o.spots.length > 0 && o.kind !== 'reclaim' && o.kind !== 'returns'
    if (queues) facts.push([line, o.chain.length ? `${s.queue} z ${o.chain.length}` : String(s.queue)])
    if (queues && o.kind !== 'gate') facts.push(['Na cestě sem', String(s.coming)])
    if (slots > 0) facts.push(['Obsazená místa', `${s.busy} z ${slots}`])
    if (['deposit', 'xray', 'reclaim', 'belt', 'merger', 'splitter', 'crossing', 'tunnel', 'loader', 'check', 'chute'].includes(o.kind)) facts.push(['Věcí uvnitř', String(s.boxes)])
    if (slots > 0 || o.kind === 'gate') facts.push(['Lidí za minutu', String(s.perMinute)])
    if (o.kind === 'xray') facts.push(['Boxů za minutu', String(s.perMinute)])
    if (o.kind === 'loader') facts.push(['Kufrů za minutu', String(s.perMinute)])
    if (o.lane.length > 0) facts.push(['Fronta páskami', `${o.lane.length} polí`])
    if (o.kind === 'shop') facts.push(['Tržba celkem', czk(s.earned)])
    if (data.objects[o.kind].wage) facts.push(['Mzda za den', czk(s.wage)])
    if (data.upgrades[o.kind]) facts.push(['Vylepšení', `${s.level} z ${data.upgrades[o.kind]!.length}`])
    const st = info.status.find((x) => x.id === o.id)
    if (s.porter) facts.push(['Nosič', s.porter.load > 0 ? `veze ${s.porter.load} boxů` : s.porter.state === PorterState.IDLE ? 'čeká na boxy' : s.porter.state === PorterState.FETCH ? 'jde pro boxy' : 'vrací se'])
    if (st && st.held >= 1) facts.push(['Zdržení prověřováním dnes', minutes(st.held)])
    if (o.kind === 'returns') facts.push(['Připravené boxy', String(st?.trays ?? 0)], ['Boxů ve skladu', String(info.trays.loose)])
    if (o.kind === 'reclaim') facts.push(['Prázdné boxy k odvozu', String(st?.trays ?? 0)])
    if (st && o.kind !== 'entrance') {
      facts.push([o.kind === 'returns' ? 'Nosič pracuje' : 'Pracuje', `${Math.round(st.working * 100)} %`])
      if (o.kind !== 'returns' && o.kind !== 'gate') facts.push(['Stojí, nemá kam dál', `${Math.round(st.blocked * 100)} %`])
    }
    // Tlačítka zůstávají stejná, jinak by se kliknutí mohlo ztratit při obnovení.
    const free = (o.kind === 'gate' || o.kind === 'loader') && o.airline < 0
    const companies = [...new Set([...info.contracts.map((c) => c.airline), ...(o.airline >= 0 ? [o.airline] : []), ...(airlines[o.filter] ? [o.filter] : [])])].sort()
    if (this.changed('inspector', [o.id, o.rot, o.airline, o.filter, o.filterOut, companies, info.contracts.map((c) => c.id), info.offers.map((c) => c.id), info.sandbox, o.lane.length > 0, s.value, s.upgrade, info.sandbox || !s.upgrade || s.upgrade.price <= info.money])) {
      const fixed = ['xray', 'frame', 'returns', 'tunnel', 'chute'].includes(o.kind)
      box.replaceChildren(
        el('h2', {}, shopName(o.kind, o.look) ?? NAMES[o.kind]), el('div', {}), ...(o.kind === 'gate' ? this.gateChoices(o, info) : this.choices(o, companies)), ...this.upgradeCard(info, free),
        el('div', { className: 'row', hidden: data.objects[o.kind].fixed === true },
          fixed ? null : button('Otočit (R)', this.actions.rotate),
          button('Přesunout (M)', this.actions.move),
          button(info.sandbox ? 'Zbourat (Del)' : `Zbourat, +${czk(s.value)} (Del)`, this.actions.remove),
          o.kind === 'returns' ? button(info.sandbox ? 'Přidat 5 boxů' : `Koupit 5 boxů, ${czk(5 * data.trayPrice)}`, () => this.actions.addTrays(5)) : null,
          o.lane.length > 0 ? button('Odstranit pásky', this.actions.clearLane) : null),
      )
    }
    box.children[1].replaceChildren(
      ...(free ? [el('p', {}, o.kind === 'gate' ? 'Gate je volný. Vyber společnost, smlouva s ní se uzavře sama.' : 'Nakládka patří gatu vedle. Nejdřív vyber společnost jemu.')] : o.usable ? [] : [el('p', { className: 'bad' }, ISSUES[o.issue ?? 'space'])]),
      ...(o.kind === 'gate' && !free && !o.fed ? [el('p', { className: 'bad' }, `Nevede sem pás kufrů od přepážky ${airlines[o.airline].name}. Dokud ho nenapojíš na nákladový otvor vedle gatu, žádný let nepřiletí.`)] : []),
      ...this.advice(o, objects, st?.held ?? 0).map((t) => el('p', { className: 'small' }, t)),
      el('dl', {}, ...(free ? [] : facts).flatMap(([k, v]) => [el('dt', {}, k), el('dd', {}, v)])),
    )
  }

  /** Co objekt brzdí a jak to hráč vyřeší. */
  private advice(o: MapObject, objects: MapObject[], held: number): string[] {
    const has = (k: Kind) => objects.some((x) => x.kind === k)
    const lost = held >= 1 ? ` Dnes to stálo ${minutes(held)}.` : ''
    if (o.kind === 'xray') {
      return [has('check') ? 'Podezřelé boxy otevře dodatečná kontrola a rentgen na ně nečeká.'
        : `Část boxů vyjde jako podezřelá. Obsluha je otevře na místě a rentgen zatím stojí.${lost} S dodatečnou kontrolou na odbočce by jel dál.`]
    }
    if (o.kind === 'frame') {
      return [has('search') ? 'Na koho rám pípne, ten jde na stanoviště prohlídky a rám pokračuje.'
        : `Když rám pípne, obsluha prověřuje člověka na místě a rám stojí.${lost} Pomůže stanoviště prohlídky za ním.`]
    }
    if (o.kind === 'check') return ['Otevírá podezřelé boxy místo rentgenu, aby nestál. Dej ji na jednu větev rozdělovače za rentgenem, podezřelé sem pošle sám. Nejvíc pomůže u dálkových letů a dovolené.']
    if (o.kind === 'splitter' && o.screens) return ['Za jednou větví je dodatečná kontrola. Podezřelé boxy tam jedou samy, ostatní druhou větví.']
    if (o.kind === 'counter' && !o.bags) return ['Napoj na ni pás z kterékoli strany, směr si přizpůsobí sama.']
    if (o.kind === 'tunnel') return ['Vznikl sám, protože pás vede přes stěnu. Projedou jím jen odbavené kufry.']
    if (o.kind === 'chute') return ['Vznikl sám, protože pás vede přes stěnu zpátky do haly. Vozí prázdné boxy k vratnému bodu místo nosiče.']
    if (o.kind === 'returns') return ['Nosič vyrazí, když je u vyzvednutí co vzít a tady je místo. Odkládání bere boxy z nejplnějšího bodu v dosahu.']
    if (o.kind === 'shop') return ['Nakupuje ten, komu po kontrole zbyl volný čas. Nejlíp je vidět cestou ke gatu.']
    return []
  }

  private upgradeCard(info: Info, free: boolean): HTMLElement[] {
    const u = info.selected?.upgrade
    if (!u || free) return []
    const buy = button(`Vylepšit${u.count > 1 ? ` ${u.count} polí` : ''} (U)`, this.actions.upgrade)
    buy.append(el('b', {}, info.sandbox ? 'zdarma' : czk(u.price)))
    buy.disabled = !info.sandbox && u.price > info.money
    return [el('h3', {}, u.name), el('p', { className: 'small' }, u.text), el('div', { className: 'stack' }, buy)]
  }

  /** Všechny společnosti a na co se zaměřují. Výběrem se uzavře smlouva. */
  private gateChoices(o: MapObject, info: Info): HTMLElement[] {
    const cards = airlines.map((a, i) => {
      const c = info.contracts.find((x) => x.airline === i) ?? info.offers.find((x) => x.airline === i)
      const b = button(null, () => this.actions.assign(i))
      b.className = 'company'
      b.disabled = !c && !info.sandbox && o.airline !== i
      b.setAttribute('aria-pressed', String(o.airline === i))
      b.append(el('header', {}, logo(a), a.name, el('span', {}, contractDefs[c?.kind ?? a.kind].name.toLowerCase())), el('p', {}, b.disabled ? `Nabídne smlouvu od reputace ${a.reputation}.` : a.focus))
      if (c) b.append(el('p', {}, `${c.passengers} lidí, kufr ${c.bagShare} %, let za `, el('b', {}, czk(c.reward * c.passengers))))
      return b
    })
    return [el('h3', {}, 'Společnost'), el('div', { className: 'companies' }, ...cards,
      o.airline >= 0 ? button('Uvolnit gate', () => this.actions.assign(-1)) : null)]
  }

  /** Výběr společnosti u přepážky, filtr u rozdělovače. */
  private choices(o: MapObject, companies: number[]): HTMLElement[] {
    const pick = (name: string, a: number, on: boolean, act: () => void) => {
      const b = button(airlines[a] ? logo(airlines[a]) : null, act)
      b.append(name)
      b.setAttribute('aria-pressed', String(on))
      return b
    }
    if (o.kind === 'counter') {
      return [el('h3', {}, 'Společnost'), el('div', { className: 'choice' },
        ...companies.map((a) => pick(airlines[a].name, a, o.airline === a, () => this.actions.assign(a))))]
    }
    if (o.kind === 'loader' && airlines[o.airline]) {
      return [el('div', { className: 'choice' }, logo(airlines[o.airline]), `${airlines[o.airline].name}, podle gatu`)]
    }
    if (o.kind !== 'splitter') return []
    return [
      el('h3', {}, 'Filtr'),
      el('div', { className: 'choice' }, pick('Bez filtru', -1, o.filter < 0, () => this.actions.filter(-1, o.filterOut)),
        pick('Podezřelé', -1, o.filter === FILTER_ALERT, () => this.actions.filter(FILTER_ALERT, o.filterOut)),
        ...companies.map((a) => pick(airlines[a].name, a, o.filter === a, () => this.actions.filter(a, o.filterOut)))),
      ...(o.filter < 0 ? [] : [
        el('h3', {}, o.filter === FILTER_ALERT ? 'Podezřelé boxy jedou' : 'Vybraná společnost jede'),
        el('div', { className: 'choice' }, ...[2, 0, 1].map((out) => pick(ARROWS[(o.rot + [0, 1, 3][out]) % 4], -1, o.filterOut === out, () => this.actions.filter(o.filter, out)))),
      ]),
    ]
  }

  private updateContracts(info: Info): void {
    const box = byId('contracts')
    if (box.hidden || !this.changed('contracts', [info.contracts.map((c) => c.id), info.offers.map((c) => c.id), info.reputation])) return
    const card = (c: Contract, act: HTMLButtonElement) => el('article', { className: 'contract' },
      el('header', {}, logo(airlines[c.airline]), `${airlines[c.airline].name}, ${contractDefs[c.kind].name.toLowerCase()}`),
      el('p', {}, el('b', {}, czk(c.reward * c.passengers)), ` za let, ${c.passengers} lidí`),
      el('p', {}, `Kufr má ${c.bagShare} % lidí, boxů ${c.boxesMin}–${c.boxesMax} na osobu`),
      el('p', { className: 'small' }, airlines[c.airline].kind === c.kind ? airlines[c.airline].focus : `${contractDefs[c.kind].note}.`),
      el('p', { className: 'small' }, `Podezřelých boxů ${c.alarm} %.`), act)
    const next = airlines.map((a, i) => ({ a, i })).filter(({ i }) => ![...info.contracts, ...info.offers].some((c) => c.airline === i)).sort((x, y) => x.a.reputation - y.a.reputation)[0]?.a
    box.replaceChildren(
      el('h2', {}, 'Kontrakty'),
      ...(info.contracts.length ? [] : [el('p', {}, 'Žádný kontrakt neběží. Přijmi některou z nabídek.')]),
      ...info.contracts.map((c) => card(c, button('Ukončit', () => this.actions.endContract(c.id)))),
      el('h3', {}, 'Nabídky'),
      ...(info.offers.length ? [] : [el('p', { className: 'small' }, next ? 'Další nabídky přijdou s vyšší reputací.' : 'Smlouvu máš se všemi.')]),
      ...info.offers.map((c) => card(c, button('Přijmout', () => this.actions.accept(c.id)))),
      el('p', { className: 'small' }, (next ? `Při reputaci ${next.reputation} se ozve ${next.name}. ` : '') + 'Odměna v nabídce se mění každý herní den. Každá společnost potřebuje svou přepážku a gate s pásem kufrů.'),
    )
  }

  private updateLand(info: Info, data: GameData): void {
    const box = byId('land')
    if (box.hidden || !this.changed('land', [info.land, info.sandbox, info.land.map((p) => p <= info.money)])) return
    const { rows, cols } = data.land
    box.replaceChildren(
      el('h2', {}, 'Pozemek'),
      el('p', {}, 'Parcela rozšíří celou jednu stranu letiště. Vlevo dole a vpravo nahoře přibude i vstup a gate, na zbylých stranách se vstupy nebo gaty posunou na nový kraj. Každá další je dražší a nejde vrátit.'),
      el('div', { className: 'stack' }, ...[3, 0, 1, 2].map((dir) => {
        const b = button(`${SIDES[dir]}, +${dir % 2 ? rows : cols}\u00a0polí`, () => this.actions.expand(dir))
        b.append(el('b', {}, info.sandbox ? 'zdarma' : czk(info.land[dir])))
        b.disabled = !info.sandbox && info.land[dir] > info.money
        b.onpointerenter = () => this.actions.previewLand(dir)
        b.onpointerleave = () => this.actions.previewLand(null)
        return b
      })),
    )
  }

  /** Průvodce první linkou. Vrátí stavbu, která je na řadě. */
  updateGuide(objects: MapObject[], info: Info): Kind | null {
    const guide = byId('guide')
    guide.hidden = info.departed > 0 || info.sandbox
    if (guide.hidden) { this.updateGoal(info); return null }
    byId('goal').hidden = true
    const linked = objects.some((o) => o.kind === 'deposit' && o.usable)
    const done = (k: Kind | 'bags') => (k === 'belt' ? linked : k === 'bags' ? objects.some((o) => o.kind === 'counter' && o.bags) : k === 'gate' ? objects.some((o) => o.kind === 'gate' && o.airline >= 0) : objects.some((o) => o.kind === k))
    const next = STEPS.find(([k]) => !done(k))?.[0]
    const kind = next === 'bags' ? 'belt' : next === undefined || next === 'gate' ? null : next
    if (!this.changed('guide', [next, STEPS.map(([k]) => done(k))])) return kind
    guide.replaceChildren(
      el('h2', {}, 'První linka'),
      el('ol', {}, ...STEPS.map(([k, text]) => el('li', { className: done(k) ? 'done' : k === next ? 'next' : '' }, text))),
      el('p', {}, next ? HINTS[next] ?? 'Kroužky u náhledu ukazují, odkud přistoupí lidé.' : 'Hotovo. Teď sleduj cestující až do odletu.'),
      ...(objects.some((o) => ['counter', 'xray', 'frame', 'deposit', 'belt'].includes(o.kind)) ? [] : [button('Postavit ji za mě', this.actions.autoBuild)]),
    )
    return kind
  }
}
