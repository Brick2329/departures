import { cellTicks } from './belts/move.ts'
import { newDay } from './economy/economy.ts'
import { PorterState, State, toTicks, type GameObject, type World } from './state.ts'

/** Za jak dlouho se ukazatele ustálí (s). */
const WINDOW = 30

export function rebuildWages(w: World): void {
  w.wagesPerDay = 0
  for (const o of w.objects.values()) {
    // Volný gate ani jeho nakládka nikoho nezaměstnávají.
    if ((o.kind === 'gate' || o.kind === 'loader') && o.airline < 0) continue
    const def = w.data.objects[o.kind]
    w.wagesPerDay += def.staff * def.wage
  }
}

/** Mzda nabíhá průběžně a zaplatí se na konci dne, takže bourání těsně před výplatou nic neušetří. */
export function updateStats(w: World): void {
  const day = toTicks(w.data.dayLength)
  w.wagesDue += w.wagesPerDay
  if (w.tick % day === 0) {
    newDay(w, Math.round(w.wagesDue / day))
    w.wagesDue = 0
  }
  const k = 1 / toTicks(WINDOW)
  const ticks = cellTicks(w)
  for (const o of w.objects.values()) {
    let working = 0
    let blocked = 0
    if (o.kind === 'returns') {
      working = o.porter && o.porter.state !== PorterState.IDLE ? 1 : 0
    } else if (o.kind === 'gate') {
      working = o.flight >= 0 && o.timer > 0 ? 1 : 0
    } else if (o.slots.length > 0) {
      for (const i of o.slots) {
        if (i < 0) continue
        if (isStuck(w, i)) blocked++
        else if (isServed(w, i)) working++
      }
      const slots = Math.max(1, w.data.objects[o.kind].slots)
      working = Math.min(1, working / slots)
      blocked = Math.min(1, blocked / slots)
      if (o.kind === 'reclaim' && o.trays >= w.data.reclaimLimit) blocked = 1
    } else if (o.cell >= 0) {
      ;[working, blocked] = beltLoad(w, o, ticks)
    }
    o.working += (working - o.working) * k
    o.blocked += (blocked - o.blocked) * k
  }
}

function isServed(w: World, i: number): boolean {
  const s = w.people.f.state[i]
  return s === State.SERVE || s === State.TO_SLOT || s === State.PACK
}

/** Obsluha skončila nebo nemůže začít, ale místo je pořád obsazené. */
function isStuck(w: World, i: number): boolean {
  const s = w.people.f.state[i]
  return s === State.CHOOSE || s === State.UNLOAD || s === State.WAIT_TRAYS
}

function beltLoad(w: World, o: GameObject, ticks: number[]): [number, number] {
  const c = w.cells
  const station = o.kind === 'xray' || o.kind === 'tunnel' || o.kind === 'loader'
  let moving = 0
  let standing = 0
  let cells = 0
  for (let i = o.cell; i < w.cellCount && c.obj[i] === o.id; i++) {
    // U rentgenu, tunelu a nakládky rozhoduje jen buňka, kde se pracuje.
    if (station && !c.slow[i]) continue
    cells++
    if (c.item[i] < 0) continue
    if (c.prog[i] >= ticks[c.slow[i]]) standing++
    else moving++
  }
  return [moving / cells, standing / cells]
}
