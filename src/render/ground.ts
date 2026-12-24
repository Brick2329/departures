import type { GameData } from '../data/game.ts'
import { project } from './iso/iso.ts'
import { JETWAY } from './iso/objects.ts'
import { ROAD, ROAD_BEYOND } from './iso/road.ts'
import { Shapes } from './shapes.ts'
import { COLORS } from './theme.ts'

/** Obdélník v polích mapy. */
export interface Area { x: number; y: number; w: number; h: number }

/** Rohy obdélníku polí na obrazovce, volitelně o kousek menšího. */
export function corners(a: Area, inset = 0): [number, number][] {
  const [x0, y0, x1, y1] = [a.x + inset, a.y + inset, a.x + a.w - inset, a.y + a.h - inset]
  return [project(x0, y0), project(x1, y0), project(x1, y1), project(x0, y1)]
}

/** Plocha, kterou objekt zabírá. */
export function areaOf(tiles: number[], width: number): Area {
  let [x0, y0, x1, y1] = [Infinity, Infinity, 0, 0]
  for (const t of tiles) {
    const x = t % width
    const y = Math.floor(t / width)
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y)
  }
  return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 }
}

/** Plocha, kterou by přidala parcela na dané straně. */
export function landArea(data: GameData, dir: number): Area {
  const { width, height } = data.map
  const { rows, cols } = data.land
  if (dir === 0) return { x: width, y: 0, w: cols, h: height }
  if (dir === 1) return { x: 0, y: height, w: width, h: rows }
  return dir === 2 ? { x: -cols, y: 0, w: cols, h: height } : { x: 0, y: -rows, w: width, h: rows }
}

/** Podlaha s mřížkou a okolí letiště. Překreslí se jen po změně mapy. */
export class Ground extends Shapes {
  /** `doors` jsou řádky, na kterých stojí vchody. */
  build(data: GameData, doors: number[]): void {
    const { width, height } = data.map
    this.clear()
    const plate = (a: Area, color: number) => { this.fill(corners(a), color).line(corners(a), color, 1, true) }
    // Odbavovací plocha za gaty, po které vedou tubusy.
    plate({ x: width, y: 0, w: JETWAY + 1, h: height }, COLORS.apron)
    this.road(height, doors)
    plate({ x: 0, y: 0, w: width, h: height }, COLORS.floor)
    for (let x = 0; x <= width; x++) this.line([project(x, 0), project(x, height)], COLORS.grid, 1)
    for (let y = 0; y <= height; y++) this.line([project(0, y), project(width, y)], COLORS.grid, 1)
  }

  /** Příjezdová cesta před vchody: chodník, pruh pro taxi a autobus, dva jízdní pruhy a přechody. */
  private road(height: number, doors: number[]): void {
    const [from, long] = [-ROAD_BEYOND, height + 2 * ROAD_BEYOND]
    const strip = (near: number, far: number, color: number) => this.fill(corners({ x: -far, y: from, w: far - near, h: long }), color)
    const along = (x: number, y0: number, y1: number, color: number, width: number) => this.line([project(-x, y0), project(-x, y1)], color, width)
    strip(0, ROAD.walk, COLORS.pavement)
    strip(ROAD.walk, ROAD.far, COLORS.road)
    strip(ROAD.far, ROAD.end, COLORS.pavement)
    for (const x of [ROAD.walk, ROAD.far]) along(x, from, from + long, COLORS.kerb, 3)
    along(ROAD.end, from, from + long, COLORS.grid, 1)
    const crossed = (y: number) => doors.some((d) => y > d - 1.2 && y < d + 1.6)
    for (let y = from; y < from + long; y++) {
      if (!crossed(y)) along(ROAD.middle, y, y + 0.55, COLORS.marking, 2)
      if (!crossed(y)) along(ROAD.bay, y, y + 0.28, COLORS.marking, 1.5)
      if (!crossed(y)) along(ROAD.bay, y + 0.5, y + 0.78, COLORS.marking, 1.5)
    }
    // Přechody vedou přímo ke dveřím.
    for (const d of doors) for (let x = ROAD.walk + 0.14; x < ROAD.far - 0.2; x += 0.46) {
      this.fill(corners({ x: -x - 0.26, y: d - 0.25, w: 0.26, h: 1.5 }), COLORS.marking)
    }
  }
}
