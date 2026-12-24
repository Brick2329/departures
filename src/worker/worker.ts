import { firstContract } from '../data/contracts.ts'
import { gameData } from '../data/game.ts'
import { itemBit, Item, perMinute, TICKS_PER_SECOND, toTicks, type World } from '../sim/state.ts'
import { deserialize, SaveError, serialize } from '../sim/save.ts'
import { nextUpgrade, slotsOf, valueOf, wageOf } from '../sim/world/level.ts'
import { landPrice } from '../sim/world/expand.ts'
import { readSave, writeSave } from './storage.ts'
import { feedOf, leads, strandedBoxes } from '../sim/belts/cells.ts'
import { mouthOf } from '../sim/world/queues.ts'
import { due } from '../sim/flights/flights.ts'
import { Sim } from '../sim/sim.ts'
import { FRAME_MS, type FromWorker, type Info, type ToWorker } from './protocol.ts'

/** Víc zameškaných snímků se nedohání, hra radši na chvíli zpomalí. */
const MAX_BEHIND = 3
/** Panely stačí obnovovat pomaleji než pohyb. */
const INFO_EVERY = 5

let sim: Sim | null = null
let speed = 1
let selected = 0
let frames = 0
let last = 0
let behind = 0
let tickMs = 0
const buffers: ArrayBuffer[] = []

const SLOT = 'auto'
const SAVE_MS = 15_000
/** Ladicí scény se neukládají, aby nepřepsaly rozehranou hru. */
let persist = false
let savedTick = -1
/** Zápisy jdou po sobě, aby starší nepřepsal novější. */
let writing: Promise<unknown> = Promise.resolve()
let saveFailed = false

const post = (message: FromWorker, transfer: Transferable[] = []) =>
  self.postMessage(message, { transfer })

self.onmessage = (e: MessageEvent<ToWorker>) => {
  const m = e.data
  switch (m.type) {
    case 'start':
      if (!m.persist) save()
      begin(new Sim({ seed: m.seed, data: m.data, contracts: m.contracts, sandbox: m.sandbox }), m.persist)
      sim!.build(m.layout)
      sim!.step(m.warmup)
      sendAll()
      save()
      break
    case 'resume':
      void resume()
      break
    case 'save':
      save()
      break
    case 'export':
      if (sim) post({ type: 'exported', text: serialize(sim.world) })
      break
    case 'import':
      try {
        begin(Sim.from(deserialize(m.text)), true)
        sendAll()
        save()
        post({ type: 'notice', text: 'Hra je načtená.', bad: false })
      } catch (e) {
        post({ type: 'notice', text: e instanceof SaveError ? e.message : 'Hru nejde načíst.', bad: true })
      }
      break
    case 'commands': {
      if (!sim) return
      let failed = 0
      for (const c of m.list) {
        const r = sim.execute(c)
        if (!r.ok && failed++ === 0) post({ type: 'rejected', error: r.error })
      }
      sendAll()
      // Stavět jde i v pauze, kdy se čas nehýbe.
      savedTick = -1
      break
    }
    case 'speed':
      speed = m.value
      break
    case 'select':
      selected = m.id
      sendInfo()
      break
    case 'buffer':
      if (buffers.length < 3) buffers.push(m.buffer)
      break
  }
}

function begin(next: Sim, keep: boolean): void {
  sim = next
  persist = keep
  selected = 0
  savedTick = -1
  behind = 0
  post({ type: 'started' })
}

function save(): void {
  if (!sim || !persist) return
  const text = serialize(sim.world)
  savedTick = sim.world.tick
  writing = writing.then(() => writeSave(SLOT, text)).then(
    () => { saveFailed = false; post({ type: 'saved', at: Date.now() }) },
    () => {
      if (!saveFailed) post({ type: 'notice', text: 'Hru se nedaří uložit. Vyexportuj ji do souboru.', bad: true })
      saveFailed = true
    },
  )
}

async function resume(): Promise<void> {
  let world: World | null = null
  let text: string | null = null
  try {
    await writing
    text = await readSave(SLOT)
    if (text) world = deserialize(text)
  } catch (e) {
    if (text) {
      // Nečitelná hra se nezahodí, zůstane stranou.
      await writeSave('broken', text).catch(() => {})
      post({ type: 'notice', text: `${e instanceof SaveError ? e.message : 'Uložená hra je poškozená.'} Začínáš novou.`, bad: true })
    } else post({ type: 'notice', text: 'Prohlížeč nedovolí hru ukládat.', bad: true })
  }
  begin(world ? Sim.from(world) : new Sim({ seed: Date.now() % 2 ** 31, data: structuredClone(gameData), contracts: [firstContract], sandbox: false }), true)
  sendAll()
}

function sendAll(): void {
  sendMap()
  sendFrame()
  sendInfo()
}

function sendMap(): void {
  const w = sim!.world
  post({
    type: 'map',
    data: w.data,
    origin: { x: w.originX, y: w.originY },
    objects: [...w.objects.values()].map((o) => ({
      id: o.id, kind: o.kind, x: o.x, y: o.y, rot: o.rot, flip: o.flip,
      tiles: o.tiles, spots: o.spots, chain: o.chain, exit: o.exit, lane: o.lane, mouth: o.lane.length ? mouthOf(w, o.lane) : -1, feed: feedOf(w, o), usable: o.usable, issue: o.issue,
      airline: o.airline, level: o.level, filter: o.filter, filterOut: o.filterOut,
      bags: o.kind === 'counter' && o.airline >= 0 && leads(w, o, itemBit(Item.BAG, o.airline)),
      fed: o.fed, look: o.look, screens: o.kind === 'splitter' && o.cell >= 0 && w.cells.screen[o.cell] > 0,
    })),
  })
}

function sendFrame(): void {
  const buffer = sim!.snapshot(buffers.pop() ?? null)
  post({ type: 'frame', buffer }, [buffer])
}

function sendInfo(): void {
  if (!sim) return
  const w = sim.world
  const o = w.objects.get(selected)
  let info: Info['selected'] = null
  if (o) {
    let boxes = o.pending.length
    if (o.cell >= 0) for (let i = o.cell; i < w.cellCount && w.cells.obj[i] === o.id; i++) if (w.cells.item[i] >= 0) boxes++
    const next = nextUpgrade(w, o)
    info = {
      id: o.id, queue: o.queue.length, coming: o.kind === 'entrance' ? 0 : o.inbound,
      busy: o.slots.filter((s) => s >= 0).length, perMinute: perMinute(o.log, w.tick), boxes,
      slots: slotsOf(w, o), wage: wageOf(w, o), earned: o.earned, porter: o.porter && { state: o.porter.state, load: o.porter.load }, value: valueOf(w, o), level: o.level,
      upgrade: next && { name: next.upgrade.name, text: next.upgrade.text, price: next.price, count: next.objects.length },
    }
  }
  post({
    type: 'info',
    info: {
      tick: w.tick, departed: w.stats.departed, boarded: w.stats.boarded,
      people: w.people.count, boxes: w.boxes.count, perMinute: perMinute(w.log, w.tick),
      flights: [...w.flights.values()].map((f) => ({
        id: f.id, airline: f.airline, gate: f.gate, total: f.total, boarded: f.boarded, bags: f.bags, loaded: f.loaded,
        inside: f.spawned - f.boarded, outside: due(w, f) - f.spawned,
      })),
      blockers: sim.blockers(), stranded: strandedBoxes(w), selected: info, tickMs,
      trays: { total: w.traysTotal, loose: w.traysLoose, ready: w.ofKind('returns').reduce((n, r) => n + r.trays, 0) },
      wages: { perDay: w.wagesPerDay, paid: w.wagesPaid },
      money: w.money, incomeToday: w.incomeToday, salesToday: w.salesToday, mood: w.mood, reputation: w.reputation, sandbox: w.sandbox, sortingUnlocked: w.sortingUnlocked,
      contracts: w.contracts, offers: w.offers, land: [0, 1, 2, 3].map((d) => landPrice(w, d)),
      departures: w.departures.splice(0), persist,
      day: Math.floor(w.tick / toTicks(w.data.dayLength)) + 1,
      status: [...w.objects.values()].map((x) => ({
        id: x.id, working: x.working, blocked: x.blocked, trays: x.trays, held: x.held / TICKS_PER_SECOND,
        queue: x.chain.length > 0 && x.kind !== 'reclaim' ? Math.min(1, x.queue.length / x.chain.length) : 0,
      })),
    },
  })
}

setInterval(() => {
  const now = performance.now()
  behind = Math.min(MAX_BEHIND, behind + (now - last) / FRAME_MS)
  last = now
  if (!sim || speed === 0) { behind = 0; return }
  let ticks = 0
  while (behind >= 1) { behind--; ticks += speed }
  if (ticks === 0) return
  const t = performance.now()
  sim.step(ticks)
  tickMs += ((performance.now() - t) / ticks - tickMs) * 0.05
  sendFrame()
  if (++frames % INFO_EVERY === 0) sendInfo()
}, FRAME_MS / 4)

setInterval(() => {
  if (sim && sim.world.tick !== savedTick) save()
}, SAVE_MS)
