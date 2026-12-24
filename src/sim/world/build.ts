import type { Kind } from '../../data/objects.ts'
import { extractBoxes, rebuildCells, rehomeStrays } from '../belts/cells.ts'
import { airlines } from '../../data/airlines.ts'
import { acceptContract, endContract, netWorth, refreshOffers } from '../economy/economy.ts'
import { releaseGate } from '../flights/flights.ts'
import { settle } from '../people/move.ts'
import { detachAll, releaseUnusable, requeue } from '../people/people.ts'
import type { GameObject, World } from '../state.ts'
import { distance, footprint, side, step } from './geometry.ts'
import { orientCounters } from './orient.ts'
import { expandMap, landPrice } from './expand.ts'
import { addFixtures, dropEdge, liftEdge } from './fixtures.ts'
import { hasLane, mouthOf, rebuildQueues } from './queues.ts'
import { emptyTrays, rebuildTrays } from '../trays/trays.ts'
import { nextUpgrade, valueOf } from './level.ts'
import { FILTER_ALERT } from '../state.ts'
import { rebuildWages } from '../stats.ts'

export type Command =
  | { type: 'place'; kind: Kind; x: number; y: number; rot?: number; flip?: boolean }
  | { type: 'move'; id: number; x: number; y: number; rot?: number; flip?: boolean }
  | { type: 'rotate'; id: number }
  | { type: 'remove'; id: number }
  /** Společnost přepážky nebo gatu. U gatu -1 = volný. */
  | { type: 'assign'; id: number; airline: number }
  /** Fronta vyznačená páskami: pole od stanice ke konci. Prázdný seznam pásky odstraní. */
  | { type: 'lane'; id: number; tiles: number[] }
  /** Koupí další vylepšení, u pásu pro celý souvislý úsek. */
  | { type: 'upgrade'; id: number }
  /** Filtr rozdělovače, airline -1 ho vypne, `FILTER_ALERT` vybírá podezřelé boxy. */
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

export type GlobalField = 'beltSpeed' | 'walkSpeed' | 'arrivalWindow' | 'turnaround' | 'returnCapacity' | 'returnRange' | 'reclaimLimit' | 'porterCarry' | 'porterSeconds' | 'dayLength' | 'lanePrice' | 'freeTime' | 'shopVisits' | 'beepShare' | 'handSeconds' | 'unlockAll'

export type BuildError = 'outOfMap' | 'occupied' | 'wrongZone' | 'noRoomForPeople' | 'notFound' | 'badValue' | 'noMoney' | 'locked' | 'reserve' | 'fixed' | 'laneStart' | 'laneShape' | 'laneExit' | 'reputation' | 'maxLevel'
export type Result = { ok: true; id: number } | { ok: false; error: BuildError }

const fail = (error: BuildError): Result => ({ ok: false, error })

/** Průchody stěnou, které vzniknou samy, když pás stěnu přejede. Smí nahradit pás před ní. */
export const PASSAGES: Kind[] = ['tunnel', 'chute']

/** Ověří umístění. `ignore` je id objektu, který se právě přesouvá. */
export function checkPlacement(
  w: World, kind: Kind, x: number, y: number, rot: number, ignore = 0,
): BuildError | null {
  const def = w.data.objects[kind]
  if (def.fixed) return 'fixed'
  const fp = footprint(w, def, x, y, rot)
  if (!fp) return 'outOfMap'
  const free = (t: number) => w.objectAt[t] === 0 || w.objectAt[t] === ignore || (PASSAGES.includes(kind) && w.objects.get(w.objectAt[t])?.kind === 'belt')
  for (const t of fp.tiles) if (!free(t) || (w.laneAt[t] !== 0 && w.laneAt[t] !== ignore)) return 'occupied'

  if (def.zone === 'wall') {
    // Průchod vede z veřejné části do bezpečnostní, jen vratný tunel naopak. Druhé pole leží ve stěně.
    if (rot !== (kind === 'chute' ? 2 : 0)) return 'wrongZone'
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

/** Ověří frontu s páskami. Čte jen rozložení mapy, takže ji stejně zkontroluje i stavění. */
export function checkLane(w: World, o: Pick<GameObject, 'id' | 'kind' | 'spots' | 'lane'>, tiles: number[]): BuildError | null {
  if (!hasLane(w, o.kind) || o.spots.length === 0) return 'laneStart'
  if (tiles.length < 2 || tiles.length > w.data.laneMax || new Set(tiles).size !== tiles.length) return 'laneShape'
  const free = (t: number) => t >= 0 && (w.walkable[t] === 1 || w.laneAt[t] === o.id) && w.objectAt[t] === 0
  const zone = side(w, o.spots[0])
  const mouth = o.lane.length > 0 ? mouthOf(w, o.lane) : -1
  for (let k = 0; k < tiles.length; k++) {
    if (!free(tiles[k]) || (w.reserved[tiles[k]] && tiles[k] !== mouth) || side(w, tiles[k]) !== zone) return 'occupied'
    if (k > 0 && distance(w, tiles[k - 1], tiles[k]) !== 1) return 'laneShape'
  }
  if (!o.spots.some((s) => distance(w, s, tiles[0]) === 1)) return 'laneStart'
  // Obsloužený musí mít kudy odejít a na konec fronty musí jít přijít.
  const lane = new Set(tiles)
  const open = (t: number) => free(t) && !lane.has(t)
  const tail = tiles[tiles.length - 1]
  const seen = new Set(o.kind === 'frame' ? [] : o.spots.filter(open))
  if (o.kind === 'frame') return [0, 1, 2, 3].some((d) => { const n = step(w, tail, d); return open(n) && !o.spots.includes(n) }) ? null : 'laneExit'
  for (const t of seen) for (let d = 0; d < 4; d++) {
    const n = step(w, t, d)
    if (n < 0 || seen.has(n) || !open(n)) continue
    seen.add(n)
    if (!o.spots.includes(n) && distance(w, n, tail) === 1) return null
  }
  return 'laneExit'
}

/** Odstraní pásky a vrátí za ně peníze. */
function dropLane(w: World, o: GameObject, free: boolean): void {
  if (!free) w.money += o.lane.length * w.data.lanePrice
  o.lane = []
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
export function empty(w: World, o: GameObject): void {
  detachAll(w, o)
  extractBoxes(w, o)
  emptyTrays(w, o)
  clearTiles(w, o)
  o.cell = -1
}

export function clearTiles(w: World, o: GameObject): void {
  for (const t of o.tiles) w.objectAt[t] = 0
}

/** Založí objekt a zabere jeho pole. Mapu je potom potřeba přepočítat. */
export function addObject(w: World, kind: Kind, x: number, y: number, rot = 0, flip = false): GameObject {
  const def = w.data.objects[kind]
  const o: GameObject = {
    id: w.nextObjectId++, kind, x, y, rot, flip, airline: -1, filter: -1, filterOut: 0,
    tiles: [], length: def.length, spots: [], chain: [], lane: [], level: 0, look: 0, fed: false, held: 0, earned: 0, exit: -1, usable: false, cell: -1,
    slots: new Array<number>(def.slots).fill(-1),
    queue: [], inbound: 0, pending: [], wantSlot: 0, timer: 0, flight: -1, log: [], issue: null,
    trays: 0, porter: null, working: 0, blocked: 0,
    fields: [], fieldVersions: [], staffField: null, staffFieldVersion: 0,
  }
  // Nový obchod vypadá jinak než ty, co už stojí.
  if (kind === 'shop') o.look = nextLook(w.objects.values())
  w.objects.set(o.id, o)
  occupy(w, o)
  return o
}

/** Podoba dalšího obchodu: ta, které je na letišti nejméně. */
export function nextLook(objects: Iterable<Pick<GameObject, 'kind' | 'look'>>): number {
  const counts = [0, 0, 0, 0]
  for (const o of objects) if (o.kind === 'shop') counts[o.look]++
  return counts.indexOf(Math.min(...counts))
}

function indexKinds(w: World): void {
  w.byKind.clear()
  for (const o of w.objects.values()) {
    const list = w.byKind.get(o.kind)
    if (list) list.push(o)
    else w.byKind.set(o.kind, [o])
  }
}

/** Přepočítá vše, co závisí na rozložení mapy. */
export function rebuild(w: World): void {
  w.version++
  indexKinds(w)
  w.openTiles()
  // Při stavění celé linky naráz stačí drahý zbytek spočítat jednou nakonec.
  if (w.building) return
  orientCounters(w)
  rebuildQueues(w)
  rebuildCells(w)
  rebuildTrays(w)
  rebuildWages(w)
  releaseUnusable(w)
  rehomeStrays(w)
  settle(w)
  requeue(w)
}

const WHOLE = new Set<string>(['slots', 'queue', 'returnCapacity', 'returnRange', 'reclaimLimit', 'porterCarry', 'shopVisits'])
const POSITIVE = new Set<string>(['beltSpeed', 'walkSpeed', 'returnCapacity', 'returnRange', 'reclaimLimit', 'porterCarry', 'dayLength'])

/** Nová stanice dostane společnost s kontraktem, která jich zatím má nejméně. U přepážky má přednost ta, která už má gate. */
export function defaultAirline(w: World, kind: Kind): number {
  let best = w.contracts[0]?.airline ?? 0
  let fewest = Infinity
  for (const c of w.contracts) {
    const n = w.ofKind(kind).filter((o) => o.airline === c.airline).length + (kind !== 'counter' || w.ofKind('gate').some((g) => g.airline === c.airline) ? 0 : 1000)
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
    if (c.field === 'unlockAll') refreshOffers(w)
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
      if (!w.data.unlockAll) {
        if (def.locked && !w.sortingUnlocked) return fail('locked')
        if (w.reputation < (def.reputation ?? 0)) return fail('reputation')
      }
      if (w.money < def.price) return fail('noMoney')
      w.money -= def.price
    }
    if (PASSAGES.includes(c.kind)) for (const t of footprint(w, def, c.x, c.y, rot)!.tiles) {
      const belt = w.objects.get(w.objectAt[t])
      if (!belt) continue
      if (!free) w.money += valueOf(w, belt)
      empty(w, belt)
      w.objects.delete(belt.id)
    }
    const o = addObject(w, c.kind, c.x, c.y, rot, c.flip)
    if (c.kind === 'counter') o.airline = defaultAirline(w, c.kind)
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
    const lifted = liftEdge(w, c.dir)
    expandMap(w, c.dir)
    dropEdge(w, c.dir, lifted)
    addFixtures(w)
    rebuild(w)
    return { ok: true, id: 0 }
  }

  const o = w.objects.get(c.id)
  if (!o) return fail('notFound')

  if (c.type === 'assign') {
    if (!(airlines[c.airline] || (c.airline === -1 && o.kind === 'gate')) || (o.kind !== 'counter' && o.kind !== 'gate')) return fail('badValue')
    if (o.airline === c.airline) return { ok: true, id: o.id }
    // Výběrem společnosti u gatu s ní hráč rovnou uzavře smlouvu.
    if (o.kind === 'gate' && c.airline >= 0 && !w.contracts.some((x) => x.airline === c.airline)) {
      const offer = w.offers.find((x) => x.airline === c.airline)
      if (offer) acceptContract(w, offer.id)
      else if (!free) return fail('reputation')
    }
    // Lidé původní společnosti si najdou jinou přepážku, let jiný gate.
    detachAll(w, o)
    if (o.kind === 'gate') releaseGate(w, o)
    o.airline = c.airline
    rebuild(w)
    return { ok: true, id: o.id }
  }

  if (c.type === 'filter') {
    if (o.kind !== 'splitter' || (c.airline !== -1 && c.airline !== FILTER_ALERT && !airlines[c.airline]) || ![0, 1, 2].includes(c.out)) return fail('badValue')
    o.filter = c.airline
    o.filterOut = c.out
    // Už zvolená větev nemusí novému filtru vyhovovat.
    w.cells.out[o.cell] = -1
    w.cells.group[o.cell] = -1
    rebuild(w)
    return { ok: true, id: o.id }
  }

  if (c.type === 'lane') {
    if (c.tiles.length > 0) {
      const error = checkLane(w, o, c.tiles)
      if (error) return fail(error)
      if (!free && w.money + (o.lane.length - c.tiles.length) * w.data.lanePrice < 0) return fail('noMoney')
    }
    dropLane(w, o, free)
    o.lane = [...c.tiles]
    if (!free) w.money -= o.lane.length * w.data.lanePrice
    rebuild(w)
    return { ok: true, id: o.id }
  }

  if (c.type === 'upgrade') {
    const next = nextUpgrade(w, o)
    if (!next) return fail('maxLevel')
    if (!free) {
      if (w.money < next.price) return fail('noMoney')
      w.money -= next.price
    }
    for (const x of next.objects) x.level++
    rebuild(w)
    return { ok: true, id: o.id }
  }

  if (w.data.objects[o.kind].fixed) return fail('fixed')

  if (c.type === 'remove') {
    if (!free) w.money += valueOf(w, o)
    dropLane(w, o, true)
    empty(w, o)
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
  // Pásky patří k místu, kde stanice stála.
  if (x !== o.x || y !== o.y || rot !== o.rot || (c.type === 'move' && c.flip !== undefined && c.flip !== o.flip)) dropLane(w, o, free)
  o.x = x
  o.y = y
  o.rot = rot
  if (c.type === 'move' && c.flip !== undefined) o.flip = c.flip
  occupy(w, o)
  rebuild(w)
  return { ok: true, id: o.id }
}
