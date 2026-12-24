import type { GameObject, World } from '../state.ts'
import { step } from './geometry.ts'

/** O kolik polí se vyplatí obejít cizí frontu nebo místo obsluhy. */
const AVOID = 40
/** Kolik různých míst ve frontě slouží jako vstup. */
export const ENTRIES = 3

/** Od kolikátého místa se smí do fronty vstoupit: hned u čela, od půlky, až na konci. */
export function entryPos(o: GameObject, entry: number): number {
  const last = Math.max(0, o.chain.length - 1)
  // Mezi pásky se jinudy než koncem nevejde.
  if (o.lane.length > 0) return last
  return entry === 0 ? 0 : entry === 1 ? Math.ceil(last / 2) : last
}

/** Vzdálenost každého pole od fronty stanice, -1 = nedostupné. Počítá se až při prvním použití po změně mapy. */
export function fieldOf(w: World, o: GameObject, entry = 0): Int32Array {
  const known = o.fields[entry]
  if (known && o.fieldVersions[entry] === w.version) return known
  const from = o.chain.length > 0 ? o.chain.slice(entryPos(o, entry)) : o.spots
  const field = flood(w, from, w.walkable, known ?? null, (t) => w.chainOwner[t] !== 0 || w.reserved[t] !== 0)
  o.fields[entry] = field
  o.fieldVersions[entry] = w.version
  return field
}

/** Kde nosič u objektu zastaví: nejlíp mimo místa cestujících, třeba z druhé strany. */
function staffStops(w: World, o: GameObject): number[] {
  const free: number[] = []
  const own = new Set(o.tiles)
  for (const t of o.tiles) for (let d = 0; d < 4; d++) {
    const n = step(w, t, d)
    if (n >= 0 && !own.has(n) && w.walkable[n] && !w.chainOwner[n] && (!w.reserved[n] || o.kind === 'returns')) free.push(n)
  }
  return free.length > 0 ? free : o.spots
}

export function staffFieldOf(w: World, o: GameObject): Int32Array {
  if (o.staffField && o.staffFieldVersion === w.version) return o.staffField
  o.staffField = flood(w, staffStops(w, o), w.staffWalkable, o.staffField, () => false)
  o.staffFieldVersion = w.version
  return o.staffField
}

/**
 * Cesta zaměstnance k objektu, od konce. Obchází jen místa, kde opravdu někdo stojí.
 * Prázdnou frontou projde rovně.
 */
export function staffPath(w: World, o: GameObject, from: number, taken: (tile: number) => boolean): number[] {
  const field = flood(w, staffStops(w, o), w.staffWalkable, null, taken)
  const path: number[] = []
  for (let t = from; field[t] > 0;) {
    t = nextTile(w, field, t)
    if (t < 0 || path.length > field.length) return []
    path.push(t)
  }
  return path.reverse()
}

let near = new Int32Array(0)
let far = new Int32Array(0)

/**
 * Nejkratší cesty z polí `from`. Vstup na pole, které `toll` označí, stojí navíc,
 * takže se jím chodí, jen když jiná cesta není. Dvě fronty nahradí haldu, protože ceny jsou jen dvě.
 */
function flood(w: World, from: number[], open: Uint8Array, reuse: Int32Array | null, toll: (tile: number) => boolean): Int32Array {
  const n = open.length
  const width = w.width
  const field = reuse ?? new Int32Array(n)
  field.fill(-1)
  if (near.length < n * 4) { near = new Int32Array(n * 4); far = new Int32Array(n * 8) }
  let nh = 0
  let nt = 0
  let fh = 0
  let ft = 0
  for (const t of from) { field[t] = 0; near[nt++] = t }
  // Ve frontě `far` je k poli i vzdálenost, protože ho mezitím mohla předběhnout kratší cesta.
  const spread = (t: number, d: number) => {
    if (!open[t] || field[t] >= 0) return
    if (toll(t)) { if (ft < far.length - 1) { far[ft++] = t; far[ft++] = d + AVOID } }
    else { field[t] = d; near[nt++] = t }
  }
  for (;;) {
    let t: number
    if (nh < nt && (fh >= ft || field[near[nh]] <= far[fh + 1])) t = near[nh++]
    else if (fh < ft) {
      t = far[fh]
      const d = far[fh + 1]
      fh += 2
      if (field[t] >= 0) continue
      field[t] = d
    } else break
    const d = field[t] + 1
    const x = t % width
    if (x > 0) spread(t - 1, d)
    if (x < width - 1) spread(t + 1, d)
    if (t >= width) spread(t - width, d)
    if (t + width < n) spread(t + width, d)
  }
  return field
}

/** Další pole na cestě k cíli, nebo -1. Úhlopříčně jen mezi volnými poli. */
export function nextTile(w: World, field: Int32Array, tile: number): number {
  const width = w.width
  const n = field.length
  const d = field[tile]
  if (d <= 0) return -1
  const x = tile % width
  const right = x < width - 1 ? field[tile + 1] : -1
  const left = x > 0 ? field[tile - 1] : -1
  const down = tile + width < n ? field[tile + width] : -1
  const up = tile >= width ? field[tile - width] : -1
  const want = d - 2
  if (want >= 0) {
    if (right >= 0 && down >= 0 && field[tile + width + 1] === want) return tile + width + 1
    if (right >= 0 && up >= 0 && field[tile - width + 1] === want) return tile - width + 1
    if (left >= 0 && down >= 0 && field[tile + width - 1] === want) return tile + width - 1
    if (left >= 0 && up >= 0 && field[tile - width - 1] === want) return tile - width - 1
  }
  // Ze zpoplatněného pole klesne vzdálenost o víc než jedna.
  let best = -1
  let bestD = d
  if (right >= 0 && right < bestD) { best = tile + 1; bestD = right }
  if (down >= 0 && down < bestD) { best = tile + width; bestD = down }
  if (left >= 0 && left < bestD) { best = tile - 1; bestD = left }
  if (up >= 0 && up < bestD) { best = tile - width; bestD = up }
  return best
}
