import type { Kind, ObjectDef } from '../../data/objects.ts'
import type { World } from '../state.ts'

export const DX = [1, 0, -1, 0]
export const DY = [0, 1, 0, -1]

export interface Footprint {
  w: number
  h: number
  /** Pole objektu. U objektů šířky 1 jdou po směru pásu. */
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

export function distance(w: World, a: number, b: number): number {
  return Math.abs((a % w.width) - (b % w.width)) +
    Math.abs(Math.floor(a / w.width) - Math.floor(b / w.width))
}

/** Pole objektu, nebo null, když přesahuje mapu. */
export function footprint(w: World, def: ObjectDef, x: number, y: number, rot: number): Footprint | null {
  const across = rot % 2 === 1
  const fw = across ? def.width : def.length
  const fh = across ? def.length : def.width
  if (!inMap(w, x, y) || !inMap(w, x + fw - 1, y + fh - 1)) return null
  const tiles: number[] = []
  for (let j = 0; j < fh; j++) for (let i = 0; i < fw; i++) tiles.push((y + j) * w.width + x + i)
  if (rot >= 2) tiles.reverse()
  return { w: fw, h: fh, tiles }
}

/** Strana, ze které přistupují lidé: vpravo od směru, zrcadleně vlevo. */
export function accessDir(rot: number, flip: boolean): number {
  return (rot + (flip ? 3 : 1)) % 4
}

/** Pole podél přístupové strany. Rám má jediné pole před sebou. */
export function accessTiles(w: World, kind: Kind, tiles: number[], rot: number, flip: boolean): number[] {
  const dir = kind === 'frame' ? (rot + 2) % 4 : accessDir(rot, flip)
  const own = new Set(tiles)
  const out: number[] = []
  for (const t of tiles) {
    const n = step(w, t, dir)
    if (n >= 0 && !own.has(n)) out.push(n)
  }
  return out
}
