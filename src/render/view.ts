import { Application, Container, Graphics, UPDATE_PRIORITY } from 'pixi.js'
import type { GameData } from '../data/game.ts'
import type { MapObject, ObjectStatus } from '../worker/protocol.ts'
import { Atlas } from './atlas.ts'
import { Batch } from './batch.ts'
import { areaOf, Ground, landArea, tileShape, type Area } from './ground.ts'
import { HALF_H, HALF_W, project } from './iso/iso.ts'
import { JETWAY } from './iso/objects.ts'
import { Scene, type Preview } from './scene.ts'
import { Sprites } from './sprites.ts'
import { COLORS } from './theme.ts'

/** Náhled stavby jednoho objektu. */
export interface Ghost extends Preview {
  tiles: number[]
  /** Odkud přistoupí lidé. */
  access: number[]
}

/** Fronta s páskami, kterou hráč právě kreslí. */
export interface LaneGhost { tiles: number[]; ok: boolean }

const MAX_ZOOM = 2.5
/** Nad podlahou je potřeba místo na vysoké objekty. */
const HEADROOM = 60

export class View {
  readonly app = new Application()
  readonly frameTimes: number[] = []
  /** Kolik práce hlavního vlákna stojí jeden snímek (ms), včetně vykreslení. */
  readonly drawTimes: number[] = []
  readonly atlas = new Atlas()
  readonly batch = new Batch()
  readonly scene = new Scene(new Sprites(this.atlas))
  /** Podlaha a značky na ní. Objekty a lidé jsou v dávce nad nimi. */
  private readonly floor = new Container()
  private readonly ground = new Ground()
  private readonly under = new Graphics()
  private readonly over = new Graphics()
  private readonly land = new Graphics()
  private origin = { x: 0, y: 0 }
  private data!: GameData
  private lastFrame = 0
  /** Posun a přiblížení světa na obrazovce. */
  private x = 0
  private y = 0
  private scale = 1

  async init(host: HTMLElement): Promise<void> {
    await this.app.init({
      preference: 'webgl', background: COLORS.outside, resizeTo: host, antialias: true,
      resolution: Math.min(2, window.devicePixelRatio), autoDensity: true, powerPreference: 'high-performance',
    })
    host.appendChild(this.app.canvas)
    this.app.stage.eventMode = 'none'
    this.floor.addChild(this.ground.layer, this.land, this.under)
    this.app.stage.addChild(this.floor, this.batch.mesh, this.over)
    this.app.ticker.add(() => this.tick())
    // PixiJS kreslí s nízkou prioritou, tohle běží až po něm.
    this.app.ticker.add(() => {
      this.drawTimes.push(performance.now() - this.lastFrame)
      if (this.drawTimes.length > 300) this.drawTimes.shift()
    }, null, UPDATE_PRIORITY.UTILITY)
  }

  private tick(): void {
    const now = performance.now()
    if (this.lastFrame) {
      this.frameTimes.push(now - this.lastFrame)
      if (this.frameTimes.length > 300) this.frameTimes.shift()
    }
    this.lastFrame = now
    const { width, height } = this.app.screen
    const s = this.scale
    for (const c of [this.floor, this.over]) {
      c.position.set(this.x, this.y)
      c.scale.set(s)
    }
    this.scene.draw(this.batch, now, { left: -this.x / s, top: -this.y / s, right: (width - this.x) / s, bottom: (height - this.y) / s })
    this.batch.end(this.atlas, this.x, this.y, s, width, height)
  }

  setMap(data: GameData, objects: MapObject[], origin: { x: number; y: number }): void {
    const [dx, dy] = project(origin.x - this.origin.x, origin.y - this.origin.y)
    if (dx !== 0 || dy !== 0) {
      // Parcela vlevo nebo nahoře posune souřadnice, obraz má zůstat na místě.
      this.x -= dx * this.scale
      this.y -= dy * this.scale
      this.scene.reset()
    }
    this.origin = origin
    this.data = data
    this.ground.draw(data, objects)
    this.scene.setMap(data, objects)
  }

  /** Ukáže, kam by sahala nová parcela. */
  previewLand(dir: number | null): void {
    this.land.clear()
    if (dir !== null) tileShape(this.land, landArea(this.data, dir)).fill({ color: COLORS.good, alpha: 0.35 })
  }

  setStatus(status: ObjectStatus[], overlay: boolean): void {
    this.scene.setStatus(status, overlay)
  }

  read(buffer: ArrayBuffer): void {
    this.scene.read(buffer)
  }

  reset(): void {
    this.scene.reset()
  }

  /** Nakreslí náhled stavby a obrys vybraného objektu. */
  mark(ghosts: Ghost[], selected: MapObject | null, removing: boolean, lane: LaneGhost | null = null): void {
    const under = this.under.clear()
    const over = this.over.clear()
    const width = this.data.map.width
    if (selected) {
      const a = areaOf(selected.tiles, width)
      if (removing) tileShape(over, a).fill({ color: COLORS.jam, alpha: 0.35 })
      tileShape(over, a, -0.04).stroke({ color: removing ? COLORS.jam : COLORS.text, width: 3 })
    }
    for (const ghost of ghosts) {
      const color = ghost.ok ? COLORS.good : COLORS.jam
      tileShape(under, areaOf(ghost.tiles, width)).fill({ color, alpha: 0.5 })
      // Obrys je i přes objekt, aby zákaz nezanikl na obsazeném místě.
      tileShape(over, areaOf(ghost.tiles, width), 0.03).fill({ color, alpha: ghost.ok ? 0.12 : 0.35 }).stroke({ color, width: 2 })
      for (const t of ghost.access) {
        const [x, y] = project((t % width) + 0.5, Math.floor(t / width) + 0.5)
        under.ellipse(x, y, 10, 5).stroke({ color, width: 2 })
      }
    }
    if (lane) {
      const color = lane.ok ? COLORS.good : COLORS.jam
      const middle = (t: number) => project((t % width) + 0.5, Math.floor(t / width) + 0.5)
      for (const t of lane.tiles) tileShape(over, { x: t % width, y: Math.floor(t / width), w: 1, h: 1 }, 0.06).fill({ color, alpha: 0.35 })
      lane.tiles.forEach((t, k) => (k ? over.lineTo(...middle(t)) : over.moveTo(...middle(t))))
      over.stroke({ color, width: 3 })
      if (lane.tiles.length > 0) over.circle(...middle(lane.tiles[0]), 6).fill(color)
    }
    this.scene.setPreviews(ghosts)
  }

  tileAt(px: number, py: number): { x: number; y: number } {
    const a = (px - this.x) / this.scale / HALF_W
    const b = (py - this.y) / this.scale / HALF_H
    return { x: Math.floor((a + b) / 2), y: Math.floor((b - a) / 2) }
  }

  /** Střed pole na obrazovce, opak `tileAt`. */
  screenOf(x: number, y: number): { x: number; y: number } {
    const [px, py] = project(x + 0.5, y + 0.5)
    return { x: this.x + px * this.scale, y: this.y + py * this.scale }
  }

  pan(dx: number, dy: number): void {
    this.x += dx
    this.y += dy
    this.clamp()
  }

  /** Obdélník na obrazovce při přiblížení 1, do kterého se vejde celá mapa. */
  private box(): Area {
    const { width, height } = this.data.map
    // Vpravo dole ještě vedou tubusy k letadlům.
    const w = width + JETWAY
    return { x: -height * HALF_W, y: -HEADROOM, w: (w + height) * HALF_W, h: (w + height) * HALF_H + HEADROOM }
  }

  zoom(factor: number, px: number, py: number): void {
    const old = this.scale
    const b = this.box()
    // Oddálit jde aspoň tak, aby byla vidět celá mapa.
    const all = Math.min(this.app.screen.width / b.w, this.app.screen.height / b.h)
    const next = Math.min(MAX_ZOOM, Math.max(Math.min(0.4, all * 0.9), old * factor))
    this.x = px - ((px - this.x) * next) / old
    this.y = py - ((py - this.y) * next) / old
    this.scale = next
    this.clamp()
  }

  /** Mapa nesmí z obrazovky zmizet úplně. */
  private clamp(): void {
    const b = this.box()
    const s = this.scale
    const { width, height } = this.app.screen
    const keep = 120
    this.x = Math.min(width - keep - b.x * s, Math.max(keep - (b.x + b.w) * s, this.x))
    this.y = Math.min(height - keep - b.y * s, Math.max(keep - (b.y + b.h) * s, this.y))
  }

  /** Vycentruje mapu do volné plochy mezi panely. */
  fit(insets: { left: number; top: number; right: number; bottom: number }): void {
    const w = Math.max(200, this.app.screen.width - insets.left - insets.right)
    const h = Math.max(200, this.app.screen.height - insets.top - insets.bottom)
    const b = this.box()
    this.scale = Math.max(0.6, Math.min(1.8, Math.min(w / b.w, h / b.h)))
    this.x = insets.left + w / 2 - (b.x + b.w / 2) * this.scale
    this.y = insets.top + h / 2 - (b.y + b.h / 2) * this.scale
  }
}
