import type { Contract } from '../../data/contracts.ts'
import { pathLength, pathOut } from '../../data/gate.ts'
import { serviceTicks, upgradeOf } from '../world/level.ts'
import { payFlight } from '../economy/economy.ts'
import { lookOf } from '../people/look.ts'
import { glide } from '../people/move.ts'
import { leave } from '../people/people.ts'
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
  // Na gate bez pásu kufrů let nepřiletí, jen kdyby nikdo kufr neměl.
  for (const x of w.contracts) if (x.airline === g.airline && (g.fed || x.bagShare === 0) && (!c || x.lastFlight < c.lastFlight)) c = x
  if (!c) return
  c.lastFlight = w.tick
  const f: Flight = {
    id: w.nextFlightId++, contract: c.id, airline: c.airline, reward: c.reward, bagShare: c.bagShare,
    boxesMin: c.boxesMin, boxesMax: c.boxesMax,
    alarm: c.alarm, unload: c.unload, shoppers: c.shoppers, spend: c.spend, happy: 0,
    total: Math.round(c.passengers * (upgradeOf(w, g)?.capacity ?? 1)),
    spawned: 0, boarded: 0, bags: 0, loaded: 0, startTick: w.tick, gate: g.id, open: false,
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
    if (!e.usable || w.occupant[e.exit] !== 0 || e.inbound >= Math.min(room, e.chain.length)) continue
    w.nextEntrance = (w.nextEntrance + k + 1) % entrances.length
    const i = w.people.add()
    const p = w.people.f
    p.stage[i] = Stage.COUNTER
    p.state[i] = State.CHOOSE
    // Vyjde z dveří.
    p.tile[i] = p.to[i] = e.tiles[0]
    glide(w, i, e.exit)
    p.station[i] = e.id
    p.slot[i] = -1
    p.flight[i] = f.id
    p.look[i] = w.rng.next()
    p.born[i] = w.tick
    p.shops[i] = w.rng.int(1, 100) <= f.shoppers ? w.data.shopVisits : 0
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
      // Tvar kufru patří k podobě majitele.
      w.boxes.f.shape[bag] = lookOf(w, i) % 3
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
  // Nástup začne, až se sejde většina letu. Do té doby lidé sedí v čekárně.
  if (!f.open && f.boarded + g.queue.length >= Math.ceil(f.total * w.data.boardingShare)) f.open = true
  if (f.open && g.timer === 0) {
    const p = w.people.f
    const next = g.queue.findIndex((i) => p.to[i] === p.tile[i])
    if (next >= 0) {
      const i = g.queue.splice(next, 1)[0]
      p.state[i] = State.BOARD
      p.prog[i] = 0
      p.dur[i] = Math.max(1, Math.round(pathLength(pathOut(p.slot[i])) * toTicks(1 / w.data.walkSpeed)))
      g.timer = serviceTicks(w, g)
    }
  }
  if (f.boarded === f.total && f.loaded === f.bags) {
    payFlight(w, f)
    w.flights.delete(f.id)
    w.stats.departed++
    g.flight = -1
    g.timer = toTicks(w.data.turnaround)
  }
}

/** Cestující prošel nástupními dveřmi a opustil letiště. */
export function finishBoarding(w: World, i: number): void {
  const p = w.people.f
  const g = w.objects.get(p.station[i])!
  const f = w.flights.get(p.flight[i])!
  f.boarded++
  if (!p.late[i]) f.happy++
  leave(w, i)
  w.people.remove(i)
  w.stats.boarded++
  w.today.boarded++
  record(g.log, w.tick)
  record(w.log, w.tick)
}

/** Zbouraný gate pustí svůj let, ten počká na jiný. */
export function releaseGate(w: World, o: GameObject): void {
  const f = w.flights.get(o.flight)
  if (f) f.gate = -1
  o.flight = -1
}
