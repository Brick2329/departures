import { HALF_W, paint, type G, type Prim } from './iso.ts'

/** Šířka jednoho proužku na obrazovce (px při základním přiblížení). */
export const STRIP = 16
/** O kolik se proužky překrývají, aby mezi nimi neprosvítala podlaha. */
const OVERLAP = 2
/** Nižší kusy jsou v podstatě podlaha, lidé i věci jsou vždy nad nimi. */
const LOW = 0.265

/** Kus objektu s jediným místem v pořadí kreslení. */
export interface Piece {
  /** Hloubka: součet x + y. Vyšší je blíž k divákovi. */
  key: number
  /** Vodorovný výřez kresby, bez něj se kreslí celá. */
  clip?: [number, number]
  draw: (g: G) => void
}

export interface Sliced {
  /** Spodek objektu, kreslí se před vším ostatním. */
  low: ((g: G) => void) | null
  pieces: Piece[]
}

/**
 * Rozřeže objekt tak, aby šel kreslit prostým řazením podle hloubky a přitom správně zakrýval lidi
 * před sebou, za sebou i uvnitř. V úzkém svislém proužku má každé těleso jen krátký rozsah hloubky;
 * tělesa, jejichž rozsahy se překrývají, zůstanou pohromadě.
 * `over` je výška, od které jsou díly nad hlavou: patří před všechno, co pod nimi projde.
 */
export function slice(prims: Prim[], over: number, flatFloor = LOW): Sliced {
  const low = prims.filter((p) => !p.flat && p.z1 <= flatFloor)
  const pieces: Piece[] = []
  const bodies: Prim[] = []
  for (const p of prims) {
    if (p.shift) { pieces.push({ key: (p.x0 + p.x1 + p.y0 + p.y1) / 2 + p.shift, draw: p.draw }); continue }
    if (!p.flat) { if (p.z1 > flatFloor) bodies.push(p); continue }
    const middle = (p.x0 + p.x1 + p.y0 + p.y1) / 2
    pieces.push({ key: p.z0 >= over ? p.x1 + p.y1 : middle, draw: p.draw })
  }
  const unit = STRIP / HALF_W
  const from = Math.floor(Math.min(...bodies.map((p) => p.x0 - p.y1)) / unit)
  const to = Math.ceil(Math.max(...bodies.map((p) => p.x1 - p.y0)) / unit)
  for (let k = from; k < to; k++) {
    const found: { p: Prim; lo: number; hi: number }[] = []
    for (const p of bodies) {
      const a = Math.max(k * unit, p.x0 - p.y1)
      const b = Math.min((k + 1) * unit, p.x1 - p.y0)
      if (b - a < 0.001) continue
      // Rozsah hloubky uprostřed části, kterou těleso v proužku zabírá.
      const s = (a + b) / 2
      found.push({ p, lo: Math.max(2 * p.x0 - s, 2 * p.y0 + s), hi: Math.min(2 * p.x1 - s, 2 * p.y1 + s) })
    }
    const clip: [number, number] = [k * STRIP - OVERLAP, (k + 1) * STRIP + OVERLAP]
    const above = found.filter((f) => f.p.z0 >= over)
    if (above.length > 0) pieces.push({ key: Math.max(...above.map((f) => f.hi)), clip, draw: (g) => paint(g, above.map((f) => f.p)) })

    const list = found.filter((f) => f.p.z0 < over).sort((a, b) => a.lo - b.lo)
    for (let i = 0; i < list.length;) {
      let hi = list[i].hi
      let n = i + 1
      while (n < list.length && list[n].lo < hi - 0.02) hi = Math.max(hi, list[n++].hi)
      const group = list.slice(i, n)
      pieces.push({ key: (list[i].lo + hi) / 2, clip, draw: (g) => paint(g, group.map((f) => f.p)) })
      i = n
    }
  }
  return { low: low.length > 0 ? (g) => paint(g, low) : null, pieces }
}
