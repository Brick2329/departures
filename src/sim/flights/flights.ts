import type { Contract } from '../../data/contracts.ts'
import { payFlight } from '../economy/economy.ts'
import { Item, Loc, record, Stage, State, toTicks, type Flight, type GameObject, type World } from '../state.ts'

/** Čísla majitelů kufrů začínají tady, aby se nepletla s čísly cestujících. */
export const BAG_OWNER = 1 << 24

/** Ohlašuje lety, pouští cestující dovnitř, řídí nástup a odlety. */
export function updateFlights(w: World): void {
  for (const g of w.ofKind('gate')) {
    if (g.flight < 0) announce(w, g)
    else board(w, g)
  }
  for (const f of w.flights.values()) if (f.spawned < due(w, f) && spawn(w, f)) f.spawned++
}

function announce(w: World, g: GameObject): void {
  // Let, který přišel o gate, má přednost před novým.
  for (const f of w.flights.values()) {
    if (f.gate >= 0 || f.airline !== g.airline) continue
    f.gate = g.id
    g.flight = f.id
    return
  }
  if (g.timer > 0) { g.timer--; return }
  // Kontrakty jedné společnosti se u jejích gatů střídají.
  let c: Contract | null = null
  for (const x of w.contracts) if (x.airline === g.airline && (!c || x.lastFlight < c.lastFlight)) c = x
  if (!c) return
  c.lastFlight = w.tick
  const f: Flight = {
    id: w.nextFlightId++, contract: c.id, airline: c.airline, reward: c.reward, bagShare: c.bagShare,
    boxesMin: c.boxesMin, boxesMax: c.boxesMax, total: c.passengers,
    spawned: 0, boarded: 0, bags: 0, loaded: 0, startTick: w.tick, gate: g.id,
  }
  w.flights.set(f.id, f)
  g.flight = f.id
}

/** Kolik cestujících už k letišti dorazilo, rovnoměrně během příchozího okna. */
export function due(w: World, f: Flight): number {
  const passed = (w.tick - f.startTick) / toTicks(w.data.arrivalWindow)
  return Math.min(f.total, 1 + Math.floor(passed * f.total))
}

function spawn(w: World, f: Flight): boolean {
  const entrances = w.ofKind('entrance')
  const room = w.data.objects.entrance.queue
  for (let k = 0; k < entrances.length; k++) {
    const e = entrances[(w.nextEntrance + k) % entrances.length]
    if (!e.usable || e.inbound >= room) continue
    w.nextEntrance = (w.nextEntrance + k + 1) % entrances.length
    const i = w.people.add()
    const p = w.people.f
    p.stage[i] = Stage.COUNTER
    p.state[i] = State.CHOOSE
    p.tile[i] = e.exit
    p.to[i] = e.exit
    p.station[i] = e.id
    p.slot[i] = -1
    p.flight[i] = f.id
    p.look[i] = w.rng.next()
    p.boxes[i] = w.rng.int(f.boxesMin, f.boxesMax)
    p.airline[i] = f.airline
    p.bag[i] = -1
    for (let n = 0; n < p.boxes[i]; n++) {
      const b = addItem(w, f, Item.TRAY, i)
      ;(n === 0 ? p.box0 : n === 1 ? p.box1 : p.box2)[i] = b
    }
    if (w.rng.int(1, 100) <= f.bagShare) {
      const bag = addItem(w, f, Item.BAG, 0)
      // Kufr cestuje sám, skupinu tvoří jen on.
      w.boxes.f.owner[bag] = BAG_OWNER + bag
      w.boxes.f.last[bag] = 1
      p.bag[i] = bag
      f.bags++
    }
    e.inbound++
    w.stats.spawned++
    return true
  }
  return false
}

function addItem(w: World, f: Flight, kind: number, owner: number): number {
  const i = w.boxes.add()
  const b = w.boxes.f
  b.owner[i] = owner
  b.loc[i] = Loc.CARRIED
  b.kind[i] = kind
  b.airline[i] = f.airline
  b.flight[i] = f.id
  return i
}

function board(w: World, g: GameObject): void {
  const f = w.flights.get(g.flight)!
  if (g.timer > 0) g.timer--
  if (g.queue.length > 0 && g.timer === 0 && w.people.f.to[g.queue[0]] === w.people.f.tile[g.queue[0]]) {
    w.people.remove(g.queue.shift()!)
    f.boarded++
    w.stats.boarded++
    record(g.log, w.tick)
    record(w.log, w.tick)
    g.timer = toTicks(w.data.objects.gate.seconds)
  }
  if (f.boarded === f.total && f.loaded === f.bags) {
    payFlight(w, f)
    w.flights.delete(f.id)
    w.stats.departed++
    g.flight = -1
    g.timer = toTicks(w.data.turnaround)
  }
}

/** Zbouraný gate pustí svůj let, ten počká na jiný. */
export function releaseGate(w: World, o: GameObject): void {
  const f = w.flights.get(o.flight)
  if (f) f.gate = -1
  o.flight = -1
}
