import { Application, Container, Graphics, UPDATE_PRIORITY } from 'pixi.js'
import type { GameData } from '../data/game.ts'
import type { MapObject, ObjectStatus } from '../worker/protocol.ts'
import { landRect } from './map.ts'
import { makeAtlas } from './atlas.ts'
import { Entities } from './entities.ts'
import { bounds, chevron, MapLayer } from './map.ts'
import { COLORS, TILE } from './theme.ts'

/** Náhled stavby jednoho objektu. */
export interface Ghost {
  tiles: number[]
  rot: number
  ok: boolean
  /** Odkud přistoupí lidé. */
  access: number[]
}

export class View {
  readonly app = new Application()
  readonly frameTimes: number[] = []
  /** Kolik práce hlavního vlákna stojí jeden snímek (ms), včetně vykreslení. */
  readonly drawTimes: number[] = []
  private readonly world = new Container()
  private readonly map = new MapLayer()
  private readonly marks = new Graphics()
  private readonly land = new Graphics()
  private origin = { x: 0, y: 0 }
  private entities!: Entities
  private data!: GameData
  private lastFrame = 0

  async init(host: HTMLElement): Promise<void> {
    await this.app.init({
      preference: 'webgl', background: COLORS.outside, resizeTo: host, antialias: true,
      resolution: Math.min(2, window.devicePixelRatio), autoDensity: true,
    })
    host.appendChild(this.app.canvas)
    this.entities = new Entities(makeAtlas())
    this.app.stage.eventMode = 'none'
    this.world.addChild(this.land, this.map.layer, this.map.live, this.entities.layer, this.marks)
    this.app.stage.addChild(this.world)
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
    const s = this.world.scale.x * TILE
    const { width, height } = this.app.screen
    const left = -this.world.x / s
    const top = -this.world.y / s
    this.entities.draw(now, left - 1, top - 1, left + width / s + 1, top + height / s + 1)
  }

  setMap(data: GameData, objects: MapObject[], origin: { x: number; y: number }): void {
    // Parcela vlevo nebo nahoře posune souřadnice, obraz má zůstat na místě.
    this.world.x -= (origin.x - this.origin.x) * TILE * this.world.scale.x
    this.world.y -= (origin.y - this.origin.y) * TILE * this.world.scale.y
    this.origin = origin
    this.data = data
    this.map.draw(data, objects)
  }

  /** Ukáže, kam by sahala nová parcela. */
  previewLand(dir: number | null): void {
    this.land.clear()
    if (dir === null) return
    const b = landRect(this.data, dir)
    this.land.rect(b.x, b.y, b.w, b.h).fill({ color: COLORS.good, alpha: 0.35 })
  }

  setStatus(status: ObjectStatus[], overlay: boolean): void {
    this.map.drawLive(status, overlay, this.data.reclaimLimit)
  }

  read(buffer: ArrayBuffer): void {
    this.entities.read(buffer)
  }

  reset(): void {
    this.entities.reset()
  }

  /** Nakreslí náhled stavby a obrys vybraného objektu. */
  mark(ghosts: Ghost[], selected: MapObject | null, removing: boolean): void {
    const g = this.marks.clear()
    const width = this.data.map.width
    if (selected) {
      const b = bounds(selected, width)
      g.rect(b.x - 2, b.y - 2, b.w + 4, b.h + 4).stroke({ color: removing ? COLORS.jam : COLORS.text, width: 4 })
      if (removing) g.rect(b.x, b.y, b.w, b.h).fill({ color: COLORS.jam, alpha: 0.35 })
    }
    for (const ghost of ghosts) {
      const color = ghost.ok ? COLORS.good : COLORS.jam
      let x = 0
      let y = 0
      for (const t of ghost.tiles) {
        const tx = (t % width) * TILE
        const ty = Math.floor(t / width) * TILE
        g.rect(tx + 2, ty + 2, TILE - 4, TILE - 4).fill({ color, alpha: 0.55 })
        x += (tx + TILE / 2) / ghost.tiles.length
        y += (ty + TILE / 2) / ghost.tiles.length
      }
      chevron(g, x, y, ghost.rot, 14, 0xffffff)
      for (const t of ghost.access) {
        g.circle(((t % width) + 0.5) * TILE, (Math.floor(t / width) + 0.5) * TILE, 11).stroke({ color, width: 4 })
      }
    }
  }

  tileAt(px: number, py: number): { x: number; y: number } {
    const s = this.world.scale.x * TILE
    return { x: Math.floor((px - this.world.x) / s), y: Math.floor((py - this.world.y) / s) }
  }

  pan(dx: number, dy: number): void {
    this.world.x += dx
    this.world.y += dy
    this.clamp()
  }

  zoom(factor: number, px: number, py: number): void {
    const old = this.world.scale.x
    // Oddálit jde aspoň tak, aby byla vidět celá mapa.
    const { width, height } = this.data.map
    const all = Math.min(this.app.screen.width / (width * TILE), this.app.screen.height / (height * TILE))
    const next = Math.min(2.5, Math.max(Math.min(0.2, all * 0.9), old * factor))
    this.world.x = px - ((px - this.world.x) * next) / old
    this.world.y = py - ((py - this.world.y) * next) / old
    this.world.scale.set(next)
    this.clamp()
  }

  /** Mapa nesmí z obrazovky zmizet úplně. */
  private clamp(): void {
    const s = this.world.scale.x * TILE
    const { width, height } = this.app.screen
    const keep = 80
    this.world.x = Math.min(width - keep, Math.max(keep - this.data.map.width * s, this.world.x))
    this.world.y = Math.min(height - keep, Math.max(keep - this.data.map.height * s, this.world.y))
  }

  /** Vycentruje mapu do volné plochy mezi panely. */
  fit(insets: { left: number; top: number; right: number; bottom: number }): void {
    const w = Math.max(200, this.app.screen.width - insets.left - insets.right)
    const h = Math.max(200, this.app.screen.height - insets.top - insets.bottom)
    const { width, height } = this.data.map
    const scale = Math.max(0.35, Math.min(1.5, Math.min(w / (width * TILE), h / (height * TILE))))
    this.world.scale.set(scale)
    this.world.x = insets.left + Math.max(0, (w - width * TILE * scale) / 2)
    this.world.y = insets.top + Math.max(0, (h - height * TILE * scale) / 2)
  }
}
