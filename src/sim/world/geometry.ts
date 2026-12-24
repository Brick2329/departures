import type { Kind, ObjectDef } from '../../data/objects.ts'
import type { World } from '../state.ts'

export const DX = [1, 0, -1, 0]
export const DY = [0, 1, 0, -1]

export interface Footprint {
  w: number
  h: number
  /** Pole objektu po řadách ve směru pásu. První řada je nejdál od lidí a vede jí pás. */
  tiles: number[]
}

export function inMap(w: World, x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < w.width && y < w.height
}

/** Sousední pole ve směru, nebo -1 za okrajem. */
export function step(w: World, tile: number, dir: number): number {
  const x = (tile % w.width) + DX[dir]
  const y = Math.floor(tile / w.width) + DY[dir]
  return inMap(w, x, y) ? y * w.width + x : -1
}

/** -1 veřejná část, 0 stěna, 1 bezpečnostní zóna. */
export function side(w: World, tile: number): number {
  return Math.sign((tile % w.width) - w.wallX)
}

/** Směr z pole na sousední pole. */
export function direction(w: World, a: number, b: number): number {
  const dx = (b % w.width) - (a % w.width)
  return dx > 0 ? 0 : dx < 0 ? 2 : b > a ? 1 : 3
}

export function distance(w: World, a: number, b: number): number {
  return Math.abs((a % w.width) - (b % w.width)) +
    Math.abs(Math.floor(a / w.width) - Math.floor(b / w.width))
}

/** Pole objektu, nebo null, když přesahuje mapu. */
export function footprint(w: World, def: ObjectDef, x: number, y: number, rot: number, flip = false): Footprint | null {
  const across = rot % 2 === 1
  const fw = across ? def.width : def.length
  const fh = across ? def.length : def.width
  if (!inMap(w, x, y) || !inMap(w, x + fw - 1, y + fh - 1)) return null
  const tiles: number[] = []
  for (let row = 0; row < def.width; row++) for (let u = 0; u < def.length; u++) {
    const [i, j] = toMap(def.length, def.width, rot, flip, u + 0.5, row + 0.5)
    tiles.push((y + Math.floor(j)) * w.width + x + Math.floor(i))
  }
  return { w: fw, h: fh, tiles }
}

/** Místní bod objektu (`u` po směru, `v` od pásu k lidem) na posun od jeho rohu na mapě. */
export function toMap(length: number, width: number, rot: number, flip: boolean, u: number, v: number): [number, number] {
  if (flip) v = width - v
  return rot === 0 ? [u, v] : rot === 1 ? [width - v, u] : rot === 2 ? [length - u, width - v] : [v, length - u]
}

/** Strana, ze které přistupují lidé: vpravo od směru, zrcadleně vlevo. */
export function accessDir(rot: number, flip: boolean): number {
  return (rot + (flip ? 3 : 1)) % 4
}

/** Pole podél přístupové strany. Rám má jediné pole před sebou, do gatu se chodí zezadu. */
export function accessTiles(w: World, kind: Kind, tiles: number[], rot: number, flip: boolean): number[] {
  const dir = kind === 'frame' || kind === 'gate' ? (rot + 2) % 4 : accessDir(rot, flip)
  const own = new Set(tiles)
  const out: number[] = []
  for (const t of kind === 'frame' ? tiles.slice(0, 1) : tiles) {
    const n = step(w, t, dir)
    if (n >= 0 && !own.has(n)) out.push(n)
  }
  return out
}
