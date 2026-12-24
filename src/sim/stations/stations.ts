import { slotsOf } from '../world/level.ts'
import { shopped } from './shops.ts'
import { queued, tryStep } from '../people/move.ts'
import { advance, leave, placeInQueue, spotOf } from '../people/people.ts'
import { boxOf, Loc, record, Stage, State, type GameObject, type World } from '../state.ts'
import { distance } from '../world/geometry.ts'

/** Posouvá fronty a posílá lidi z čela na volná místa obsluhy. */
export function updateQueues(w: World): void {
  const p = w.people.f
  for (const o of w.objects.values()) {
    if (o.queue.length === 0 || o.kind === 'gate' || !o.usable) continue
    const slots = Math.min(slotsOf(w, o), o.slots.length)
    for (let n = 0; n < slots && o.queue.length > 0; n++) {
      const s = freeSlot(w, o, slots)
      if (s < 0) break
      const i = o.queue[0]
      if (p.to[i] !== p.tile[i] || placeInQueue(w, o, i) > 0) break
      o.queue.shift()
      o.slots[s] = i
      p.slot[i] = s
      p.state[i] = State.TO_SLOT
      p.wait[i] = p.via[i] = 0
    }
    if (o.chain.length === 0) continue
    for (let k = 0; k < o.queue.length; k++) {
      const i = o.queue[k]
      if (p.to[i] !== p.tile[i]) continue
      const at = placeInQueue(w, o, i)
      if (at > k) tryStep(w, i, o.chain[at - 1], !queued(w, o.chain[at - 1]))
    }
  }
}

/** Volné místo obsluhy nejdál od čela fronty, aby první nezastoupil cestu druhému. */
function freeSlot(w: World, o: GameObject, slots: number): number {
  let best = -1
  let bestD = -1
  for (let s = 0; s < slots; s++) {
    if (o.slots[s] >= 0) continue
    const d = o.chain.length > 0 ? distance(w, o.chain[0], spotOf(o, s)) : 0
    if (d > bestD) { best = s; bestD = d }
  }
  return best
}

export function finishService(w: World, i: number): void {
  const p = w.people.f
  const o = w.objects.get(p.station[i])!
  record(o.log, w.tick)
  if (o.kind === 'counter') {
    const bag = p.bag[i]
    if (bag < 0) { advance(w, i, Stage.DEPOSIT); return }
    w.boxes.f.loc[bag] = Loc.PENDING
    w.boxes.f.ref[bag] = o.id
    o.pending.push(bag)
    p.bag[i] = -1
    p.state[i] = State.UNLOAD
  } else if (o.kind === 'deposit') {
    const b = w.boxes.f
    for (let k = 0; k < p.boxes[i]; k++) {
      const box = boxOf(w, i, k)
      b.loc[box] = Loc.PENDING
      b.ref[box] = o.id
      b.last[box] = k === p.boxes[i] - 1 ? 1 : 0
      // Zavazadlo veze poslední box, v ostatních jsou věci.
      b.shape[box] = b.last[box]
      o.pending.push(box)
    }
    p.state[i] = State.UNLOAD
  } else if (o.kind === 'shop') {
    shopped(w, i, o)
  } else {
    leave(w, i)
    const beeped = o.kind === 'frame' && p.beep[i] === 1
    p.beep[i] = 0
    advance(w, i, beeped ? Stage.SEARCH : Stage.RECLAIM)
  }
}

/** Nakládka předá kufr letadlu. Počítá se letu, ke kterému patří. */
export function updateLoaders(w: World): void {
  const c = w.cells
  for (const o of w.ofKind('loader')) {
    const cell = o.cell + o.tiles.length - 1
    const bag = c.item[cell]
    if (!o.usable || bag < 0 || c.prog[cell] < c.dur[cell]) continue
    c.item[cell] = -1
    const f = w.flights.get(w.boxes.f.flight[bag])
    if (f) f.loaded++
    w.boxes.remove(bag)
    record(o.log, w.tick)
  }
}
