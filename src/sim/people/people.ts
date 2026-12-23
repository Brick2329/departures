import { leads } from '../belts/cells.ts'
import type { Kind } from '../../data/objects.ts'
import { collect, finishPacking } from '../stations/reclaim.ts'
import { finishService } from '../stations/stations.ts'
import { takeTrays } from '../trays/trays.ts'
import { boxOf, Item, itemBit, Loc, Problem, Stage, State, toTicks, type GameObject, type World } from '../state.ts'
import { fieldOf, nextTile } from '../world/flow.ts'
import { distance, side } from '../world/geometry.ts'

/** Jak často zkouší čekající cestující znovu najít další stanici (v ticích). */
const RETRY = 5
const STAGE_KIND: Kind[] = ['counter', 'deposit', 'frame', 'reclaim', 'gate']

/** Plynulý přesun na jiné pole. */
export function glide(w: World, i: number, to: number, ticks = 0): void {
  const p = w.people.f
  const from = p.tile[i]
  if (from === to) { p.to[i] = to; return }
  const dx = Math.abs((from % w.width) - (to % w.width))
  const dy = Math.abs(Math.floor(from / w.width) - Math.floor(to / w.width))
  p.to[i] = to
  p.prog[i] = 0
  p.dur[i] = ticks || Math.max(1, Math.round(Math.hypot(dx, dy) * toTicks(1 / w.data.walkSpeed)))
}

export function updatePeople(w: World): void {
  const p = w.people.f
  for (let i = 0; i < w.people.hi; i++) {
    if (!p.alive[i]) continue
    if (p.to[i] !== p.tile[i]) {
      if (++p.prog[i] < p.dur[i]) continue
      p.tile[i] = p.to[i]
    }
    switch (p.state[i]) {
      case State.CHOOSE:
        if ((w.tick + i) % RETRY === 0) choose(w, i)
        break
      case State.WALK: case State.RECLAIM_WALK: case State.GATE_WALK:
        walk(w, i)
        break
      case State.TO_SLOT:
        beginService(w, i)
        break
      case State.WAIT_TRAYS:
        if ((w.tick + i) % RETRY === 0) beginService(w, i)
        break
      case State.SERVE:
        if (--p.timer[i] <= 0) finishService(w, i)
        break
      case State.UNLOAD:
        if (!hasPending(w, i)) advance(w, i, p.stage[i] + 1)
        break
      case State.RECLAIM_WAIT:
        collect(w, i)
        break
      case State.PACK:
        if (--p.timer[i] <= 0) finishPacking(w, i)
        break
    }
  }
}

function beginService(w: World, i: number): void {
  const p = w.people.f
  const o = w.objects.get(p.station[i])!
  const ticks = toTicks(w.data.objects[o.kind].seconds)
  if (o.kind === 'deposit' && !takeTrays(w, i, o)) {
    p.state[i] = State.WAIT_TRAYS
    p.problem[i] = Problem.NO_TRAYS
    return
  }
  p.problem[i] = Problem.NONE
  p.state[i] = State.SERVE
  p.timer[i] = ticks
  if (o.kind === 'frame') {
    // Obsluha rámu je samotný průchod na druhou stranu.
    p.timer[i] = 0
    glide(w, i, o.exit, ticks)
  }
}

function hasPending(w: World, i: number): boolean {
  const o = w.objects.get(w.people.f.station[i])
  if (o?.kind === 'counter') return o.pending.length > 0
  for (let k = 0; k < w.people.f.boxes[i]; k++) {
    if (w.boxes.f.loc[boxOf(w, i, k)] === Loc.PENDING) return true
  }
  return false
}

/** Posune cestujícího do další části cesty a hned zkusí najít stanici. */
export function advance(w: World, i: number, stage: number): void {
  const p = w.people.f
  p.stage[i] = stage
  p.state[i] = State.CHOOSE
  choose(w, i)
}

/** Vybere stanici s nejkratším odhadem chůze a čekání a zarezervuje v ní místo. */
export function choose(w: World, i: number): void {
  const p = w.people.f
  const stage = p.stage[i]
  const tile = p.tile[i]
  p.problem[i] = Problem.NONE

  if (stage === Stage.GATE) {
    const gate = w.objects.get(w.flights.get(p.flight[i])!.gate)
    if (!gate) p.problem[i] = Problem.NO_STATION
    else if (!gate.usable || fieldOf(w, gate)[tile] < 0) p.problem[i] = Problem.NO_PATH
    else setOff(w, i, gate, State.GATE_WALK)
    return
  }

  const kind = STAGE_KIND[stage]
  const def = w.data.objects[kind]
  const walkTicks = toTicks(1 / w.data.walkSpeed)
  const all = w.ofKind(kind)
  let best: GameObject | null = null
  let bestCost = Infinity
  let reachable = false
  let unlinked: number = Problem.NONE
  let exists = false
  // Kudy musí vést pás: od odkládání k vyzvednutí, od přepážky k nakládce, ale jen s kufrem.
  const bit = kind === 'deposit' ? itemBit(Item.TRAY, p.airline[i])
    : kind === 'counter' && p.bag[i] >= 0 ? itemBit(Item.BAG, p.airline[i]) : 0
  for (const o of all) {
    if (kind === 'counter' && o.airline !== p.airline[i]) continue
    exists = true
    if (!o.usable) {
      if (o.issue === 'belt') unlinked = Problem.NO_BELT
      else if (o.issue === 'returns' && !unlinked) unlinked = Problem.NO_RETURNS
      continue
    }
    if (bit !== 0 && !leads(w, o, bit)) {
      unlinked = kind === 'counter' ? Problem.NO_BAG_ROUTE : Problem.NO_BELT
      continue
    }
    const d = fieldOf(w, o)[tile]
    if (d < 0) continue
    reachable = true
    let cost = d * walkTicks
    if (kind !== 'reclaim') {
      let load = o.inbound + o.queue.length
      for (const s of o.slots) if (s >= 0) load++
      if (load >= o.chain.length + def.slots) continue
      cost += (load * toTicks(def.seconds)) / def.slots
    }
    if (cost < bestCost) { best = o; bestCost = cost }
  }
  if (best) {
    if (kind === 'reclaim') setOff(w, i, zoneWithBox(w, i) ?? best, State.RECLAIM_WALK)
    else { setOff(w, i, best, State.WALK); best.inbound++ }
  } else if (!reachable) {
    p.problem[i] = unlinked ? unlinked : !exists ? Problem.NO_STATION : Problem.NO_PATH
  }
}

/** Dostupná vyzvedávací zóna, kde už leží něco cestujícího. */
export function zoneWithBox(w: World, i: number): GameObject | null {
  const b = w.boxes.f
  for (let k = 0; k < w.people.f.boxes[i]; k++) {
    const box = boxOf(w, i, k)
    if (b.loc[box] !== Loc.ZONE) continue
    const o = w.objects.get(b.ref[box])!
    if (o.usable && fieldOf(w, o)[w.people.f.tile[i]] >= 0) return o
  }
  return null
}

function setOff(w: World, i: number, o: GameObject, state: number): void {
  leave(w, i)
  w.people.f.station[i] = o.id
  w.people.f.state[i] = state
}

/** Uvolní místo v předchozí stanici. */
export function leave(w: World, i: number): void {
  const p = w.people.f
  const o = w.objects.get(p.station[i])
  if (o?.kind === 'entrance') o.inbound--
  else if (o && p.slot[i] >= 0) o.slots[p.slot[i]] = -1
  p.slot[i] = -1
  p.station[i] = -1
}

function walk(w: World, i: number): void {
  const p = w.people.f
  const o = w.objects.get(p.station[i])!
  const tile = p.tile[i]
  const state = p.state[i]

  if (state === State.RECLAIM_WALK && w.tick % RETRY === 0) {
    const zone = zoneWithBox(w, i)
    if (zone && zone !== o && !holdsBox(w, i, o)) { p.station[i] = zone.id; return }
  }

  const field = fieldOf(w, o)
  if (field[tile] === 0 || (state !== State.GATE_WALK && w.chainOwner[tile] === o.id)) {
    if (state === State.WALK) {
      o.inbound--
      o.queue.push(i)
      p.state[i] = State.QUEUE
      p.chain[i] = -1
    } else if (state === State.RECLAIM_WALK) {
      p.state[i] = State.RECLAIM_WAIT
    } else {
      o.queue.push(i)
      p.state[i] = State.GATE_WAIT
      glide(w, i, o.tiles[i % o.tiles.length])
    }
    return
  }
  const next = nextTile(w, field, tile)
  if (next >= 0) glide(w, i, next)
  else detach(w, i)
}

function holdsBox(w: World, i: number, o: GameObject): boolean {
  const b = w.boxes.f
  for (let k = 0; k < w.people.f.boxes[i]; k++) {
    const box = boxOf(w, i, k)
    if (b.loc[box] === Loc.ZONE && b.ref[box] === o.id) return true
  }
  return false
}

/** Zruší vazbu cestujícího na stanici. Hotové části cesty mu zůstanou. */
export function detach(w: World, i: number): void {
  const p = w.people.f
  const o = w.objects.get(p.station[i])
  const state = p.state[i]
  if (o) {
    if (state === State.WALK) o.inbound--
    const q = o.queue.indexOf(i)
    if (q >= 0) o.queue.splice(q, 1)
    if (o.kind === 'reclaim') {
      const s = o.slots.indexOf(i)
      if (s >= 0) o.slots[s] = -1
    }
    // Přerušený průchod rámem začne znovu na veřejné straně.
    if (o.kind === 'frame' && state === State.SERVE) p.to[i] = p.tile[i]
  }
  if (state === State.UNLOAD) p.stage[i]++
  // Nedokončené vykládání začne znovu, prázdné boxy se vrátí do skladu.
  if (state === State.SERVE && p.stage[i] === Stage.DEPOSIT) {
    w.traysLoose += p.trays[i]
    p.trays[i] = 0
  }
  p.problem[i] = Problem.NONE
  leave(w, i)
  p.state[i] = State.CHOOSE
}

export function detachAll(w: World, o: GameObject): void {
  const p = w.people.f
  for (let i = 0; i < w.people.hi; i++) if (p.alive[i] && p.station[i] === o.id) detach(w, i)
  o.slots.fill(-1)
}

/** Po změně mapy pustí lidi ze stanic, které přestaly fungovat. */
export function releaseUnusable(w: World): void {
  const p = w.people.f
  for (let i = 0; i < w.people.hi; i++) {
    if (!p.alive[i]) continue
    p.chain[i] = -1
    const o = w.objects.get(p.station[i])
    if (!o || o.usable) continue
    const s = p.state[i]
    // Hotový cestující místo opustí sám, nastupující už je v gatu.
    if (s === State.CHOOSE || s === State.UNLOAD || s === State.GATE_WAIT) continue
    detach(w, i)
  }
  for (const o of w.ofKind('reclaim')) if (!o.usable) o.slots.fill(-1)
}

/** Lidi, kterým někdo postavil objekt pod nohama, posune na nejbližší volné pole. */
export function nudgePeople(w: World): void {
  const p = w.people.f
  for (let i = 0; i < w.people.hi; i++) {
    if (!p.alive[i] || p.state[i] === State.GATE_WAIT || w.walkable[p.to[i]]) continue
    let best = -1
    let bestDist = Infinity
    for (let t = 0; t < w.walkable.length; t++) {
      if (!w.walkable[t] || side(w, t) !== side(w, p.to[i])) continue
      const d = distance(w, t, p.to[i])
      if (d < bestDist) { best = t; bestDist = d }
    }
    if (best >= 0) { p.tile[i] = best; p.to[i] = best }
  }
}
