import { beepAt, needsHand } from '../stations/search.ts'
import { hurries, pickShop, timeLeft } from '../stations/shops.ts'
import { serviceTicks, slotsOf } from '../world/level.ts'
import { leads } from '../belts/cells.ts'
import type { Kind } from '../../data/objects.ts'
import { collect, finishPacking } from '../stations/reclaim.ts'
import { pathIn, pathLength } from '../../data/gate.ts'
import { finishBoarding } from '../flights/flights.ts'
import { finishService } from '../stations/stations.ts'
import { porterInFrame, takeTrays } from '../trays/trays.ts'
import { boxOf, Item, itemBit, Loc, Problem, Stage, State, toTicks, type GameObject, type World } from '../state.ts'
import { entryPos, ENTRIES, fieldOf } from '../world/flow.ts'
import { gateLocal } from '../world/gateroom.ts'
import { distance } from '../world/geometry.ts'
import { approach, claimPlace, follow, glide, unclaim, vacate } from './move.ts'

/** Jak často zkouší čekající cestující znovu najít další stanici (v ticích). */
const RETRY = 5
/** Odkud už jde rovnou na své místo (pole). */
const NEAR = 6
const STAGE_KIND: Kind[] = ['counter', 'deposit', 'frame', 'reclaim', 'gate', 'shop', 'search']

export function updatePeople(w: World): void {
  const p = w.people.f
  for (let i = 0; i < w.people.hi; i++) {
    if (!p.alive[i]) continue
    if (p.to[i] !== p.tile[i]) {
      if (++p.prog[i] < p.dur[i]) continue
      p.tile[i] = p.to[i]
      p.side[i] = 0
    }
    if (p.ghost[i] && w.occupant[p.tile[i]] === 0) { w.occupant[p.tile[i]] = i + 1; p.ghost[i] = 0 }
    switch (p.state[i]) {
      case State.CHOOSE:
        if ((w.tick + i) % RETRY === 0) choose(w, i)
        if (p.state[i] === State.CHOOSE) moveUp(w, i)
        break
      case State.WALK: case State.RECLAIM_WALK: case State.GATE_WALK:
        walk(w, i)
        break
      case State.TO_SLOT: {
        const o = w.objects.get(p.station[i])!
        if (approach(w, i, spotOf(o, p.slot[i]))) beginService(w, i)
        break
      }
      case State.QUEUE:
        if (p.stage[i] === Stage.SHOP && (w.tick + i) % 20 === 0 && hurries(w, i, w.objects.get(p.station[i])!)) {
          detach(w, i)
          advance(w, i, Stage.GATE)
        }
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
      case State.PACK: {
        const o = w.objects.get(p.station[i])!
        if (approach(w, i, spotOf(o, o.slots.indexOf(i))) && --p.timer[i] <= 0) finishPacking(w, i)
        break
      }
      case State.BOARD:
        if (++p.prog[i] >= p.dur[i]) finishBoarding(w, i)
        break
    }
  }
}

/** Kde stojí ten, koho stanice obsluhuje na daném místě. */
export function spotOf(o: GameObject, slot: number): number {
  return o.spots[Math.max(0, slot) % o.spots.length]
}

/** Kdo čeká u vstupu, postoupí od dveří dál, aby mohli přijít další. */
function moveUp(w: World, i: number): void {
  const p = w.people.f
  const o = w.objects.get(p.station[i])
  const tile = p.tile[i]
  if (!o) {
    // Bez cíle nesmí stát nikomu ve frontě ani v cestě k obsluze.
    if (p.goal[i] > 0) { if (approach(w, i, p.goal[i] - 1)) unclaim(w, i) }
    else if ((w.chainOwner[tile] || w.reserved[tile]) && (w.tick + i) % RETRY === 0) claimPlace(w, i, [], [tile])
    return
  }
  if (o.kind !== 'entrance' || w.chainOwner[p.tile[i]] !== o.id) return
  const next = o.chain[w.chainPos[p.tile[i]] + 1]
  if (next !== undefined && w.occupant[next] === 0) glide(w, i, next)
}

function beginService(w: World, i: number): void {
  const p = w.people.f
  const o = w.objects.get(p.station[i])!
  let ticks = serviceTicks(w, o)
  // Za rámem musí být kam vyjít a nesmí jím zrovna procházet nosič.
  if (o.kind === 'frame' && (w.occupant[o.exit] !== 0 || porterInFrame(w, o)) && ++p.wait[i] < 200) return
  if (o.kind === 'deposit' && !takeTrays(w, i, o)) {
    p.state[i] = State.WAIT_TRAYS
    p.problem[i] = Problem.NO_TRAYS
    return
  }
  p.problem[i] = Problem.NONE
  p.state[i] = State.SERVE
  if (o.kind === 'deposit') ticks = Math.round((ticks * w.flights.get(p.flight[i])!.unload) / 100)
  if (o.kind === 'frame') p.beep[i] = 0
  if (o.kind === 'frame' && beepAt(w, o)) {
    // Bez stanoviště ruční prohlídky zdrží prověření celý rám.
    if (needsHand(w, o)) { ticks += toTicks(w.data.handSeconds); o.held += toTicks(w.data.handSeconds) }
    else p.beep[i] = 1
  }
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

  if (stage === Stage.SHOP) {
    const shop = p.shops[i] > 0 ? pickShop(w, i) : null
    if (shop) { setOff(w, i, shop, State.WALK); shop.inbound++ }
    else advance(w, i, Stage.GATE)
    return
  }
  if (stage === Stage.GATE) {
    const gate = w.objects.get(w.flights.get(p.flight[i])!.gate)
    if (!gate) p.problem[i] = Problem.NO_STATION
    else if (!gate.usable || fieldOf(w, gate)[tile] < 0) p.problem[i] = Problem.NO_PATH
    else setOff(w, i, gate, State.GATE_WALK)
    return
  }

  const kind = STAGE_KIND[stage]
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
      const slots = slotsOf(w, o)
      if (load >= o.chain.length + slots) continue
      cost += (load * serviceTicks(w, o)) / slots
      // Mezi páskami se musí projít celá volná část.
      if (o.lane.length > 0) cost += Math.max(0, o.lane.length - load) * walkTicks
    }
    if (cost < bestCost) { best = o; bestCost = cost }
  }
  // Stanoviště prohlídky mezitím zmizelo, cestující pokračuje bez ní.
  if (stage === Stage.SEARCH && !reachable) { advance(w, i, Stage.RECLAIM); return }
  if (best) {
    if (kind === 'reclaim') headForReclaim(w, i, zoneWithBox(w, i) ?? best)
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
  const p = w.people.f
  leave(w, i)
  p.station[i] = o.id
  p.state[i] = state
  p.chain[i] = 0
  p.wait[i] = p.via[i] = 0
}

/** Jde k vyzvednutí a rovnou si zabere místo, kde počká na své věci. */
export function headForReclaim(w: World, i: number, o: GameObject): void {
  setOff(w, i, o, State.RECLAIM_WALK)
  claimPlace(w, i, o.chain, o.spots)
}

/** Uvolní místo v předchozí stanici. */
export function leave(w: World, i: number): void {
  const p = w.people.f
  const o = w.objects.get(p.station[i])
  if (o?.kind === 'entrance') o.inbound--
  else if (o && p.slot[i] >= 0) o.slots[p.slot[i]] = -1
  p.slot[i] = -1
  p.station[i] = -1
  unclaim(w, i)
}

function walk(w: World, i: number): void {
  const p = w.people.f
  const o = w.objects.get(p.station[i])!
  const tile = p.tile[i]
  const state = p.state[i]

  if (state === State.RECLAIM_WALK && w.tick % RETRY === 0) {
    const zone = zoneWithBox(w, i)
    if (zone && zone !== o && !holdsBox(w, i, o)) { headForReclaim(w, i, zone); return }
  }
  if (state === State.RECLAIM_WALK) {
    const place = p.goal[i] > 0 ? p.goal[i] - 1 : claimPlace(w, i, o.chain, o.spots)
    const field = fieldOf(w, o)
    if (place < 0 ? field[tile] <= 1 : tile === place) p.state[i] = State.RECLAIM_WAIT
    else if (field[tile] < 0) detach(w, i)
    else if (place >= 0 && distance(w, tile, place) <= NEAR) approach(w, i, place)
    // Podél řady dojde co nejblíž, i když jeho místo leží stranou.
    else if (!follow(w, i, field) && place >= 0) approach(w, i, place)
    return
  }

  if (state === State.WALK) while (p.chain[i] < ENTRIES - 1 && entryPos(o, p.chain[i]) < queueEnd(w, o)) p.chain[i]++
  const field = fieldOf(w, o, state === State.WALK ? p.chain[i] : 0)
  if (field[tile] === 0 || (state === State.WALK && w.chainOwner[tile] === o.id)) {
    if (state === State.WALK) join(w, i, o)
    else {
      o.queue.push(i)
      p.state[i] = State.GATE_WAIT
      p.late[i] = timeLeft(w, i) < 0 ? 1 : 0
      let seat = o.slots.indexOf(-1)
      if (seat < 0) seat = o.slots.length
      o.slots[seat] = i
      p.slot[i] = seat
      vacate(w, i)
      const path = pathIn(gateLocal(w, o, tile)[1], seat)
      p.to[i] = o.tiles[0]
      p.prog[i] = 0
      p.dur[i] = Math.max(1, Math.round(pathLength(path) * toTicks(1 / w.data.walkSpeed)))
    }
    return
  }
  if (!follow(w, i, field)) detach(w, i)
}

/** První místo za posledním čekajícím. */
function queueEnd(w: World, o: GameObject): number {
  const last = o.queue.length > 0 ? w.people.f.to[o.queue[o.queue.length - 1]] : -1
  return last >= 0 && w.chainOwner[last] === o.id ? w.chainPos[last] + 1 : 0
}

/** Kolikátý ve frontě stojí podle svého pole, -1 = mimo frontu. */
export function placeInQueue(w: World, o: GameObject, i: number): number {
  const t = w.people.f.to[i]
  return w.chainOwner[t] === o.id ? w.chainPos[t] : -1
}

/** Zařadí se podle toho, kde stojí. Pořadí ve frontě tak vždy odpovídá tomu, co je vidět. */
function join(w: World, i: number, o: GameObject): void {
  o.inbound--
  w.people.f.state[i] = State.QUEUE
  const place = placeInQueue(w, o, i)
  let k = o.queue.length
  while (k > 0 && placeInQueue(w, o, o.queue[k - 1]) > place) k--
  o.queue.splice(k, 0, i)
}

/** Po změně mapy si lidé, kterým se fronta pohnula pod nohama, dojdou na její konec znovu. */
export function requeue(w: World): void {
  const p = w.people.f
  for (const o of w.objects.values()) {
    if (o.queue.length === 0 || o.kind === 'gate') continue
    const old = o.queue
    o.queue = []
    for (const i of old) {
      if (o.chain.length === 0 ? o.spots.includes(p.to[i]) : placeInQueue(w, o, i) >= 0) { o.inbound++; join(w, i, o); continue }
      p.state[i] = State.WALK
      p.chain[i] = 0
      o.inbound++
    }
  }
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
    if (o.kind === 'frame' && state === State.SERVE) glide(w, i, p.tile[i])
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
    p.chain[i] = 0
    const o = w.objects.get(p.station[i])
    if (!o || o.usable) continue
    const s = p.state[i]
    // Hotový cestující místo opustí sám, nastupující už je v gatu.
    if (s === State.CHOOSE || s === State.UNLOAD || s === State.GATE_WAIT || s === State.BOARD) continue
    detach(w, i)
  }
  for (const o of w.ofKind('reclaim')) if (!o.usable) o.slots.fill(-1)
}

