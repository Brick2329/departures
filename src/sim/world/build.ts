import type { Kind } from '../../data/objects.ts'
import { extractBoxes, rebuildCells, rehomeStrays } from '../belts/cells.ts'
import { releaseGate } from '../flights/flights.ts'
import { detachAll, nudgePeople, releaseUnusable } from '../people/people.ts'
import { MAX_BOXES, type GameObject, type World } from '../state.ts'
import { footprint, side, step } from './geometry.ts'
import { rebuildQueues } from './queues.ts'
import { emptyTrays, rebuildTrays } from '../trays/trays.ts'
import { rebuildWages } from '../stats.ts'

export type Command =
  | { type: 'place'; kind: Kind; x: number; y: number; rot?: number; flip?: boolean }
  | { type: 'move'; id: number; x: number; y: number; rot?: number; flip?: boolean }
  | { type: 'rotate'; id: number }
  | { type: 'remove'; id: number }
  /** Nové boxy. Cenu dostanou ve fázi 4. */
  | { type: 'trays'; count: number }
  /** Změna hodnoty za běhu. Rozměry mapy a objektů jdou měnit jen s novou hrou. */
  | { type: 'tune'; kind: Kind; field: 'seconds' | 'slots' | 'queue' | 'wage'; value: number }
  | { type: 'tune'; kind: null; field: GlobalField; value: number }

export type GlobalField = 'beltSpeed' | 'walkSpeed' | 'arrivalWindow' | 'turnaround' | 'boxesMin' | 'boxesMax'
  | 'returnCapacity' | 'returnRange' | 'reclaimLimit' | 'porterCarry' | 'porterSeconds' | 'dayLength'

export type BuildError = 'outOfMap' | 'occupied' | 'wrongZone' | 'noRoomForPeople' | 'notFound' | 'badValue'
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
    if (side(w, fp.tiles[(fp.tiles.length - 1) / 2]) !== 0) return 'wrongZone'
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

function occupy(w: World, o: GameObject): void {
  const def = w.data.objects[o.kind]
  const fp = footprint(w, def, o.x, o.y, o.rot)!
  o.tiles = fp.tiles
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
function rebuild(w: World): void {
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
  nudgePeople(w)
}

const WHOLE = new Set<string>(['slots', 'queue', 'boxesMin', 'boxesMax', 'returnCapacity', 'returnRange', 'reclaimLimit', 'porterCarry'])
const POSITIVE = new Set<string>(['beltSpeed', 'walkSpeed', 'returnCapacity', 'returnRange', 'reclaimLimit', 'porterCarry', 'dayLength'])

function tune(w: World, c: Extract<Command, { type: 'tune' }>): Result {
  const whole = WHOLE.has(c.field)
  if (!Number.isFinite(c.value) || c.value < 0 || (whole && !Number.isInteger(c.value))) return fail('badValue')
  if (c.kind === null) {
    const boxesMin = c.field === 'boxesMin' ? c.value : w.data.boxesMin
    const boxesMax = c.field === 'boxesMax' ? c.value : w.data.boxesMax
    if (boxesMin < 1 || boxesMax > MAX_BOXES || boxesMin > boxesMax) return fail('badValue')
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

export function execute(w: World, c: Command): Result {
  if (c.type === 'place') {
    const rot = c.rot ?? 0
    const error = checkPlacement(w, c.kind, c.x, c.y, rot)
    if (error) return fail(error)
    const o: GameObject = {
      id: w.nextObjectId++, kind: c.kind, x: c.x, y: c.y, rot, flip: c.flip ?? false,
      tiles: [], spots: [], chain: [], exit: -1, usable: false, cell: -1,
      slots: new Array<number>(w.data.objects[c.kind].slots).fill(-1),
      queue: [], inbound: 0, pending: [], wantSlot: 0, timer: 0, flight: -1, log: [], issue: null,
      trays: 0, porter: null, working: 0, blocked: 0,
      field: null, fieldVersion: 0, staffField: null, staffFieldVersion: 0,
    }
    w.objects.set(o.id, o)
    occupy(w, o)
    rebuild(w)
    return { ok: true, id: o.id }
  }

  if (c.type === 'tune') return tune(w, c)
  if (c.type === 'trays') {
    if (!Number.isInteger(c.count) || c.count <= 0) return fail('badValue')
    w.traysTotal += c.count
    w.traysLoose += c.count
    return { ok: true, id: 0 }
  }

  const o = w.objects.get(c.id)
  if (!o) return fail('notFound')

  if (c.type === 'remove') {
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
