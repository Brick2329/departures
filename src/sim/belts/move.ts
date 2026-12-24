import { upgradeOf } from '../world/level.ts'
import { Alert, Item, itemBit, Loc, record, toTicks, type World } from '../state.ts'
import { direction } from '../world/geometry.ts'
import { bitOf, branchMask, LOCAL, ungroup } from './cells.ts'

/** Základní doba průjezdu jedním polem pásu. */
export function beltTicks(w: World): number {
  return toTicks(1 / w.data.beltSpeed)
}

/** Jak dlouho se v buňce zdrží věc, která v ní zrovna je. */
export function holdTicks(w: World, cell: number, item: number): number {
  const c = w.cells
  const alert = w.boxes.f.alert[item]
  // Dodatečná kontrola pustí nepodezřelé věci bez zastavení.
  if (c.slow[cell] === 4 && alert !== Alert.WAITS) return beltTicks(w)
  if (c.slow[cell] === 1 && alert === Alert.OPENED) return c.dur[cell] + toTicks(w.data.handSeconds)
  return c.dur[cell]
}

/**
 * Rentgen vyhodnotí snímek. Podezřelý box pošle na dodatečnou kontrolu, když k ní vede pás.
 * Jinak ho musí otevřít obsluha na místě a rentgen zatím stojí.
 */
function judge(w: World, cell: number, item: number): void {
  const b = w.boxes.f
  b.screened[item] = 1
  const o = w.objects.get(w.cells.obj[cell])!
  const share = (w.flights.get(b.flight[item])?.alarm ?? 0) * (upgradeOf(w, o)?.alarm ?? 1)
  if (share <= 0 || w.rng.int(1, 1000) > share * 10) return
  const next = w.cells.next[cell]
  if (next >= 0 && w.cells.reach[next] & itemBit(Item.ALERT, b.airline[item])) {
    b.alert[item] = Alert.WAITS
    ungroup(w, b.owner[item])
  } else b.alert[item] = Alert.OPENED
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
  const step = beltTicks(w)
  const n = w.cellCount

  for (let i = 0; i < n; i++) {
    const item = c.item[i]
    if (item < 0) continue
    if (c.slow[i] === 1 && c.prog[i] === c.dur[i] - 1 && !b.screened[item]) judge(w, i, item)
    const dur = holdTicks(w, i, item)
    if (c.prog[i] < dur) c.prog[i]++
    if (c.slow[i] === 1 && b.alert[item] === Alert.OPENED && c.prog[i] > c.dur[i] && c.prog[i] < dur) w.objects.get(c.obj[i])!.held++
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
      item = ready(w, src, i)
    } else {
      if (c.lockOwner[i] >= 0) {
        src = c.lockSrc[i]
        item = ready(w, src, i)
        if (item < 0) continue
        if (b.owner[item] !== c.lockOwner[i]) { c.lockOwner[i] = -1; c.lockSrc[i] = -1; item = -1 }
      }
      for (let k = 0; k < count && item < 0; k++) {
        const slot = (c.rr[i] + k) % count
        src = slot === 0 ? c.in0[i] : slot === 1 ? c.in1[i] : c.in2[i]
        item = ready(w, src, i)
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
      if (o.kind === 'counter') start = Math.floor(step / 2)
    } else {
      c.item[src] = -1
      if (c.slow[src]) {
        // Rentgen i tunel předávají věci už zkontrolované.
        b.screened[item] = 1
        if (c.slow[src] === 4 || b.alert[item] === Alert.OPENED) b.alert[item] = Alert.NONE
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
function ready(w: World, src: number, dst: number): number {
  const c = w.cells
  if (src === LOCAL) {
    const pending = w.objects.get(c.obj[dst])!.pending
    return pending.length > 0 && (c.takes[dst] & bitOf(w, pending[0])) ? pending[0] : -1
  }
  const item = c.item[src]
  if (item < 0 || c.prog[src] < holdTicks(w, src, item)) return -1
  if (c.split[src] && c.out[src] !== dst) return -1
  // Z dodatečné kontroly odjíždí už prověřený.
  const bit = c.slow[src] === 4 ? itemBit(Item.TRAY, w.boxes.f.airline[item]) : bitOf(w, item)
  if (!(c.takes[dst] & bit)) return -1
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
