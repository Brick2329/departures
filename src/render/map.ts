import { Container, Graphics, Sprite } from 'pixi.js'
import type { GameData } from '../data/game.ts'
import type { Kind } from '../data/objects.ts'
import { DX, DY } from '../sim/world/geometry.ts'
import { NAMES } from '../ui/names.ts'
import type { MapObject } from '../worker/protocol.ts'
import { labelTexture } from './atlas.ts'
import { COLORS, TILE } from './theme.ts'

const BELT_PARTS: Kind[] = ['belt', 'merger', 'splitter', 'crossing']

/** Podlaha, stěna a objekty. Překreslí se jen po změně mapy. */
export class MapLayer {
  readonly layer = new Container({ isRenderGroup: true })
  private readonly floor = new Graphics()
  private readonly objects = new Graphics()
  private readonly labels = new Container()

  constructor() {
    this.layer.addChild(this.floor, this.objects, this.labels)
    this.layer.eventMode = 'none'
  }

  draw(data: GameData, objects: MapObject[]): void {
    this.drawFloor(data, objects)
    const g = this.objects.clear()
    for (const old of this.labels.removeChildren()) old.destroy()

    for (const o of objects) {
      for (const t of o.chain) {
        const [x, y] = center(t, data.map.width)
        g.circle(x, y, 5).fill(COLORS.spot)
      }
      for (const t of o.spots) {
        const [x, y] = center(t, data.map.width)
        g.circle(x, y, 9).stroke({ color: COLORS.spot, width: 3 })
      }
    }
    let gates = 0
    for (const o of objects) {
      const b = bounds(o, data.map.width)
      drawObject(g, o.kind, o.rot, b)
      if (!o.usable) g.rect(b.x + 3, b.y + 3, b.w - 6, b.h - 6).stroke({ color: COLORS.jam, width: 4 })
      // Pásové díly poznáš podle šipek, popisek by je zakryl.
      if (!BELT_PARTS.includes(o.kind)) this.label(o.kind === 'gate' ? `Gate ${++gates}` : NAMES[o.kind], o.kind, b)
    }
  }

  private drawFloor(data: GameData, objects: MapObject[]): void {
    const { width, height, wallX } = data.map
    const g = this.floor.clear()
    g.rect(0, 0, width * TILE, height * TILE).fill(COLORS.floor)
    for (let x = 0; x <= width; x++) g.moveTo(x * TILE, 0).lineTo(x * TILE, height * TILE)
    for (let y = 0; y <= height; y++) g.moveTo(0, y * TILE).lineTo(width * TILE, y * TILE)
    g.stroke({ color: COLORS.grid, width: 1 })
    const open = new Set(objects.flatMap((o) => o.tiles))
    for (let y = 0; y < height; y++) {
      if (!open.has(y * width + wallX)) g.rect(wallX * TILE, y * TILE, TILE, TILE)
    }
    g.fill(COLORS.wall)
  }

  private label(text: string, kind: Kind, b: Box): void {
    const s = new Sprite(labelTexture(text))
    const upright = b.h > b.w && kind !== 'gate'
    // Popisek leží na okraji objektu, prostředkem jezdí boxy.
    s.anchor.set(0.5)
    const room = (upright ? b.h : b.w) - 8
    s.scale.set(Math.min(kind === 'gate' ? 0.7 : kind === 'counter' ? 0.55 : 0.42, room / s.texture.width))
    if (kind === 'gate' || kind === 'frame' || kind === 'entrance' || kind === 'counter') {
      s.position.set(b.x + b.w / 2, b.y + b.h / 2 - (kind === 'frame' || kind === 'entrance' ? 14 : 0))
    } else if (upright) s.position.set(b.x + 9, b.y + b.h / 2)
    else s.position.set(b.x + b.w / 2, b.y + 9)
    if (upright) s.rotation = -Math.PI / 2
    this.labels.addChild(s)
  }
}

export interface Box { x: number; y: number; w: number; h: number }

function center(tile: number, width: number): [number, number] {
  return [((tile % width) + 0.5) * TILE, (Math.floor(tile / width) + 0.5) * TILE]
}

export function bounds(o: { x: number; y: number; tiles: number[] }, width: number): Box {
  let right = o.x
  let bottom = o.y
  for (const t of o.tiles) {
    right = Math.max(right, t % width)
    bottom = Math.max(bottom, Math.floor(t / width))
  }
  return { x: o.x * TILE, y: o.y * TILE, w: (right - o.x + 1) * TILE, h: (bottom - o.y + 1) * TILE }
}

/** Šipka ve směru `dir` se středem v bodě. */
export function chevron(g: Graphics, x: number, y: number, dir: number, size: number, color: number, alpha = 1): void {
  const dx = DX[dir] * size
  const dy = DY[dir] * size
  g.moveTo(x - dx / 2 - dy, y - dy / 2 + dx)
    .lineTo(x + dx / 2, y + dy / 2)
    .lineTo(x - dx / 2 + dy, y - dy / 2 - dx)
    .stroke({ color, width: 4, alpha })
}

function drawObject(g: Graphics, kind: Kind, rot: number, b: Box): void {
  const cx = b.x + b.w / 2
  const cy = b.y + b.h / 2
  if (BELT_PARTS.includes(kind)) {
    g.rect(b.x + 2, b.y + 2, b.w - 4, b.h - 4).fill(COLORS.belt)
    if (kind === 'crossing') {
      g.rect(b.x + 2, cy - 16, b.w - 4, 2).rect(b.x + 2, cy + 14, b.w - 4, 2).fill(COLORS.arrow)
      g.rect(cx - 16, b.y + 2, 2, 14).rect(cx + 14, b.y + 2, 2, 14).fill(COLORS.arrow)
      g.rect(cx - 16, b.y + b.h - 16, 2, 14).rect(cx + 14, b.y + b.h - 16, 2, 14).fill(COLORS.arrow)
      return
    }
    if (kind === 'merger') for (const d of [1, 3]) chevron(g, cx + DX[(rot + d) % 4] * 20, cy + DY[(rot + d) % 4] * 20, (rot + d + 2) % 4, 7, COLORS.arrow)
    if (kind === 'splitter') for (const d of [1, 3]) chevron(g, cx + DX[(rot + d) % 4] * 20, cy + DY[(rot + d) % 4] * 20, (rot + d) % 4, 7, COLORS.arrow)
    chevron(g, cx + (kind === 'belt' ? 0 : DX[rot] * 20), cy + (kind === 'belt' ? 0 : DY[rot] * 20), rot, kind === 'belt' ? 11 : 7, COLORS.arrow)
    return
  }
  g.roundRect(b.x + 2, b.y + 2, b.w - 4, b.h - 4, 6).fill(COLORS.object).stroke({ color: COLORS.edge, width: 2 })
  if (kind === 'xray' || kind === 'deposit' || kind === 'reclaim') {
    if (rot % 2 === 0) g.rect(b.x + 2, cy - 14, b.w - 4, 32)
    else g.rect(cx - 14, b.y + 2, 32, b.h - 4)
    g.fill(COLORS.belt)
    const at = kind === 'reclaim' ? -1 : 1
    chevron(g, cx + DX[rot] * at * (b.w / 2 - 16), cy + DY[rot] * at * (b.h / 2 - 16), rot, 8, COLORS.arrow)
  } else if (kind === 'entrance' || kind === 'frame') {
    chevron(g, cx, cy + 12, rot, 9, COLORS.text)
  }
}
