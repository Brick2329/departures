import { advance, glide, zoneWithBox } from '../people/people.ts'
import { boxOf, Loc, record, Stage, State, toTicks, type GameObject, type World } from '../state.ts'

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
  const beltTicks = toTicks(1 / w.data.beltSpeed)
  for (const o of w.ofKind('reclaim')) {
    const cell = o.cell + o.tiles.length - 1
    const item = c.item[cell]
    const reserved = o.wantSlot
    o.wantSlot = 0
    if (!o.usable || item < 0 || c.prog[cell] < beltTicks) continue
    // Neodvezené prázdné boxy zabírají místo a zastaví pás.
    if (o.trays >= w.data.reclaimLimit) continue
    const owner = b.owner[item]
    if (!o.slots.includes(owner)) {
      const slots = Math.min(w.data.objects.reclaim.slots, o.slots.length)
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
    glide(w, i, o.spots[slot % o.spots.length])
    p.state[i] = State.PACK
    p.timer[i] = toTicks(w.data.objects.reclaim.seconds)
    return
  }
  const other = zoneWithBox(w, i)
  if (other) {
    if (slot >= 0) o.slots[slot] = -1
    p.station[i] = other.id
    p.state[i] = State.RECLAIM_WALK
    return
  }
  if (slot >= 0) glide(w, i, o.spots[slot % o.spots.length])
  else if (o.chain.length > 0) glide(w, i, o.chain[i % o.chain.length])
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
  advance(w, i, Stage.GATE)
}
