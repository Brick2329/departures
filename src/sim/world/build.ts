import type { Kind } from '../../data/objects.ts'
import { extractBoxes, rebuildCells, rehomeStrays } from '../belts/cells.ts'
import { airlines } from '../../data/airlines.ts'
import { acceptContract, endContract, netWorth, refreshOffers } from '../economy/economy.ts'
import { releaseGate } from '../flights/flights.ts'
import { settle } from '../people/move.ts'
import { detachAll, releaseUnusable, requeue } from '../people/people.ts'
import type { GameObject, World } from '../state.ts'
import { footprint, side, step } from './geometry.ts'
import { expandMap, landPrice } from './expand.ts'
import { rebuildQueues } from './queues.ts'
import { emptyTrays, rebuildTrays } from '../trays/trays.ts'
import { rebuildWages } from '../stats.ts'

export type Command =
  | { type: 'place'; kind: Kind; x: number; y: number; rot?: number; flip?: boolean }
  | { type: 'move'; id: number; x: number; y: number; rot?: number; flip?: boolean }
  | { type: 'rotate'; id: number }
  | { type: 'remove'; id: number }
  /** Společnost přepážky nebo gatu. */
  | { type: 'assign'; id: number; airline: number }
  /** Filtr rozdělovače, airline -1 ho vypne. */
  | { type: 'filter'; id: number; airline: number; out: number }
  | { type: 'accept'; id: number }
  | { type: 'endContract'; id: number }
  /** Nákup parcely podél strany: 0 vpravo, 1 dole, 2 vlevo, 3 nahoře. */
  | { type: 'expand'; dir: number }
  /** Jen ladicí panel: přidá peníze a reputaci. */
  | { type: 'grant'; money: number; reputation: number }
  /** Nákup boxů. */
  | { type: 'trays'; count: number }
  /** Změna hodnoty za běhu. Rozměry mapy a objektů jdou měnit jen s novou hrou. */
  | { type: 'tune'; kind: Kind; field: 'seconds' | 'slots' | 'queue' | 'wage' | 'price'; value: number }
  | { type: 'tune'; kind: null; field: GlobalField; value: number }

export type GlobalField = 'beltSpeed' | 'walkSpeed' | 'arrivalWindow' | 'turnaround' | 'returnCapacity' | 'returnRange' | 'reclaimLimit' | 'porterCarry' | 'porterSeconds' | 'dayLength' | 'loaderRange'

export type BuildError = 'outOfMap' | 'occupied' | 'wrongZone' | 'noRoomForPeople' | 'notFound' | 'badValue' | 'noMoney' | 'locked' | 'reserve'
export type Result = { ok: true; id: number } | { ok: false; error: BuildError }

const fail = (error: BuildError): Result => ({ ok: false, error })

/** Ověří umístění. `ignore` je id objektu, který se právě přesouvá. */
export function checkPlacement(
  w: World, kind: Kind, x: number, y: number, rot: number, ignore = 0,
): BuildError | null {
  const def = w.data.objects[kind]
  const fp = footprint(w, def, x, y, rot)
  if (!fp) return 'outOfMap'
  for (const t of fp.tiles) if (w.objectAt[t] !== 0 && w.objectAt[t] !== ignore) return 'occupied'

  if (def.zone === 'wall') {
    // Průchod vede z veřejné části do bezpečnostní a středem leží ve stěně.
    if (rot !== 0) return 'wrongZone'
    if (side(w, fp.tiles[Math.floor(def.length / 2)]) !== 0) return 'wrongZone'
  } else {
    const s = side(w, fp.tiles[0])
    for (const t of fp.tiles) if (side(w, t) !== s || s === 0) return 'wrongZone'
    if (def.zone === 'public' && s !== -1) return 'wrongZone'
    if (def.zone === 'secure' && s !== 1) return 'wrongZone'
  }

  // Lidi pod novým objektem musí být kam posunout.
  for (const s of [-1, 1]) {
    let free = 0
    let needed = false
    for (let t = 0; t < w.walkable.length; t++) {
      if (side(w, t) !== s) continue
      if (fp.tiles.includes(t)) needed = true
      else if (w.walkable[t]) free++
    }
    if (needed && free === 0) return 'noRoomForPeople'
  }
  return null
}

export function occupy(w: World, o: GameObject): void {
  const def = w.data.objects[o.kind]
  const fp = footprint(w, def, o.x, o.y, o.rot, o.flip)!
  o.tiles = fp.tiles
  o.length = def.length
  for (const t of o.tiles) w.objectAt[t] = o.id
  o.exit = o.kind === 'frame' || o.kind === 'entrance' ? step(w, o.tiles[0], o.rot) : -1
}

/** Vrátí lidi a věci z objektu do oběhu a uvolní jeho pole. */
function empty(w: World, o: GameObject): void {
  detachAll(w, o)
  extractBoxes(w, o)
  emptyTrays(w, o)
  for (const t of o.tiles) w.objectAt[t] = 0
  o.cell = -1
}

/** Přepočítá vše, co závisí na rozložení mapy. */
export function rebuild(w: World): void {
  w.version++
  w.byKind.clear()
  for (const o of w.objects.values()) {
    const list = w.byKind.get(o.kind)
    if (list) list.push(o)
    else w.byKind.set(o.kind, [o])
  }
  for (let t = 0; t < w.walkable.length; t++) {
    w.walkable[t] = w.objectAt[t] === 0 && side(w, t) !== 0 ? 1 : 0
  }
  w.staffWalkable.set(w.walkable)
  for (const o of w.ofKind('frame')) w.staffWalkable[o.tiles[0]] = 1
  rebuildQueues(w)
  rebuildCells(w)
  rebuildTrays(w)
  rebuildWages(w)
  releaseUnusable(w)
  rehomeStrays(w)
  settle(w)
  requeue(w)
}

const WHOLE = new Set<string>(['slots', 'queue', 'returnCapacity', 'returnRange', 'reclaimLimit', 'porterCarry', 'loaderRange'])
const POSITIVE = new Set<string>(['beltSpeed', 'walkSpeed', 'returnCapacity', 'returnRange', 'reclaimLimit', 'porterCarry', 'dayLength', 'loaderRange'])

/** Nová stanice dostane společnost s kontraktem, která jich zatím má nejméně. */
function defaultAirline(w: World, kind: Kind): number {
  let best = w.contracts[0]?.airline ?? 0
  let fewest = Infinity
  for (const c of w.contracts) {
    const n = w.ofKind(kind).filter((o) => o.airline === c.airline).length
    if (n < fewest) { best = c.airline; fewest = n }
  }
  return best
}

function tune(w: World, c: Extract<Command, { type: 'tune' }>): Result {
  const whole = WHOLE.has(c.field)
  if (!Number.isFinite(c.value) || c.value < 0 || (whole && !Number.isInteger(c.value))) return fail('badValue')
  if (c.kind === null) {
    if (POSITIVE.has(c.field) && c.value === 0) return fail('badValue')
    w.data[c.field] = c.value
  } else {
    // Stanice bez míst obsluhy je nemá mít a ostatní je musí mít aspoň jedno.
    if (c.field === 'slots' && (c.value > 0) !== (w.data.objects[c.kind].slots > 0)) return fail('badValue')
    w.data.objects[c.kind][c.field] = c.value
  }
  rebuild(w)
  return { ok: true, id: 0 }
}

/** Provede příkaz. S `free` staví bez placení a zámků, pro připravené scény. */
export function execute(w: World, c: Command, free = w.sandbox): Result {
  if (c.type === 'place') {
    const rot = c.rot ?? 0
    const error = checkPlacement(w, c.kind, c.x, c.y, rot)
    if (error) return fail(error)
    const def = w.data.objects[c.kind]
    if (!free) {
      if (def.locked && !w.sortingUnlocked) return fail('locked')
      if (w.money < def.price) return fail('noMoney')
      w.money -= def.price
    }
    const o: GameObject = {
      id: w.nextObjectId++, kind: c.kind, x: c.x, y: c.y, rot, flip: c.flip ?? false,
      airline: c.kind === 'counter' || c.kind === 'gate' ? defaultAirline(w, c.kind) : -1, filter: -1, filterOut: 0,
      tiles: [], length: def.length, spots: [], chain: [], exit: -1, usable: false, cell: -1,
      slots: new Array<number>(def.slots).fill(-1),
      queue: [], inbound: 0, pending: [], wantSlot: 0, timer: 0, flight: -1, log: [], issue: null,
      trays: 0, porter: null, working: 0, blocked: 0,
      fields: [], fieldVersions: [], staffField: null, staffFieldVersion: 0,
    }
    w.objects.set(o.id, o)
    occupy(w, o)
    rebuild(w)
    return { ok: true, id: o.id }
  }

  if (c.type === 'tune') return tune(w, c)
  if (c.type === 'trays') {
    if (!Number.isInteger(c.count) || c.count <= 0) return fail('badValue')
    const price = c.count * w.data.trayPrice
    if (!free) {
      if (w.money < price) return fail('noMoney')
      // Tyhle výdaje se nevracejí, na základní linku musí vždycky zbýt.
      if (netWorth(w) - price < w.data.worthFloor) return fail('reserve')
      w.money -= price
    }
    w.traysTotal += c.count
    w.traysLoose += c.count
    return { ok: true, id: 0 }
  }

  if (c.type === 'grant') {
    if (!Number.isFinite(c.money) || !Number.isFinite(c.reputation)) return fail('badValue')
    w.money += c.money
    w.reputation += c.reputation
    refreshOffers(w)
    return { ok: true, id: 0 }
  }
  if (c.type === 'accept') return acceptContract(w, c.id) ? { ok: true, id: c.id } : fail('notFound')
  if (c.type === 'endContract') return endContract(w, c.id) ? { ok: true, id: c.id } : fail('notFound')
  if (c.type === 'expand') {
    if (![0, 1, 2, 3].includes(c.dir)) return fail('badValue')
    const price = landPrice(w, c.dir)
    if (!free) {
      if (w.money < price) return fail('noMoney')
      // Tyhle výdaje se nevracejí, na základní linku musí vždycky zbýt.
      if (netWorth(w) - price < w.data.worthFloor) return fail('reserve')
      w.money -= price
    }
    expandMap(w, c.dir)
    rebuild(w)
    return { ok: true, id: 0 }
  }

  const o = w.objects.get(c.id)
  if (!o) return fail('notFound')

  if (c.type === 'assign') {
    if (!airlines[c.airline] || (o.kind !== 'counter' && o.kind !== 'gate')) return fail('badValue')
    if (o.airline === c.airline) return { ok: true, id: o.id }
    // Lidé původní společnosti si najdou jinou přepážku, let jiný gate.
    detachAll(w, o)
    if (o.kind === 'gate') releaseGate(w, o)
    o.airline = c.airline
    rebuild(w)
    return { ok: true, id: o.id }
  }

  if (c.type === 'filter') {
    if (o.kind !== 'splitter' || (c.airline !== -1 && !airlines[c.airline]) || ![0, 1, 2].includes(c.out)) return fail('badValue')
    o.filter = c.airline
    o.filterOut = c.out
    // Už zvolená větev nemusí novému filtru vyhovovat.
    w.cells.out[o.cell] = -1
    w.cells.group[o.cell] = -1
    rebuild(w)
    return { ok: true, id: o.id }
  }

  if (c.type === 'remove') {
    if (!free) w.money += w.data.objects[o.kind].price
    empty(w, o)
    releaseGate(w, o)
    w.objects.delete(o.id)
    rebuild(w)
    return { ok: true, id: o.id }
  }

  const x = c.type === 'move' ? c.x : o.x
  const y = c.type === 'move' ? c.y : o.y
  const rot = c.type === 'move' ? c.rot ?? o.rot : (o.rot + 1) % 4
  const error = checkPlacement(w, o.kind, x, y, rot, o.id)
  if (error) return fail(error)
  empty(w, o)
  o.x = x
  o.y = y
  o.rot = rot
  if (c.type === 'move' && c.flip !== undefined) o.flip = c.flip
  occupy(w, o)
  rebuild(w)
  return { ok: true, id: o.id }
}
