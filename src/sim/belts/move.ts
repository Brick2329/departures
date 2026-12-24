import { Loc, record, toTicks, type World } from '../state.ts'
import { DX, DY } from '../world/geometry.ts'
import { bitOf, branchMask, LOCAL } from './cells.ts'

/** Doba průjezdu buňkou podle hodnoty `slow`: pás, rentgen, tunel, nakládka. */
export function cellTicks(w: World): number[] {
  const d = w.data.objects
  return [toTicks(1 / w.data.beltSpeed), toTicks(d.xray.seconds), toTicks(d.tunnel.seconds), toTicks(d.loader.seconds)]
}

/**
 * Jeden tik pásů. Každá buňka pojme jeden box.
 *
 * Boxy jednoho cestujícího drží pohromadě: slučovací buňka odebírá z jednoho vstupu,
 * dokud neprojde celá skupina, a rozdělovač ji pošle do jediné větve.
 */
export function moveBelts(w: World): void {
  const c = w.cells
  const b = w.boxes.f
  const ticks = cellTicks(w)
  const n = w.cellCount

  for (let i = 0; i < n; i++) {
    const item = c.item[i]
    if (item < 0) continue
    const dur = ticks[c.slow[i]]
    if (c.prog[i] < dur) c.prog[i]++
    if (c.split[i] && c.prog[i] >= dur && (c.group[i] !== b.owner[item] || c.out[i] < 0)) {
      chooseBranch(w, i, item)
    }
  }

  for (const i of w.cellOrder) {
    if (c.item[i] >= 0) continue
    const count = c.in0[i] === -1 ? 0 : c.in1[i] === -1 ? 1 : c.in2[i] === -1 ? 2 : 3
    if (count === 0) continue

    let src = -1
    let item = -1
    if (count === 1) {
      src = c.in0[i]
      item = ready(w, src, i, ticks)
    } else {
      if (c.lockOwner[i] >= 0) {
        src = c.lockSrc[i]
        item = ready(w, src, i, ticks)
        if (item < 0) continue
        if (b.owner[item] !== c.lockOwner[i]) { c.lockOwner[i] = -1; c.lockSrc[i] = -1; item = -1 }
      }
      for (let k = 0; k < count && item < 0; k++) {
        const slot = (c.rr[i] + k) % count
        src = slot === 0 ? c.in0[i] : slot === 1 ? c.in1[i] : c.in2[i]
        item = ready(w, src, i, ticks)
        if (item >= 0) c.rr[i] = (slot + 1) % count
      }
      if (item >= 0) {
        const more = !b.last[item]
        c.lockOwner[i] = more ? b.owner[item] : -1
        c.lockSrc[i] = more ? src : -1
      }
    }
    if (item < 0) continue

    let start = 0
    if (src === LOCAL) {
      const o = w.objects.get(c.obj[i])!
      o.pending.shift()
      c.from[i] = c.dir[i]
      // Kufr už leží uprostřed váhy.
      if (o.kind === 'counter') start = Math.floor(ticks[0] / 2)
    } else {
      c.item[src] = -1
      if (c.slow[src]) {
        // Rentgen i tunel předávají věci už zkontrolované.
        b.screened[item] = 1
        record(w.objects.get(c.obj[src])!.log, w.tick)
      }
      if (c.split[src] && b.last[item]) { c.group[src] = -1; c.out[src] = -1 }
      c.from[i] = direction(w, c.tile[src], c.tile[i])
    }
    c.item[i] = item
    c.prog[i] = start
    b.loc[item] = Loc.BELT
    b.ref[item] = i
  }
}

/** Box připravený přejít z `src` do `dst`, jinak -1. */
function ready(w: World, src: number, dst: number, ticks: number[]): number {
  const c = w.cells
  if (src === LOCAL) {
    const pending = w.objects.get(c.obj[dst])!.pending
    return pending.length > 0 && (c.takes[dst] & bitOf(w, pending[0])) ? pending[0] : -1
  }
  const item = c.item[src]
  if (item < 0 || c.prog[src] < ticks[c.slow[src]]) return -1
  if (c.split[src] && c.out[src] !== dst) return -1
  if (!(c.takes[dst] & bitOf(w, item))) return -1
  return item
}

/** Pošle skupinu do volné větve, kterou dojede k cíli a kterou povolí filtr. Když není volná žádná, počká. */
function chooseBranch(w: World, cell: number, item: number): void {
  const c = w.cells
  const bit = bitOf(w, item)
  for (let k = 0; k < 3; k++) {
    const slot = (c.rr[cell] + k) % 3
    const out = slot === 0 ? c.out0[cell] : slot === 1 ? c.out1[cell] : c.out2[cell]
    if (out < 0 || c.item[out] >= 0 || !(c.reach[out] & branchMask(w, cell, out) & bit)) continue
    c.out[cell] = out
    c.group[cell] = w.boxes.f.owner[item]
    c.rr[cell] = (slot + 1) % 3
    return
  }
}

function direction(w: World, a: number, b: number): number {
  const dx = (b % w.width) - (a % w.width)
  const dy = Math.floor(b / w.width) - Math.floor(a / w.width)
  for (let d = 0; d < 4; d++) if (DX[d] === dx && DY[d] === dy) return d
  return 0
}
