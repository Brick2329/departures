import { makeFields } from '../pool.ts'
import { CELL_KEYS, Loc, type GameObject, type World } from '../state.ts'
import { distance, step } from '../world/geometry.ts'

/** Místo vstupní buňky: boxy vyložené přímo v odkládací zóně. */
export const LOCAL = -2

function cellsOf(o: GameObject): number {
  switch (o.kind) {
    case 'belt': case 'merger': case 'splitter': return 1
    case 'crossing': return 2 // vodorovný a svislý pruh
    case 'xray': case 'deposit': case 'reclaim': return o.tiles.length
    default: return 0
  }
}

/**
 * Postaví síť buněk ze všech pásových objektů a propojí ji.
 * Boxy na nedotčených objektech zůstanou na svých místech.
 */
export function rebuildCells(w: World): void {
  const old = w.cells
  const oldCount = w.cellCount
  const remap = new Int32Array(oldCount).fill(-1)

  let count = 0
  for (const o of w.objects.values()) count += cellsOf(o)
  const c = makeFields(CELL_KEYS, count)
  for (const k of ['item', 'next', 'in0', 'in1', 'in2', 'out0', 'out1', 'out2', 'out', 'group', 'lockOwner', 'lockSrc'] as const) {
    c[k].fill(-1)
  }

  let base = 0
  for (const o of w.objects.values()) {
    const n = cellsOf(o)
    if (n === 0) continue
    for (let k = 0; k < n; k++) {
      const i = base + k
      c.obj[i] = o.id
      c.tile[i] = o.kind === 'crossing' ? o.tiles[0] : o.tiles[k]
      c.dir[i] = o.kind === 'crossing' ? -1 : o.rot
      c.slow[i] = o.kind === 'xray' && k === 1 ? 1 : 0
      c.split[i] = o.kind === 'splitter' ? 1 : 0
      if (o.cell < 0) continue
      const j = o.cell + k
      remap[j] = i
      for (const key of ['item', 'prog', 'from', 'out', 'group', 'lockOwner', 'lockSrc', 'rr'] as const) c[key][i] = old[key][j]
      if (o.kind === 'crossing' && old.item[j] >= 0) c.dir[i] = old.dir[j]
      if (c.item[i] >= 0) w.boxes.f.ref[c.item[i]] = i
    }
    o.cell = base
    base += n
  }
  w.cells = c
  w.cellCount = count

  link(w)

  // Zámky a zvolené větve platí, jen když spojení po přestavbě stále existuje.
  for (let i = 0; i < count; i++) {
    if (c.lockSrc[i] >= 0) c.lockSrc[i] = remap[c.lockSrc[i]]
    const src = c.lockSrc[i]
    if (src === -1 || (src !== c.in0[i] && src !== c.in1[i] && src !== c.in2[i])) {
      c.lockSrc[i] = -1
      c.lockOwner[i] = -1
    }
    if (c.out[i] >= 0) c.out[i] = remap[c.out[i]]
    const out = c.out[i]
    if (out === -1 || (out !== c.out0[i] && out !== c.out1[i] && out !== c.out2[i])) {
      c.out[i] = -1
      c.group[i] = -1
    }
  }
  order(w)
}

function addInput(w: World, cell: number, src: number): void {
  const c = w.cells
  if (c.in0[cell] === -1) c.in0[cell] = src
  else if (c.in1[cell] === -1) c.in1[cell] = src
  else c.in2[cell] = src
}

function link(w: World): void {
  const c = w.cells
  const connect = (src: number, dst: number, slot: number) => {
    if (c.split[src]) (slot === 0 ? c.out0 : slot === 1 ? c.out1 : c.out2)[src] = dst
    else c.next[src] = dst
    addInput(w, dst, src)
  }

  // Zájemci o vstup do obyčejného pásu. Přijme jen jednoho, přednost má rovný směr.
  const wanting = new Map<number, { src: number; dir: number; slot: number }[]>()

  const propose = (src: number, dir: number, slot: number): void => {
    const tile = step(w, c.tile[src], dir)
    if (tile < 0) return
    const o = w.objects.get(w.objectAt[tile])
    if (!o || o.cell < 0) return
    const against = dir === (o.rot + 2) % 4
    if (o.kind === 'belt') {
      if (against) return
      const list = wanting.get(o.cell) ?? []
      list.push({ src, dir, slot })
      wanting.set(o.cell, list)
    } else if (o.kind === 'merger') {
      if (!against) connect(src, o.cell, slot)
    } else if (o.kind === 'crossing') {
      const lane = o.cell + (dir % 2)
      if (c.in0[lane] !== -1) return
      const fresh = c.dir[lane] === -1
      if (!fresh && c.dir[lane] !== dir) return
      c.dir[lane] = dir
      connect(src, lane, slot)
      if (fresh) propose(lane, dir, 0)
    } else if (dir === o.rot && tile === o.tiles[0]) {
      connect(src, o.cell, slot)
    }
  }

  for (const o of w.objects.values()) {
    if (o.cell < 0) continue
    if (o.kind === 'crossing') {
      // Pruh s boxem drží svůj směr, i když se jeho přívod zboural.
      for (let k = 0; k < 2; k++) if (c.item[o.cell + k] >= 0) propose(o.cell + k, c.dir[o.cell + k], 0)
      continue
    }
    const last = o.cell + cellsOf(o) - 1
    for (let i = o.cell; i < last; i++) connect(i, i + 1, 0)
    if (o.kind === 'deposit') addInput(w, last, LOCAL)
    if (o.kind === 'reclaim') continue
    propose(last, o.rot, 0)
    if (o.kind === 'splitter') {
      propose(last, (o.rot + 1) % 4, 1)
      propose(last, (o.rot + 3) % 4, 2)
    }
  }
  for (const [cell, list] of wanting) {
    const best = list.find((p) => p.dir === c.dir[cell]) ?? list[0]
    connect(best.src, cell, best.slot)
  }
}

/** Označí buňky, ze kterých vede cesta k vyzvednutí, a seřadí buňky od konce k začátku. */
function order(w: World): void {
  const c = w.cells
  const seen = new Uint8Array(w.cellCount)
  const out: number[] = []
  const spread = (from: number) => {
    for (let h = from; h < out.length; h++) {
      for (const src of [c.in0[out[h]], c.in1[out[h]], c.in2[out[h]]]) {
        if (src >= 0 && !seen[src]) { seen[src] = 1; out.push(src) }
      }
    }
  }
  const push = (i: number) => { if (!seen[i]) { seen[i] = 1; out.push(i) } }

  for (const o of w.ofKind('reclaim')) if (o.usable) push(o.cell + cellsOf(o) - 1)
  spread(0)
  for (const i of out) c.reach[i] = 1
  // Zbytek: slepé konce, pak případné kruhy.
  let mark = out.length
  for (let i = 0; i < w.cellCount; i++) {
    if (c.next[i] < 0 && c.out0[i] < 0 && c.out1[i] < 0 && c.out2[i] < 0) push(i)
  }
  spread(mark)
  for (let i = 0; i < w.cellCount; i++) {
    mark = out.length
    push(i)
    spread(mark)
  }
  w.cellOrder = out

  for (const o of w.ofKind('deposit')) {
    if (o.usable && !c.reach[o.cell + cellsOf(o) - 1]) { o.usable = false; o.issue = 'belt' }
  }
}

/** Box ztratí místo na mapě a počká, až ho `rehomeStrays` vrátí do nejbližší zóny. */
function makeStray(w: World, box: number, tile: number): void {
  const b = w.boxes.f
  b.loc[box] = Loc.STRAY
  b.ref[box] = tile
  w.strays++
  // Skupina se roztrhla. Každý kus teď jede sám, aby na zbytek nikdo nečekal.
  const owner = b.owner[box]
  for (let i = 0; i < w.boxes.hi; i++) if (b.alive[i] && b.owner[i] === owner) b.last[i] = 1
  const c = w.cells
  for (let i = 0; i < w.cellCount; i++) {
    if (c.lockOwner[i] === owner) { c.lockOwner[i] = -1; c.lockSrc[i] = -1 }
    if (c.group[i] === owner) { c.group[i] = -1; c.out[i] = -1 }
  }
}

function inZone(w: World, box: number, o: GameObject): boolean {
  const b = w.boxes.f
  return b.alive[box] === 1 && b.loc[box] === Loc.ZONE && b.ref[box] === o.id
}

/** Sebere všechny boxy z objektu před jeho zbouráním nebo přesunem. */
export function extractBoxes(w: World, o: GameObject): void {
  const c = w.cells
  if (o.cell >= 0) {
    for (let i = o.cell; i < o.cell + cellsOf(o); i++) {
      if (c.item[i] < 0) continue
      const box = c.item[i]
      c.item[i] = -1
      makeStray(w, box, c.tile[i])
    }
  }
  for (const box of o.pending) makeStray(w, box, o.tiles[0])
  o.pending = []
  if (o.kind === 'reclaim') {
    for (let i = 0; i < w.boxes.hi; i++) if (inZone(w, i, o)) makeStray(w, i, o.tiles[0])
  }
}

/** Vrátí boxy po bourání do nejbližší odkládací, po kontrole do vyzvedávací zóny. */
export function rehomeStrays(w: World): void {
  for (const o of w.ofKind('deposit')) {
    if (o.usable || o.pending.length === 0) continue
    for (const box of o.pending) makeStray(w, box, o.tiles[0])
    o.pending = []
  }
  for (const o of w.ofKind('reclaim')) {
    if (o.usable) continue
    for (let i = 0; i < w.boxes.hi; i++) if (inZone(w, i, o)) makeStray(w, i, o.tiles[0])
  }
  if (w.strays === 0) return
  const b = w.boxes.f
  for (let i = 0; i < w.boxes.hi; i++) {
    if (!b.alive[i] || b.loc[i] !== Loc.STRAY) continue
    let best: GameObject | null = null
    let bestDist = Infinity
    for (const o of w.ofKind(b.screened[i] ? 'reclaim' : 'deposit')) {
      if (!o.usable) continue
      const d = distance(w, b.ref[i], o.tiles[0])
      if (d < bestDist) { best = o; bestDist = d }
    }
    if (!best) continue
    b.ref[i] = best.id
    if (b.screened[i]) b.loc[i] = Loc.ZONE
    else { b.loc[i] = Loc.PENDING; best.pending.push(i) }
    w.strays--
  }
}

/** Boxy, které uvázly na pásech bez cesty k vyzvednutí. */
export function strandedBoxes(w: World): number {
  let n = w.strays
  for (let i = 0; i < w.cellCount; i++) if (w.cells.item[i] >= 0 && !w.cells.reach[i]) n++
  return n
}
