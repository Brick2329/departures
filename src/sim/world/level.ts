import type { Upgrade } from '../../data/upgrades.ts'
import { toTicks, type GameObject, type World } from '../state.ts'

/** Pásové objekty, které se vylepšují po celých úsecích. */
const LINE = new Set<string>(['belt', 'merger', 'splitter', 'crossing', 'underpass', 'chute'])

export function onLine(o: GameObject): boolean {
  return LINE.has(o.kind)
}

/** Koupené vylepšení objektu. */
export function upgradeOf(w: World, o: GameObject): Upgrade | undefined {
  return o.level > 0 ? w.data.upgrades[o.kind]?.[o.level - 1] : undefined
}

/** Doba obsluhy nebo průjezdu objektu v ticích. */
export function serviceTicks(w: World, o: GameObject): number {
  return toTicks(w.data.objects[o.kind].seconds * (upgradeOf(w, o)?.time ?? 1))
}

/** Kolik lidí se tu obslouží najednou. */
export function slotsOf(w: World, o: GameObject): number {
  const n = w.data.objects[o.kind].slots
  return upgradeOf(w, o)?.bothSides ? Math.max(n, Math.min(n * 2, o.spots.length)) : n
}

export function wageOf(w: World, o: GameObject): number {
  // Volný gate ani jeho nakládka nikoho nezaměstnávají.
  if ((o.kind === 'gate' || o.kind === 'loader') && o.airline < 0) return 0
  const def = w.data.objects[o.kind]
  return (upgradeOf(w, o)?.staff ?? def.staff) * def.wage
}

/** Kolik boxů se vejde k vratnému bodu. */
export function rackSize(w: World, o: GameObject): number {
  return Math.round(w.data.returnCapacity * (upgradeOf(w, o)?.capacity ?? 1))
}

/** Cena vylepšení, která už objekt má. */
export function investedIn(w: World, o: GameObject): number {
  const list = w.data.upgrades[o.kind] ?? []
  let sum = 0
  for (let k = 0; k < o.level; k++) sum += list[k]?.price ?? 0
  return sum
}

/** Za kolik se objekt zbourá: pořizovací cena, vylepšení a pásky fronty. */
export function valueOf(w: World, o: GameObject): number {
  return w.data.objects[o.kind].price + investedIn(w, o) + o.lane.length * w.data.lanePrice
}

/** Další vylepšení a objekty, kterých se týká. U pásu je to celý souvislý úsek mezi stanicemi. */
export function nextUpgrade(w: World, o: GameObject): { upgrade: Upgrade; objects: GameObject[]; price: number } | null {
  const upgrade = w.data.upgrades[o.kind]?.[o.level]
  if (!upgrade) return null
  const objects = onLine(o) ? stretch(w, o).filter((x) => x.level === o.level) : [o]
  return { upgrade, objects, price: upgrade.price * objects.length }
}

function stretch(w: World, from: GameObject): GameObject[] {
  const c = w.cells
  const seen = new Set([from.id])
  const list = [from]
  for (let h = 0; h < list.length; h++) {
    const o = list[h]
    for (let i = o.cell; i >= 0 && i < w.cellCount && c.obj[i] === o.id; i++) {
      for (const n of [c.next[i], c.out0[i], c.out1[i], c.out2[i], c.in0[i], c.in1[i], c.in2[i]]) {
        const x = n < 0 ? undefined : w.objects.get(c.obj[n])
        if (!x || seen.has(x.id) || !onLine(x)) continue
        seen.add(x.id)
        list.push(x)
      }
    }
  }
  return list
}
