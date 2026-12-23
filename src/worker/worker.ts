import { strandedBoxes } from '../sim/belts/cells.ts'
import { due } from '../sim/flights/flights.ts'
import { Sim } from '../sim/sim.ts'
import { perMinute, toTicks } from '../sim/state.ts'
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

const post = (message: FromWorker, transfer: Transferable[] = []) =>
  self.postMessage(message, { transfer })

self.onmessage = (e: MessageEvent<ToWorker>) => {
  const m = e.data
  switch (m.type) {
    case 'start':
      sim = new Sim({ seed: m.seed, data: m.data, contracts: m.contracts })
      sim.build(m.layout)
      sim.step(m.warmup)
      selected = 0
      sendAll()
      break
    case 'commands': {
      if (!sim) return
      let failed = 0
      for (const c of m.list) {
        const r = sim.execute(c)
        if (!r.ok && failed++ === 0) post({ type: 'rejected', error: r.error })
      }
      sendAll()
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
    objects: [...w.objects.values()].map((o) => ({
      id: o.id, kind: o.kind, x: o.x, y: o.y, rot: o.rot, flip: o.flip,
      tiles: o.tiles, spots: o.spots, chain: o.chain, usable: o.usable, issue: o.issue,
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
    info = {
      id: o.id, queue: o.queue.length, coming: o.kind === 'entrance' ? 0 : o.inbound,
      busy: o.slots.filter((s) => s >= 0).length, perMinute: perMinute(o.log, w.tick), boxes,
    }
  }
  post({
    type: 'info',
    info: {
      tick: w.tick, departed: w.stats.departed, boarded: w.stats.boarded,
      people: w.people.count, boxes: w.boxes.count, perMinute: perMinute(w.log, w.tick),
      flights: [...w.flights.values()].map((f) => ({
        id: f.id, airline: f.airline, gate: f.gate, total: f.total, boarded: f.boarded,
        inside: f.spawned - f.boarded, outside: due(w, f) - f.spawned,
      })),
      blockers: sim.blockers(), stranded: strandedBoxes(w), selected: info, tickMs,
      trays: { total: w.traysTotal, loose: w.traysLoose, ready: w.ofKind('returns').reduce((n, r) => n + r.trays, 0) },
      wages: { perDay: w.wagesPerDay, paid: w.wagesPaid },
      day: Math.floor(w.tick / toTicks(w.data.dayLength)) + 1,
      status: [...w.objects.values()].map((x) => ({
        id: x.id, working: x.working, blocked: x.blocked, trays: x.trays,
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
