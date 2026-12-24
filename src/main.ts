import '@fontsource-variable/space-grotesk'
import '@fontsource-variable/inter'
import '@fontsource/ibm-plex-mono/400.css'
import '@fontsource/ibm-plex-mono/500.css'
import './ui/style.css'
import { firstContract, makeContract } from './data/contracts.ts'
import { gameData, type GameData } from './data/game.ts'
import { basicLine, branchedLine, securedLine, sharedLine, stressLines, trayLoop } from './data/layouts.ts'
import { View } from './render/view.ts'
import { Builder } from './ui/build.ts'
import { Debug, type Scene } from './ui/debug.ts'
import { byId } from './ui/dom.ts'
import { errorText, Panels } from './ui/panels.ts'
import type { Command } from './sim/world/build.ts'
import type { Info, MapObject } from './worker/protocol.ts'
import { connect } from './worker/client.ts'

const params = new URLSearchParams(location.search)
const debugAllowed = import.meta.env.DEV || params.has('debug')

let data: GameData = gameData
let objects: MapObject[] = []
let info: Info | null = null
let speed = 1
let resume = 1
let refit = true

const view = new View()
// Štítky v obraze se kreslí písmem hry, musí být načtené dřív než první z nich.
await document.fonts.load('600 36px "Inter Variable"', 'Přepážka')
view.init(byId('stage'))

// Ve vývoji jde obraz prohlédnout a změřit z konzole.
if (import.meta.env.DEV) Object.assign(window, { view })

const send = connect({
  map(m) {
    data = m.data
    objects = m.objects
    view.setMap(data, objects, m.origin)
    if (refit) {
      refit = false
      view.fit({ left: 274, top: 60, right: 316, bottom: 84 })
    }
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
    builder.pick(0)
    view.reset()
  },
  saved(m) { panels.showSaved(m.at) },
  exported(m) {
    const url = URL.createObjectURL(new Blob([m.text], { type: 'application/json' }))
    const a = Object.assign(document.createElement('a'), { href: url, download: `departures-${new Date().toISOString().slice(0, 10)}.json` })
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
  },
  notice(m) { panels.say(m.text, m.bad ? 'problem' : 'good') },
  rejected(m) {
    panels.say(errorText(m.error))
    debug?.setData(data)
  },
})

const command = (c: Command) => send({ type: 'commands', list: [c] })

const setSpeed = (v: number) => {
  if (v > 0) resume = v
  speed = v
  send({ type: 'speed', value: v })
  panels.showSpeed(v)
}

let overlay = false
function toggleOverlay(): void {
  overlay = !overlay
  panels.showOverlay(overlay)
  refresh()
}

const builder = new Builder(view, {
  send: (list) => send({ type: 'commands', list }),
  select: (id) => send({ type: 'select', id }),
  reject: (e) => panels.say(errorText(e)),
  toggleOverlay,
  toggleContracts: () => { panels.toggleTab('contracts'); refresh() },
  locked: (e) => panels.say(errorText(e)),
  upgrade: () => command({ type: 'upgrade', id: builder.selected }),
  togglePause: () => setSpeed(speed === 0 ? resume : 0),
})

const debug = debugAllowed
  ? new Debug({ tune: command, restart: start })
  : null

const panels = new Panels({
  setSpeed,
  rotate: () => builder.rotate(),
  move: () => builder.startMove(),
  remove: () => builder.removeSelected(),
  toggleOverlay,
  addTrays: (count) => command({ type: 'trays', count }),
  assign: (airline) => command({ type: 'assign', id: builder.selected, airline }),
  upgrade: () => command({ type: 'upgrade', id: builder.selected }),
  clearLane: () => command({ type: 'lane', id: builder.selected, tiles: [] }),
  filter: (airline, out) => command({ type: 'filter', id: builder.selected, airline, out }),
  accept: (id) => command({ type: 'accept', id }),
  endContract: (id) => command({ type: 'endContract', id }),
  expand: (dir) => { view.previewLand(null); command({ type: 'expand', dir }) },
  previewLand: (dir) => view.previewLand(dir),
  newGame: () => start(gameData, null),
  resumeGame: () => send({ type: 'resume' }),
  exportGame: () => send({ type: 'export' }),
  importGame: (file) => { void file.text().then((text) => send({ type: 'import', text })) },
}, debug && (() => { debug.toggle(); refresh() }))

function refresh(): void {
  if (!info) return
  const o = builder.objects.get(builder.selected) ?? null
  panels.update(info, o, objects, data)
  // Hlášení odletu se ukáže jen jednou, i když se panely obnoví víckrát.
  info.departures = []
  builder.setFunds(info.money, info.sandbox, info.sortingUnlocked, info.reputation)
  panels.updateGuide(objects, info.sandbox ? 1 : info.departed)
  panels.updateLoad(info, objects, data)
  view.setStatus(info.status, overlay)
  debug?.update(info, view.frameTimes, view.drawTimes)
}

/** Ladicí scéna, nebo s `null` nová skutečná hra. */
function start(from: GameData, what: Scene | null): void {
  const d = structuredClone(from)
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
  send({
    type: 'start', seed: what ? 1 : Date.now() % 2 ** 31, data: d, contracts, layout,
    warmup: what === 'stress' ? 6000 : 0, sandbox: what !== null, persist: what === null,
  })
}

const SCENES: Scene[] = ['empty', 'line', 'branched', 'shared', 'secured', 'loop', 'stress']
const wanted = debugAllowed ? SCENES.find((s) => s === params.get('scene')) : undefined
if (wanted) start(gameData, wanted)
else send({ type: 'resume' })
setSpeed(1)
document.addEventListener('visibilitychange', () => { if (document.hidden) send({ type: 'save' }) })
