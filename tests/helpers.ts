import { gameData, type GameData } from '../src/data/game.ts'
import type { Sim } from '../src/sim/sim.ts'
import { boxOf, Loc, State } from '../src/sim/state.ts'

export function withData(change: (d: GameData) => void): GameData {
  const d = JSON.parse(JSON.stringify(gameData)) as GameData
  change(d)
  return d
}

/** Krokuje, dokud neplatí podmínka. Vrátí počet tiků, po vypršení limitu selže. */
export function runUntil(sim: Sim, done: () => boolean, limit: number): number {
  for (let n = 0; n < limit; n++) {
    if (done()) return n
    sim.step()
  }
  throw new Error(`Podmínka nenastala do ${limit} tiků. ${JSON.stringify({ ...sim.world.stats, ...sim.problems() })}`)
}

/** Najde každou nesrovnalost ve stavu: ztracené lidi, zdvojené boxy, špatně spočítané fronty. */
export function audit(sim: Sim): string[] {
  const w = sim.world
  const p = w.people.f
  const b = w.boxes.f
  const errors: string[] = []
  const check = (ok: boolean, text: string) => { if (!ok) errors.push(`tik ${w.tick}: ${text}`) }

  check(w.stats.spawned === w.stats.boarded + w.people.count, 'nesedí počet lidí')
  const inbound = new Map<number, number>()
  let boxes = 0
  let trays = w.traysLoose
  // Prázdné boxy na cestě po pásu.
  let empties = 0
  for (let i = 0; i < w.boxes.hi; i++) if (b.alive[i] && b.kind[i] === 3) empties++
  trays += empties
  for (const o of w.objects.values()) trays += o.trays + (o.porter?.load ?? 0)
  for (let i = 0; i < w.people.hi; i++) {
    if (!p.alive[i]) continue
    const s = p.state[i]
    trays += p.trays[i]
    check(p.trays[i] === 0 || p.trays[i] === p.boxes[i], `člověk ${i} má ${p.trays[i]} boxů místo ${p.boxes[i]}`)
    const o = w.objects.get(p.station[i])
    if (o && (s === State.WALK || o.kind === 'entrance')) inbound.set(o.id, (inbound.get(o.id) ?? 0) + 1)
    if (s === State.QUEUE || s === State.GATE_WAIT) check(o?.queue.filter((q) => q === i).length === 1, `člověk ${i} není ve frontě`)
    if (p.slot[i] >= 0) check(o?.slots[p.slot[i]] === i, `člověk ${i} nemá své místo`)
    if (s !== State.CHOOSE) check(o !== undefined, `člověk ${i} nemá stanici ve stavu ${s}`)
    for (let k = 0; k < p.boxes[i]; k++) {
      const box = boxOf(w, i, k)
      boxes++
      check(b.alive[box] === 1 && b.owner[box] === i, `box ${box} nepatří člověku ${i}`)
      const ref = w.objects.get(b.ref[box])
      if (b.loc[box] === Loc.BELT) check(w.cells.item[b.ref[box]] === box, `box ${box} není na pásu`)
      if (b.loc[box] === Loc.PENDING) check(ref?.pending.filter((x) => x === box).length === 1, `box ${box} není v odkládání`)
      if (b.loc[box] === Loc.ZONE) check(ref?.kind === 'reclaim', `box ${box} není ve vyzvednutí`)
    }
  }
  // Každé pole pojme jednoho člověka. Kdo se protáhl kolem jiného, má příznak.
  const standing = new Map<number, number>()
  for (let i = 0; i < w.people.hi; i++) {
    if (!p.alive[i] || p.state[i] === State.GATE_WAIT || p.state[i] === State.BOARD || p.ghost[i]) continue
    check(!standing.has(p.to[i]), `na poli ${p.to[i]} stojí ${i} i ${standing.get(p.to[i])}`)
    check(w.occupant[p.to[i]] === i + 1, `pole ${p.to[i]} neví o člověku ${i}`)
    standing.set(p.to[i], i)
  }
  check(w.occupant.reduce((n, v) => n + (v ? 1 : 0), 0) === standing.size, 'nesedí obsazená pole')
  // Kufry existují, dokud je nakládka nepředá letu.
  let bags = 0
  for (let i = 0; i < w.boxes.hi; i++) {
    if (!b.alive[i] || b.kind[i] !== 1) continue
    bags++
    const f = w.flights.get(b.flight[i])
    check(f?.airline === b.airline[i], `kufr ${i} nemá svůj let`)
    if (b.loc[i] === Loc.BELT) check(w.cells.item[b.ref[i]] === i, `kufr ${i} není na pásu`)
    else if (b.loc[i] === Loc.PENDING) check(w.objects.get(b.ref[i])?.pending.includes(i) ?? false, `kufr ${i} není ve stanici`)
    else if (b.loc[i] === Loc.CARRIED) check([...Array(w.people.hi).keys()].some((k) => p.alive[k] && p.bag[k] === i), `kufr ${i} nikdo nenese`)
    else check(b.loc[i] === Loc.STRAY, `kufr ${i} je na špatném místě`)
  }
  let expected = 0
  for (const f of w.flights.values()) expected += f.bags - f.loaded
  check(bags === expected, `nesedí počet kufrů: ${bags} z ${expected}`)
  check(boxes + bags + empties === w.boxes.count, 'nesedí počet boxů')
  check(trays === w.traysTotal, `nesedí zásoba boxů: ${trays} z ${w.traysTotal}`)
  let onBelts = 0
  for (let i = 0; i < w.boxes.hi; i++) if (b.alive[i] && b.loc[i] === Loc.BELT) onBelts++
  let items = 0
  for (let i = 0; i < w.cellCount; i++) if (w.cells.item[i] >= 0) items++
  check(onBelts === items, 'nesedí boxy na pásech')
  for (const o of w.objects.values()) {
    check(o.inbound === (inbound.get(o.id) ?? 0), `${o.kind} ${o.id}: inbound ${o.inbound}`)
    for (const q of o.queue) check(p.alive[q] === 1 && p.station[q] === o.id, `${o.kind} ${o.id}: cizí ve frontě`)
    if (o.kind !== 'reclaim') o.slots.forEach((q, s) => check(q < 0 || (p.station[q] === o.id && p.slot[q] === s), `${o.kind} ${o.id}: špatné místo`))
  }
  return errors
}
