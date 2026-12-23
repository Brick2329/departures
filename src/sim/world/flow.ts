import type { GameObject, World } from '../state.ts'

let queue = new Int32Array(0)

/** Vzdálenost každého pole od stanice, -1 = nedostupné. Počítá se až při prvním použití po změně mapy. */
export function fieldOf(w: World, o: GameObject): Int32Array {
  if (o.field && o.fieldVersion === w.version) return o.field
  o.field = flood(w, o, w.walkable, o.field)
  o.fieldVersion = w.version
  return o.field
}

export function staffFieldOf(w: World, o: GameObject): Int32Array {
  if (o.staffField && o.staffFieldVersion === w.version) return o.staffField
  o.staffField = flood(w, o, w.staffWalkable, o.staffField)
  o.staffFieldVersion = w.version
  return o.staffField
}

function flood(w: World, o: GameObject, open: Uint8Array, reuse: Int32Array | null): Int32Array {
  const n = open.length
  const width = w.width
  const field = reuse ?? new Int32Array(n)
  field.fill(-1)
  if (queue.length < n) queue = new Int32Array(n)
  let head = 0
  let tail = 0
  for (const t of o.spots) {
    field[t] = 0
    queue[tail++] = t
  }
  while (head < tail) {
    const t = queue[head++]
    const d = field[t] + 1
    const x = t % width
    if (x > 0 && open[t - 1] && field[t - 1] < 0) { field[t - 1] = d; queue[tail++] = t - 1 }
    if (x < width - 1 && open[t + 1] && field[t + 1] < 0) { field[t + 1] = d; queue[tail++] = t + 1 }
    if (t >= width && open[t - width] && field[t - width] < 0) { field[t - width] = d; queue[tail++] = t - width }
    if (t + width < n && open[t + width] && field[t + width] < 0) { field[t + width] = d; queue[tail++] = t + width }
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
  if (right === d - 1) return tile + 1
  if (down === d - 1) return tile + width
  if (left === d - 1) return tile - 1
  if (up === d - 1) return tile - width
  return -1
}
