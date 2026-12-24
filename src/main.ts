import '@fontsource-variable/space-grotesk'
import '@fontsource-variable/inter'
import '@fontsource/ibm-plex-mono/400.css'
import '@fontsource/ibm-plex-mono/500.css'
import './ui/style.css'
import './ui/menu.css'
import { Audio } from './audio/audio.ts'
import { firstContract, makeContract } from './data/contracts.ts'
import { gameData, type GameData } from './data/game.ts'
import { goals } from './data/goals.ts'
import { basicLine, branchedLine, demoLine, securedLine, sharedLine, stressLines, trayLoop } from './data/layouts.ts'
import { dataFor, type Mode } from './data/modes.ts'
import { View } from './render/view.ts'
import { Builder } from './ui/build.ts'
import { Debug, type Scene } from './ui/debug.ts'
import { dialogOpen } from './ui/dialog.ts'
import { button, byId, el } from './ui/dom.ts'
import { icon } from './ui/icons.ts'
import { Menu } from './ui/menu.ts'
import { czk } from './ui/names.ts'
import { errorText, Panels, type Tab } from './ui/panels.ts'
import { change, onSettings, settings } from './ui/settings.ts'
import type { Command } from './sim/world/build.ts'
import type { Info, MapObject } from './worker/protocol.ts'
import { connect } from './worker/client.ts'

const params = new URLSearchParams(location.search)
const debugAllowed = import.meta.env.DEV || params.has('debug')

/** Něco zásadního chybí nebo se pokazilo, hra nemůže běžet. */
function fail(title: string, text: string): never {
  const box = byId('loading')
  box.hidden = false
  document.body.dataset.screen = 'loading'
  box.replaceChildren(el('h1', {}, title), el('p', {}, text), button('Zkusit znovu', () => location.reload()))
  throw new Error(title)
}

let data: GameData = gameData
let objects: MapObject[] = []
let info: Info | null = null
let speed = 1
let resume = 1
let refit = true
/** Provoz na pozadí hlavního menu. */
let title = true
let overlay = false

const audio = new Audio()
const view = new View()
// Štítky v obraze se kreslí písmem hry, musí být načtené dřív než první z nich.
await document.fonts.load('600 36px "Inter Variable"', 'Přepážka').catch(() => {})
try {
  view.init(byId('stage'))
} catch {
  fail('Obraz se nepodařilo spustit', 'Hra potřebuje WebGL 2. Zkus aktuální Firefox, Chrome, Edge nebo Safari a zapnutou hardwarovou akceleraci.')
}

// Ve vývoji jde obraz prohlédnout a změřit z konzole.
if (import.meta.env.DEV) Object.assign(window, { view, audio, menu: () => menu })

view.scene.onSound = (what, x, y) => {
  if (title || speed === 0) return
  const { gain, pan } = view.hear(x, y)
  audio.play(what, gain, pan)
}

const frame = () => (title
  ? view.fit({ left: innerWidth > 1000 ? 560 : 0, top: 0, right: 0, bottom: 0 }, 1.35)
  : view.fit({ left: innerWidth > 1240 ? 274 : 240, top: 62, right: innerWidth > 1240 ? 316 : 40, bottom: 96 }))

const send = connect({
  map(m) {
    data = m.data
    objects = m.objects
    view.setMap(data, objects, m.origin)
    if (refit) { refit = false; frame() }
    if (title) view.prepareAll()
    builder.setMap(data, objects)
    debug?.setData(data)
    refresh()
  },
  frame(m) {
    view.read(m.buffer)
    // Snímek je zkopírovaný, buffer se vrací k dalšímu použití.
    send({ type: 'buffer', buffer: m.buffer })
  },
  info(m) {
    info = m.info
    refresh()
  },
  started() {
    refit = true
    info = null
    panels.reset()
    builder.pick(0)
    view.reset()
  },
  failed() { if (!title) toTitle() },
  slots(m) { menu.setSlots(m.list) },
  saved() {},
  exported(m) {
    const url = URL.createObjectURL(new Blob([m.text], { type: 'application/json' }))
    const a = Object.assign(document.createElement('a'), { href: url, download: `departures-${new Date().toISOString().slice(0, 10)}.json` })
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
  },
  notice(m) {
    panels.say(m.text, m.bad ? 'problem' : 'good', 5000)
    if (m.bad) audio.play('error')
  },
  rejected(m) {
    audio.play('error')
    panels.say(errorText(m.error), 'problem')
    debug?.setData(data)
  },
}, () => fail('Simulace se zastavila', 'Něco se pokazilo. Hra je uložená nejvýš patnáct vteřin zpátky, stačí ji načíst znovu.'))

const command = (c: Command) => send({ type: 'commands', list: [c] })

const setSpeed = (v: number) => {
  if (v > 0) resume = v
  speed = v
  send({ type: 'speed', value: v })
  panels.showSpeed(v)
  document.body.toggleAttribute('data-paused', v === 0)
}

/** Dočasné zastavení kvůli menu nebo přepnutí jinam. Po návratu běží hra, jak běžela. */
let held = -1
function hold(on: boolean): void {
  if (on && held < 0) { held = speed; setSpeed(0) }
  else if (!on && held >= 0) { const v = held; held = -1; setSpeed(v) }
}

function toggleOverlay(): void {
  overlay = !overlay
  audio.play('tab')
  panels.showOverlay(overlay)
  refresh()
}

function toggleMute(): void {
  change({ muted: !settings.muted })
}

function openTab(tab: Tab): void {
  panels.toggleTab(tab)
  refresh()
}

function openMenu(): void {
  if (title) return
  hold(true)
  menu.pause(info?.persist ?? false, info?.name ?? '')
}

const builder = new Builder(view, {
  send: (list) => send({ type: 'commands', list }),
  select: (id) => { if (id) audio.play('click'); send({ type: 'select', id }) },
  reject: (e) => { audio.play('error'); panels.say(errorText(e), 'problem') },
  locked: (e) => { audio.play('error'); panels.say(errorText(e), 'problem') },
  toggleOverlay,
  upgrade: () => upgrade(),
  togglePause: () => setSpeed(speed === 0 ? resume : 0),
  menu: openMenu,
  sound: (name) => audio.play(name),
  key(code) {
    const faster = [0, 1, 2, 4]
    const at = faster.indexOf(speed)
    if (code === 'Comma') setSpeed(faster[Math.max(0, at - 1)])
    else if (code === 'Period') setSpeed(faster[Math.min(3, at + 1)])
    else if (code === 'KeyK') openTab('contracts')
    else if (code === 'KeyL') openTab('land')
    else if (code === 'KeyT') panels.openOverview()
    else if (code === 'KeyN') toggleMute()
    else if (code === 'Home') frame()
    else return false
    return true
  },
})

function upgrade(): void {
  const next = info?.selected?.upgrade
  if (next && (info!.sandbox || next.price <= info!.money)) audio.play('upgrade')
  command({ type: 'upgrade', id: builder.selected })
}

const debug = debugAllowed ? new Debug({ tune: command, restart: start }) : null

const panels = new Panels({
  setSpeed: (v) => { audio.play('click'); setSpeed(v) },
  rotate: () => builder.rotate(),
  move: () => builder.startMove(),
  remove: () => builder.removeSelected(),
  toggleOverlay,
  addTrays: (count) => { audio.play('build'); command({ type: 'trays', count }) },
  assign: (airline) => { audio.play('stamp'); command({ type: 'assign', id: builder.selected, airline }) },
  upgrade,
  clearLane: () => { audio.play('remove'); command({ type: 'lane', id: builder.selected, tiles: [] }) },
  filter: (airline, out) => { audio.play('click'); command({ type: 'filter', id: builder.selected, airline, out }) },
  accept: (id) => { audio.play('stamp'); command({ type: 'accept', id }) },
  endContract: (id) => { audio.play('remove'); command({ type: 'endContract', id }) },
  expand: (dir) => { view.previewLand(null); audio.play('land'); command({ type: 'expand', dir }) },
  previewLand: (dir) => view.previewLand(dir),
  menu: openMenu,
  mute: toggleMute,
  open: (name, content) => menu.panel(name, content),
  sound: (name) => audio.play(name),
  autoBuild() {
    const gate = objects.find((o) => o.kind === 'gate' && basicLine.some(([k, x, y]) => k === 'gate' && o.tiles.includes(y * data.map.width + x)))
    const list: Command[] = basicLine.filter(([k]) => k !== 'gate').map(([kind, x, y, rot, flip]) => ({ type: 'place', kind, x, y, rot, flip }))
    if (gate) list.unshift({ type: 'assign', id: gate.id, airline: 0 })
    audio.play('land')
    send({ type: 'commands', list })
  },
}, debug && (() => { debug.toggle(); refresh() }))

const menu = new Menu({
  resume(slot) { enter(slot); send({ type: 'resume', slot }) },
  create(mode, name, slot) { enter(slot); create(mode, name, slot) },
  importGame(file, slot) {
    void file.text().then((text) => { enter(slot); send({ type: 'import', text, slot }) })
  },
  exportGame: () => send({ type: 'export' }),
  erase: (slot) => { audio.play('remove'); send({ type: 'erase', slot }) },
  quit: toTitle,
  closed: () => hold(false),
  flap: () => audio.play('flap'),
})

function create(mode: Mode, name: string, slot: string): void {
  send({ type: 'start', seed: Date.now() % 2 ** 31, data: dataFor(mode), contracts: [firstContract], layout: [], warmup: 0, sandbox: mode === 'free', slot, name })
}

/** Z menu do hry. */
function enter(slot: string | null): void {
  title = false
  view.eager = false
  refit = true
  menu.current = slot
  menu.showTitle(false)
  held = -1
  builder.enabled = true
  setSpeed(1)
  audio.play('chime', 0.7)
}

function toTitle(): void {
  title = true
  view.eager = true
  held = -1
  menu.current = null
  builder.use({ type: 'select' })
  builder.enabled = false
  overlay = false
  panels.showOverlay(false)
  byId('debug').hidden = true
  menu.showTitle(true)
  send({
    type: 'start', seed: 5, data: dataFor('free'), contracts: [makeContract('regional', 0, { passengers: 24, bagShare: 60 }), makeContract('business', 2, { passengers: 24, bagShare: 60 })],
    layout: demoLine, warmup: 1800, sandbox: true, slot: null, name: '',
  })
  setSpeed(1)
  send({ type: 'slots' })
}

/** Částka, která vyletí od gatu po odletu. */
function float(gate: number, text: string): void {
  const o = objects.filter((x) => x.kind === 'gate')[gate]
  if (!o || settings.calm) return
  const at = view.screenOf(o.x + 2.4, o.y + 1)
  if (at.x < 0 || at.y < 60 || at.x > innerWidth || at.y > innerHeight) return
  const f = el('b', {}, text)
  f.style.left = `${at.x}px`
  f.style.top = `${at.y - 40}px`
  f.onanimationend = () => f.remove()
  byId('floats').append(f)
}

/** Gaty letů, aby bylo po odletu jasné, odkud letadlo bylo. */
let flightGates = new Map<number, number>()
const opened = new Set<number>()
let sales = 0
let refreshed = 0

/** Zvuky a efekty k tomu, co se od posledka stalo. */
function react(i: Info): void {
  const gates = objects.filter((o) => o.kind === 'gate').map((o) => o.id)
  for (const d of i.departures) {
    audio.play('depart', 0.8)
    if (!i.sandbox) { audio.play('cash', 0.8); float(flightGates.get(d.flight) ?? -1, `+${czk(d.reward)}`) }
    opened.delete(d.flight)
  }
  flightGates = new Map(i.flights.map((f) => [f.id, gates.indexOf(f.gate)]))
  for (const f of i.flights) {
    if (!f.open || opened.has(f.id)) continue
    opened.add(f.id)
    // Po načtení hry se znělky už otevřených letů nepřehrají.
    if (refreshed > 2) audio.play('chime', 0.55)
  }
  if (i.salesToday > sales && refreshed > 2) audio.play('till', 0.6)
  sales = i.salesToday
  for (const n of i.news) {
    if (n.type === 'day') audio.play('day', 0.7)
    else {
      audio.play('goal')
      if (n.index === goals.length - 1) menu.finale(i.name, i.day)
    }
  }
}

function refresh(): void {
  if (!info) { refreshed = 0; opened.clear(); return }
  refreshed++
  const o = builder.objects.get(builder.selected) ?? null
  if (!title) {
    react(info)
    panels.update(info, o, objects, data)
    // Hlášení se ukáže jen jednou, i když se panely obnoví víckrát.
    info.departures = []
    info.news = []
    builder.setFunds(info.money, info.sandbox, info.sortingUnlocked, info.reputation)
    builder.suggest(panels.updateGuide(objects, info))
    panels.updateLoad(info, objects, data)
    debug?.update(info, view.frameTimes, view.drawTimes)
  }
  view.setStatus(info.status, overlay)
}

/** Ladicí scéna, neukládá se. */
function start(from: GameData, what: Scene): void {
  const d = structuredClone(from)
  d.unlockAll = 1
  let layout = what === 'line' ? basicLine : what === 'branched' ? branchedLine : what === 'shared' ? sharedLine : what === 'secured' ? securedLine : what === 'loop' ? [...basicLine, ...trayLoop] : []
  let contracts = [firstContract]
  if (what === 'shared') contracts = [firstContract, makeContract('regional', 1, { bagShare: 60 })]
  if (what === 'secured') contracts = [makeContract('business', 0, { alarm: 25, bagShare: 50 })]
  if (what === 'stress') {
    d.map = { width: 40, height: 32 * 14, wallX: 20 }
    layout = stressLines(32)
    d.traysStart = 32 * 25
    contracts = [makeContract('regional', 0, { passengers: 80 })]
  } else if (layout.length > 0) d.map = { ...gameData.map }
  enter(null)
  send({ type: 'start', seed: 1, data: d, contracts, layout, warmup: what === 'stress' ? 6000 : 0, sandbox: true, slot: null, name: 'Zkušební scéna' })
}

// Tlačítka pohledu vpravo dole.
const zoomBy = (f: number) => view.zoom(f, innerWidth / 2, innerHeight / 2)
for (const [name, label, act] of [['plus', 'Přiblížit', () => zoomBy(1.25)], ['minus', 'Oddálit', () => zoomBy(0.8)], ['center', 'Celé letiště (Home)', frame]] as const) {
  const b = button(icon(name), act, label)
  b.setAttribute('aria-label', label)
  byId('view').append(b)
}

onSettings((s) => {
  audio.apply(s)
  view.setQuality(s.quality)
  panels.showMuted(s.muted)
  document.documentElement.style.setProperty('--zoom', String(s.scale / 100))
  view.scene.calm = s.calm
  document.body.toggleAttribute('data-calm', s.calm)
  byId('fps').hidden = !s.fps
})

/** Načítací obrazovka zmizí, až je letiště nakreslené a snímky se ustálí. Nejdéle čeká čtyři vteřiny. */
let loading = true
let steady = 0
function settle(seconds: number): void {
  steady = objects.length > 0 && seconds < 0.045 ? steady + 1 : 0
  if (steady >= 8) endLoading()
}
function endLoading(): void {
  loading = false
  // Zpráva o vážné chybě používá stejné místo a musí zůstat.
  if (document.body.dataset.screen !== 'loading') byId('loading').hidden = true
}
setTimeout(endLoading, 4000)

let clock = 0
view.onFrame = (seconds) => {
  if (loading) settle(seconds)
  builder.drift(seconds, settings.edge)
  if (title && !settings.calm) {
    // Záběr v menu se pomalu pohupuje.
    clock += seconds
    view.pan(Math.cos(clock * 0.13) * seconds * 5, Math.sin(clock * 0.1) * seconds * 3)
  }
}

setInterval(() => {
  const { crowd, belts } = view.bustle()
  const quiet = speed === 0 && !title ? 0.35 : 1
  audio.ambience({ crowd: crowd * quiet * (title ? 0.5 : 1), belts: speed === 0 ? 0 : belts * (title ? 0.4 : 1), air: 0.35 })
  if (settings.fps) {
    const t = view.frameTimes.slice(-60)
    byId('fps').textContent = `${Math.round(1000 / (t.reduce((a, b) => a + b, 0) / (t.length || 1)))} FPS`
  }
}, 500)

document.addEventListener('visibilitychange', () => {
  if (document.hidden) send({ type: 'save' })
  if (settings.away && !title && !menu.pausing) hold(document.hidden)
})
window.addEventListener('pagehide', () => send({ type: 'save' }))
// Přehled stejnou klávesou i zavřít. Zachytává se dřív, než by ho tentýž stisk znovu otevřel.
window.addEventListener('keydown', (e) => {
  if (title || e.code !== 'KeyT' || e.repeat || !dialogOpen() || e.target instanceof HTMLInputElement) return
  const wide = document.querySelector<HTMLDialogElement>('dialog.wide[open]')
  if (!wide) return
  wide.close()
  e.stopImmediatePropagation()
}, true)

const SCENES: Scene[] = ['empty', 'line', 'branched', 'shared', 'secured', 'loop', 'stress']
const wanted = debugAllowed ? SCENES.find((s) => s === params.get('scene')) : undefined
send({ type: 'slots' })
if (wanted) start(gameData, wanted)
else toTitle()
