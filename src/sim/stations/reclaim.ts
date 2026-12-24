import { approach, unclaim } from '../people/move.ts'
import { advance, headForReclaim, spotOf, zoneWithBox } from '../people/people.ts'
import { beltTicks } from '../belts/move.ts'
import { endCell } from '../belts/cells.ts'
import { BAG_OWNER } from '../flights/flights.ts'
import { serviceTicks, slotsOf } from '../world/level.ts'
import { boxOf, EMPTY_BIT, Item, Loc, record, Stage, State, type GameObject, type World } from '../state.ts'

function complete(w: World, i: number): boolean {
  for (let k = 0; k < w.people.f.boxes[i]; k++) if (w.boxes.f.loc[boxOf(w, i, k)] !== Loc.CARRIED) return false
  return true
}

/** Kompletní = všechny věci už má u sebe nebo leží v téhle zóně. */
function allHere(w: World, i: number, o: GameObject): boolean {
  const b = w.boxes.f
  for (let k = 0; k < w.people.f.boxes[i]; k++) {
    const box = boxOf(w, i, k)
    if (b.loc[box] !== Loc.CARRIED && !(b.loc[box] === Loc.ZONE && b.ref[box] === o.id)) return false
  }
  return true
}

/**
 * Sundává boxy z konce pásu na místa vyzvedávací zóny.
 * Místo patří jednomu cestujícímu. Když není volné, box čeká a brzdí pás.
 */
export function updateReclaims(w: World): void {
  const c = w.cells
  const b = w.boxes.f
  for (const o of w.ofKind('reclaim')) {
    const cell = endCell(o)
    if (o.trays > 0 && c.item[cell + 1] < 0 && c.reach[cell + 1] & EMPTY_BIT) sendEmpty(w, o, cell + 1)
    const item = c.item[cell]
    const reserved = o.wantSlot
    o.wantSlot = 0
    if (!o.usable || item < 0 || c.prog[cell] < c.dur[cell]) continue
    // Neodvezené prázdné boxy zabírají místo a zastaví pás.
    if (o.trays >= w.data.reclaimLimit) continue
    const owner = b.owner[item]
    if (!o.slots.includes(owner)) {
      const slots = Math.min(slotsOf(w, o), o.slots.length)
      let free = -1
      for (let s = 0; s < slots && free < 0; s++) if (o.slots[s] < 0) free = s
      if (free >= 0 && reserved > 0) continue
      // Po bourání můžou věci přijet na přeskáčku. Kdo na zbytek ještě čeká, místo uvolní,
      // jinak by se zóna mohla zaseknout.
      for (let s = 0; s < slots && free < 0; s++) if (!allHere(w, o.slots[s], o)) free = s
      if (free < 0) continue
      o.slots[free] = owner
    }
    c.item[cell] = -1
    b.loc[item] = Loc.ZONE
    b.ref[item] = o.id
  }
}

/** Vede odsud pás k vratnému bodu? Pak prázdné boxy odjedou samy, bez nosiče. */
function sendEmpty(w: World, o: GameObject, cell: number): void {
  const c = w.cells
  const b = w.boxes.f
  const box = w.boxes.add()
  b.kind[box] = Item.EMPTY
  b.owner[box] = BAG_OWNER + box
  b.last[box] = 1
  b.screened[box] = 1
  b.loc[box] = Loc.BELT
  b.ref[box] = cell
  c.item[cell] = box
  c.prog[cell] = Math.floor(beltTicks(w) / 2)
  c.from[cell] = c.dir[cell]
  o.trays--
}

/** Cestující čeká ve vyzvedávací zóně a bere si své věci. */
export function collect(w: World, i: number): void {
  const p = w.people.f
  const b = w.boxes.f
  const o = w.objects.get(p.station[i])!
  for (let k = 0; k < p.boxes[i]; k++) {
    const box = boxOf(w, i, k)
    if (b.loc[box] === Loc.ZONE && b.ref[box] === o.id) b.loc[box] = Loc.CARRIED
  }
  let slot = o.slots.indexOf(i)
  if (complete(w, i)) {
    if (slot < 0) {
      slot = o.slots.indexOf(-1)
      if (slot < 0) { o.wantSlot++; return }
      o.slots[slot] = i
    }
    unclaim(w, i)
    p.wait[i] = 0
    p.state[i] = State.PACK
    p.timer[i] = serviceTicks(w, o)
    return
  }
  const other = zoneWithBox(w, i)
  if (other) {
    if (slot >= 0) o.slots[slot] = -1
    headForReclaim(w, i, other)
    return
  }
  if (slot >= 0) { unclaim(w, i); approach(w, i, spotOf(o, slot)) }
}

export function finishPacking(w: World, i: number): void {
  const p = w.people.f
  const o = w.objects.get(p.station[i])!
  for (let k = 0; k < p.boxes[i]; k++) w.boxes.remove(boxOf(w, i, k))
  p.boxes[i] = 0
  o.trays += p.trays[i]
  p.trays[i] = 0
  record(o.log, w.tick)
  o.slots[o.slots.indexOf(i)] = -1
  p.station[i] = -1
  advance(w, i, Stage.SHOP)
}
