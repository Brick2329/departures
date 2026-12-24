import { advance, leave } from '../people/people.ts'
import { Stage, toTicks, type GameObject, type World } from '../state.ts'
import { fieldOf } from '../world/flow.ts'
import { serviceTicks, slotsOf, upgradeOf } from '../world/level.ts'

/** Rezerva, s jakou se cestující vrací ke gatu (s). */
const SPARE = 8

/** Kolik tiků volného času ještě zbývá. */
export function timeLeft(w: World, i: number): number {
  return toTicks(w.data.freeTime) - (w.tick - w.people.f.born[i])
}

function walkTo(w: World, o: GameObject, tile: number): number {
  const d = fieldOf(w, o)[tile]
  return d < 0 ? Infinity : d * toTicks(1 / w.data.walkSpeed)
}

/** Obchod, který cestující stihne a pak ještě včas dojde ke gatu. Do stejného podruhé nejde. */
export function pickShop(w: World, i: number): GameObject | null {
  const p = w.people.f
  const gate = w.objects.get(w.flights.get(p.flight[i])!.gate)
  if (!gate?.usable) return null
  const left = timeLeft(w, i) - toTicks(SPARE)
  let best: GameObject | null = null
  let bestCost = left
  for (const o of w.ofKind('shop')) {
    if (!o.usable || o.id === p.lastShop[i]) continue
    let load = o.inbound + o.queue.length
    for (const s of o.slots) if (s >= 0) load++
    const slots = slotsOf(w, o)
    if (load >= o.chain.length + slots) continue
    const cost = walkTo(w, o, p.tile[i]) + (Math.floor(load / slots) + 1) * serviceTicks(w, o) + walkTo(w, gate, o.spots[0])
    if (cost < bestCost) { best = o; bestCost = cost }
  }
  return best
}

/** Čekání v obchodě se protáhlo, je čas jít. */
export function hurries(w: World, i: number, o: GameObject): boolean {
  const gate = w.objects.get(w.flights.get(w.people.f.flight[i])!.gate)
  return !!gate && timeLeft(w, i) < serviceTicks(w, o) + walkTo(w, gate, o.spots[0])
}

/** Zaplatí a jde dál: do dalšího obchodu, nebo ke gatu. */
export function shopped(w: World, i: number, o: GameObject): void {
  const p = w.people.f
  const f = w.flights.get(p.flight[i])!
  const paid = Math.round((f.spend * w.rng.int(60, 140) * (upgradeOf(w, o)?.spend ?? 1)) / 1000) * 10
  w.money += paid
  w.incomeToday += paid
  w.salesToday += paid
  w.stats.sales += paid
  o.earned += paid
  p.lastShop[i] = o.id
  p.shops[i]--
  leave(w, i)
  advance(w, i, Stage.SHOP)
}
