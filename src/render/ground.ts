import { Container, Graphics } from 'pixi.js'
import type { GameData } from '../data/game.ts'
import type { MapObject } from '../worker/protocol.ts'
import { HALF_H, HALF_W, project } from './iso/iso.ts'
import { JETWAY } from './iso/objects.ts'
import { COLORS } from './theme.ts'

/** Obdélník v polích mapy. */
export interface Area { x: number; y: number; w: number; h: number }

/** Obdélník polí na obrazovce, volitelně o kousek menší. */
export function tileShape(g: Graphics, a: Area, inset = 0): Graphics {
  const [x0, y0, x1, y1] = [a.x + inset, a.y + inset, a.x + a.w - inset, a.y + a.h - inset]
  return g.poly([...project(x0, y0), ...project(x1, y0), ...project(x1, y1), ...project(x0, y1)])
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

/** Podlaha s mřížkou a místy, kde se stojí. Překreslí se jen po změně mapy. */
export class Ground {
  readonly layer = new Container({ isRenderGroup: true })
  private readonly floor = new Graphics()
  private readonly spots = new Graphics()

  constructor() {
    this.layer.addChild(this.floor, this.spots)
  }

  draw(data: GameData, objects: MapObject[]): void {
    const { width, height } = data.map
    const g = this.floor.clear()
    tileShape(g, { x: 0, y: 0, w: width, h: height }).fill(COLORS.floor)
    for (let x = 0; x <= width; x++) g.moveTo(...project(x, 0)).lineTo(...project(x, height))
    for (let y = 0; y <= height; y++) g.moveTo(...project(0, y)).lineTo(...project(width, y))
    g.stroke({ color: COLORS.grid, width: 1 })

    const s = this.spots.clear()
    const dot = (tile: number, r: number) => {
      const [x, y] = project((tile % width) + 0.5, Math.floor(tile / width) + 0.5)
      return s.ellipse(x, y, r, r * (HALF_H / HALF_W))
    }
    // Odbavovací plocha za gaty, po které vedou tubusy.
    tileShape(g, { x: width, y: 0, w: JETWAY + 1, h: height }).fill(COLORS.apron)
    for (const o of objects) {
      if (o.kind === 'gate') continue
      for (const t of o.chain) dot(t, 3.4).fill(COLORS.spot)
      for (const t of o.spots) dot(t, 9).stroke({ color: COLORS.spot, width: 1.5 })
    }
  }
}
