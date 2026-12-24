import { Container, Graphics, Sprite } from 'pixi.js'
import { airlines } from '../data/airlines.ts'
import type { GameData } from '../data/game.ts'
import type { Kind } from '../data/objects.ts'
import { DX, DY } from '../sim/world/geometry.ts'
import { NAMES } from '../ui/names.ts'
import { loadColor } from '../ui/load.ts'
import type { MapObject, ObjectStatus } from '../worker/protocol.ts'
import { labelTexture } from './atlas.ts'
import { logoPoints } from './logo.ts'
import { COLORS, TILE } from './theme.ts'

const BELT_PARTS: Kind[] = ['belt', 'merger', 'splitter', 'crossing']

/** Podlaha, stěna a objekty. Překreslí se jen po změně mapy. */
export class MapLayer {
  readonly layer = new Container({ isRenderGroup: true })
  private readonly floor = new Graphics()
  private readonly objects = new Graphics()
  private readonly labels = new Container()
  private readonly boxes = new Map<number, { o: MapObject; b: Box }>()
  /** Zásoby boxů a vytížení, obnovuje se několikrát za sekundu. */
  readonly live = new Container()
  private readonly shapes = new Graphics()
  private readonly texts: Sprite[] = []

  constructor() {
    this.layer.addChild(this.floor, this.objects, this.labels)
    this.live.addChild(this.shapes)
    this.live.eventMode = 'none'
    this.layer.eventMode = 'none'
  }

  draw(data: GameData, objects: MapObject[]): void {
    this.drawFloor(data, objects)
    const g = this.objects.clear()
    this.boxes.clear()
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
      this.boxes.set(o.id, { o, b })
      const lane = boxOfTiles(o.tiles.slice(0, data.objects[o.kind].length), data.map.width)
      drawObject(g, o.kind, o.rot, b, lane)
      drawAirline(g, o, b)
      if (!o.usable) g.rect(b.x + 3, b.y + 3, b.w - 6, b.h - 6).stroke({ color: COLORS.jam, width: 4 })
      // Pásové díly poznáš podle šipek, popisek by je zakryl.
      if (!BELT_PARTS.includes(o.kind)) this.label(o.kind === 'gate' ? `Gate ${++gates}` : NAMES[o.kind], o.kind, b, lane)
    }
  }

  /** Nakreslí hromádky boxů a při zapnutém přehledu i barvu a vytížení objektů. */
  drawLive(status: ObjectStatus[], overlay: boolean, reclaimLimit: number): void {
    const g = this.shapes.clear()
    let used = 0
    const text = (value: string, x: number, y: number, size: number) => {
      let s = this.texts[used]
      if (!s) {
        s = new Sprite()
        s.anchor.set(0.5)
        this.texts.push(s)
        this.live.addChild(s)
      }
      used++
      s.visible = true
      s.texture = labelTexture(value)
      s.scale.set(size)
      s.position.set(x, y)
    }
    for (const st of status) {
      const known = this.boxes.get(st.id)
      if (!known) continue
      const { o, b } = known
      const belt = BELT_PARTS.includes(o.kind)
      if (overlay && o.kind !== 'entrance') {
        const color = loadColor(st)
        // Pruh společnosti na gatu musí zůstat ve své barvě.
        const top = o.kind === 'gate' ? 36 : 2
        if (color !== null) g.rect(b.x + 2, b.y + top, b.w - 4, b.h - top - 2).fill({ color, alpha: belt ? 0.45 : 0.6 })
      }
      if (o.kind === 'returns') {
        // Barva varuje, když zásoba dochází.
        const low = st.trays < 3
        g.roundRect(b.x + 13, b.y + 30, 38, 24, 4).fill(low ? COLORS.queue : 0xf3f5f1).stroke({ color: COLORS.text, width: 2 })
        text(String(st.trays), b.x + 32, b.y + 42, 0.5)
      } else if (o.kind === 'reclaim' && st.trays > 0) {
        const x = b.x + b.w - 40
        const y = b.y + b.h - 22
        g.roundRect(x, y, 36, 19, 4).fill(st.trays >= reclaimLimit ? COLORS.queue : 0xf3f5f1).stroke({ color: COLORS.text, width: 2 })
        text(String(st.trays), x + 18, y + 10, 0.42)
      }
      if (overlay && !belt && o.kind !== 'entrance' && o.kind !== 'returns') {
        // Pod okrajem objektu, aby číslo nezakryly boxy na pásu.
        const x = o.kind === 'gate' || o.kind === 'frame' ? b.x + b.w / 2 : b.x + 32
        const y = o.kind === 'gate' ? b.y + b.h / 2 + 28 : b.y + b.h - 4
        g.roundRect(x - 27, y - 10, 54, 20, 4).fill(0xf3f5f1)
        text(`${Math.round(Math.max(st.working, 0) * 100)} %`, x, y, 0.42)
      }
    }
    for (let k = used; k < this.texts.length; k++) this.texts[k].visible = false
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

  private label(text: string, kind: Kind, b: Box, lane: Box): void {
    const s = new Sprite(labelTexture(text))
    const upright = b.h > b.w && kind !== 'gate'
    // Popisek leží na okraji objektu, prostředkem jezdí boxy.
    s.anchor.set(0.5)
    const room = (upright ? b.h : b.w) - 8
    s.scale.set(Math.min(kind === 'gate' ? 0.7 : kind === 'counter' ? 0.55 : 0.42, room / s.texture.width))
    if (kind === 'counter' || kind === 'xray') {
      // Popisek patří do řady vedle pásu.
      s.position.set(2 * (b.x + b.w / 2) - (lane.x + lane.w / 2), 2 * (b.y + b.h / 2) - (lane.y + lane.h / 2))
    } else if (kind === 'gate' || kind === 'frame' || kind === 'entrance' || kind === 'returns') {
      s.position.set(b.x + b.w / 2, b.y + b.h / 2 - (kind === 'frame' || kind === 'entrance' || kind === 'returns' ? 16 : 0))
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

function boxOfTiles(tiles: number[], width: number): Box {
  const xs = tiles.map((t) => t % width)
  const ys = tiles.map((t) => Math.floor(t / width))
  return bounds({ x: Math.min(...xs), y: Math.min(...ys), tiles }, width)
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

/** Barva a znak společnosti na přepážce, gatu a nakládce, u rozdělovače směr filtru. */
function drawAirline(g: Graphics, o: MapObject, b: Box): void {
  const a = airlines[o.kind === 'splitter' ? o.filter : o.airline]
  if (!a) return
  if (o.kind === 'splitter') {
    const dir = (o.rot + [0, 1, 3][o.filterOut]) % 4
    const x = b.x + b.w / 2 + DX[dir] * 18
    const y = b.y + b.h / 2 + DY[dir] * 18
    g.circle(x, y, 13).fill(a.color).poly(logoPoints(a.logo, x, y, 7)).fill(0xffffff)
    return
  }
  if (o.kind === 'gate') {
    g.roundRect(b.x + 2, b.y + 2, b.w - 4, 34, 6).fill(a.color)
    g.poly(logoPoints(a.logo, b.x + b.w / 2, b.y + 19, 11)).fill(0xffffff)
    return
  }
  // Znak leží v rohu, prostředkem jede pás nebo vede popisek.
  const x = b.x + b.w - 15
  const y = b.y + 15
  g.roundRect(x - 11, y - 11, 22, 22, 5).fill(a.color).poly(logoPoints(a.logo, x, y, 7)).fill(0xffffff)
  g.rect(b.x + 3, b.y + b.h - 8, b.w - 6, 5).fill(a.color)
}

/** Obdélník, který by přidala parcela na dané straně. */
export function landRect(data: GameData, dir: number): Box {
  const { width, height } = data.map
  const { rows, cols } = data.land
  const b = dir === 0 ? [width, 0, cols, height] : dir === 1 ? [0, height, width, rows] : dir === 2 ? [-cols, 0, cols, height] : [0, -rows, width, rows]
  return { x: b[0] * TILE, y: b[1] * TILE, w: b[2] * TILE, h: b[3] * TILE }
}

/** `lane` je řada polí, kterou vede pás nebo průchod. */
function drawObject(g: Graphics, kind: Kind, rot: number, b: Box, lane: Box): void {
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
  const lx = lane.x + lane.w / 2
  const ly = lane.y + lane.h / 2
  if (kind === 'counter' || kind === 'xray' || kind === 'deposit' || kind === 'reclaim' || kind === 'tunnel' || kind === 'loader') {
    if (rot % 2 === 0) g.rect(lane.x + 2, ly - 14, lane.w - 4, 32)
    else g.rect(lx - 14, lane.y + 2, 32, lane.h - 4)
    g.fill(COLORS.belt)
    const at = kind === 'reclaim' || kind === 'loader' ? -1 : 1
    chevron(g, lx + DX[rot] * at * (lane.w / 2 - 16), ly + DY[rot] * at * (lane.h / 2 - 16), rot, 8, COLORS.arrow)
  } else if (kind === 'entrance' || kind === 'frame') {
    chevron(g, lx, ly + 12, rot, 9, COLORS.text)
  }
}
