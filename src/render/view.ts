import type { GameData } from '../data/game.ts'
import type { MapObject, ObjectStatus } from '../worker/protocol.ts'
import { Atlas } from './atlas.ts'
import { Batch } from './batch.ts'
import type { Camera } from './gpu.ts'
import { areaOf, corners, Ground, landArea, type Area } from './ground.ts'
import { HALF_H, HALF_W, project } from './iso/iso.ts'
import { JETWAY } from './iso/objects.ts'
import { ROAD } from './iso/road.ts'
import { airlines } from '../data/airlines.ts'
import { Scene, type Bounds, type Preview } from './scene.ts'
import { Shapes } from './shapes.ts'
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

/** Jak dlouho po poslední změně se ještě kreslí (ms). V pauze pak grafická karta odpočívá. */
const AWAKE = 400
/** Kolik času smí ve snímku zabrat kreslení obrázků do zásoby (ms). */
const PREPARE_MS = 3

export class View {
  readonly canvas = document.createElement('canvas')
  readonly frameTimes: number[] = []
  /** Kolik práce hlavního vlákna stojí jeden snímek (ms), včetně vykreslení. */
  readonly drawTimes: number[] = []
  readonly atlas = new Atlas()
  readonly batch = new Batch()
  private readonly sprites = new Sprites(this.atlas)
  readonly scene = new Scene(this.sprites)
  private gl!: WebGL2RenderingContext
  /** Podlaha a značky na ní. Objekty a lidé jsou v dávce nad nimi. */
  private readonly ground = new Ground()
  private readonly land = new Shapes()
  private readonly under = new Shapes()
  private readonly over = new Shapes()
  private readonly camera: Camera = { x: 0, y: 0, scale: 1, width: 1, height: 1 }
  private origin = { x: 0, y: 0 }
  private data!: GameData
  private objects: MapObject[] = []
  private lastFrame = 0
  private frames = 0
  private awakeTo = 0
  /** Velikost plátna v bodech stránky a kolik bodů displeje na jeden připadá. */
  private width = 1
  private height = 1
  private ratio = 1
  /** Posun a přiblížení světa na obrazovce. */
  private x = 0
  private y = 0
  private scale = 1

  /** Zavolá se před každým snímkem s dobou od minulého (s). */
  onFrame: (seconds: number) => void = () => {}
  /** Násobek hustoty bodů. Automatika ho sníží, když snímky nestíhají. */
  private quality = 1
  private auto = true
  private slow = 0
  private resize = () => {}

  /** V menu je na přípravu obrázků víc času. */
  eager = false

  /** Připraví lidi a věci všech společností, aby ve hře už nic nezaškubalo. */
  prepareAll(): void {
    for (let a = 0; a < airlines.length; a++) this.sprites.prepare(a)
  }

  setQuality(q: 'auto' | 'full' | 'low'): void {
    this.auto = q === 'auto'
    this.slow = 0
    this.setDensity(q === 'low' ? 0.6 : 1)
  }

  private setDensity(quality: number): void {
    if (this.quality === quality) return
    this.quality = quality
    this.resize()
  }

  /**
   * Pomalé snímky, i když práce hlavního vlákna je málo, znamenají pomalou grafickou kartu.
   * Pomůže jí míň bodů. Displej s nízkou frekvencí se pozná podle toho, že ani nejrychlejší snímky nejsou kratší.
   */
  private watch(): void {
    if (!this.auto || this.quality <= 0.5 || this.frameTimes.length < 180) return
    const t = [...this.frameTimes].sort((a, b) => a - b)
    const display = Math.max(8, t[Math.floor(t.length * 0.05)])
    const late = t[Math.floor(t.length * 0.6)] > Math.max(20, display * 1.4)
    this.slow = late ? this.slow + 1 : 0
    if (this.slow < 3) return
    this.slow = 0
    this.frameTimes.length = 0
    this.setDensity(this.quality * 0.75)
  }

  init(host: HTMLElement): void {
    // Obrázky mají hladké okraje už nakreslené. Vyhlazování celého plátna by na integrované grafice stálo víc než celá hra.
    const gl = this.canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' })
    if (!gl) throw new Error('Prohlížeč nepodporuje WebGL 2.')
    this.gl = gl
    host.append(this.canvas)
    this.prepare()
    this.canvas.addEventListener('webglcontextlost', (e) => e.preventDefault())
    this.canvas.addEventListener('webglcontextrestored', () => {
      this.atlas.clear()
      this.sprites.clear()
      this.prepare()
      if (this.data) { this.ground.build(this.data, this.doors()); this.scene.setMap(this.data, this.objects) }
      this.wake()
    })
    const resize = this.resize = () => {
      this.ratio = Math.min(2, window.devicePixelRatio) * this.quality
      this.width = host.clientWidth
      this.height = host.clientHeight
      this.canvas.width = Math.max(1, Math.round(this.width * this.ratio))
      this.canvas.height = Math.max(1, Math.round(this.height * this.ratio))
      this.canvas.style.width = `${this.width}px`
      this.canvas.style.height = `${this.height}px`
      // Změna velikosti plátno smaže, překreslit se musí hned.
      this.wake()
      this.render(performance.now())
    }
    new ResizeObserver(resize).observe(host)
    resize()
    // Další snímek se objedná předem, chyba v jednom tak hru nezastaví.
    const loop = () => { requestAnimationFrame(loop); this.tick() }
    requestAnimationFrame(loop)
  }

  private prepare(): void {
    const gl = this.gl
    this.batch.init(gl)
    const shared = Shapes.program(gl)
    for (const s of [this.ground, this.land, this.under, this.over]) s.init(gl, shared)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    const c = COLORS.outside
    gl.clearColor((c >> 16) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255, 1)
  }

  /** Něco se změnilo, je potřeba kreslit. */
  private wake(): void {
    this.awakeTo = performance.now() + AWAKE
  }

  private tick(): void {
    const now = performance.now()
    if (this.lastFrame) {
      this.frameTimes.push(now - this.lastFrame)
      if (this.frameTimes.length > 300) this.frameTimes.shift()
      if (++this.frames % 60 === 0) this.watch()
      this.onFrame(Math.min(0.1, (now - this.lastFrame) / 1000))
    }
    this.lastFrame = now
    this.sprites.work(this.eager ? PREPARE_MS * 2 : PREPARE_MS)
    if (now > this.awakeTo) return
    this.render(now)
    this.drawTimes.push(performance.now() - now)
    if (this.drawTimes.length > 300) this.drawTimes.shift()
  }

  render(now: number): void {
    const { gl, scale: s, ratio, camera } = this
    if (gl.isContextLost()) return
    gl.viewport(0, 0, this.canvas.width, this.canvas.height)
    gl.clear(gl.COLOR_BUFFER_BIT)
    camera.x = this.x * ratio
    camera.y = this.y * ratio
    camera.scale = s * ratio
    camera.width = this.canvas.width
    camera.height = this.canvas.height
    this.scene.draw(this.batch, now, this.bounds())
    this.ground.draw(gl, camera)
    this.land.draw(gl, camera)
    this.under.draw(gl, camera)
    this.batch.draw(gl, this.atlas, camera)
    this.over.draw(gl, camera)
  }

  /** Co je vidět, v bodech světa. */
  private bounds(): Bounds {
    const s = this.scale
    return { left: -this.x / s, top: -this.y / s, right: (this.width - this.x) / s, bottom: (this.height - this.y) / s }
  }

  /** Jak hlasitě a odkud je slyšet místo na mapě. Mimo obraz zvuk rychle slábne. */
  hear(x: number, y: number): { gain: number; pan: number } {
    const px = (this.x + x * this.scale) / this.width
    const py = (this.y + y * this.scale) / this.height
    const off = Math.max(0, -px, px - 1, -py, py - 1)
    return { gain: Math.min(1, 0.35 + this.scale * 0.4) * Math.max(0, 1 - off * 4), pan: (px - 0.5) * 1.3 }
  }

  /** Ruch v záběru, 0–1. */
  bustle(): { crowd: number; belts: number } {
    if (!this.data) return { crowd: 0, belts: 0 }
    const { people, belts } = this.scene.crowd(this.bounds())
    const near = Math.min(1, 0.4 + this.scale * 0.35)
    return { crowd: Math.min(1, Math.sqrt(people / 90)) * near, belts: Math.min(1, Math.sqrt(belts / 120)) * near * 0.6 }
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
    this.objects = objects
    this.atlas.reserve(objects.reduce((n, o) => n + (o.kind === 'gate' ? 1 : 0), 0) - 6)
    this.ground.build(data, this.doors())
    this.scene.setMap(data, objects)
    this.wake()
  }

  private doors(): number[] {
    return this.objects.filter((o) => o.kind === 'entrance').map((o) => o.y)
  }

  /** Ukáže, kam by sahala nová parcela. */
  previewLand(dir: number | null): void {
    this.land.clear()
    if (dir !== null) this.land.fill(corners(landArea(this.data, dir)), COLORS.good, 0.35)
    this.wake()
  }

  setStatus(status: ObjectStatus[], overlay: boolean): void {
    this.scene.setStatus(status, overlay)
    this.wake()
  }

  read(buffer: ArrayBuffer): void {
    this.scene.read(buffer)
    this.wake()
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
      if (removing) over.fill(corners(a), COLORS.jam, 0.35)
      over.line(corners(a, -0.04), removing ? COLORS.jam : COLORS.text, 3, true)
    }
    for (const ghost of ghosts) {
      const color = ghost.ok ? COLORS.good : COLORS.jam
      under.fill(corners(areaOf(ghost.tiles, width)), color, 0.5)
      // Obrys je i přes objekt, aby zákaz nezanikl na obsazeném místě.
      const shape = corners(areaOf(ghost.tiles, width), 0.03)
      over.fill(shape, color, ghost.ok ? 0.12 : 0.35).line(shape, color, 2, true)
      for (const t of ghost.access) {
        const [x, y] = project((t % width) + 0.5, Math.floor(t / width) + 0.5)
        under.line(under.ellipse(x, y, 10, 5), color, 2, true)
      }
    }
    if (lane) {
      const color = lane.ok ? COLORS.good : COLORS.jam
      const middle = (t: number) => project((t % width) + 0.5, Math.floor(t / width) + 0.5)
      for (const t of lane.tiles) over.fill(corners({ x: t % width, y: Math.floor(t / width), w: 1, h: 1 }, 0.06), color, 0.35)
      over.line(lane.tiles.map(middle), color, 3)
      if (lane.tiles.length > 0) over.fill(over.ellipse(...middle(lane.tiles[0]), 6, 6), color)
    }
    this.scene.setPreviews(ghosts)
    this.wake()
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
    // Vlevo nahoře vede příjezdová cesta, vpravo dole tubusy k letadlům.
    const w = ROAD.end + width + JETWAY
    return { x: -(ROAD.end + height) * HALF_W, y: -ROAD.end * HALF_H - HEADROOM, w: (w + height) * HALF_W, h: (w + height) * HALF_H + HEADROOM }
  }

  zoom(factor: number, px: number, py: number): void {
    if (!this.data) return
    const old = this.scale
    const b = this.box()
    // Oddálit jde aspoň tak, aby byla vidět celá mapa.
    const all = Math.min(this.width / b.w, this.height / b.h)
    const next = Math.min(MAX_ZOOM, Math.max(Math.min(0.4, all * 0.9), old * factor))
    this.x = px - ((px - this.x) * next) / old
    this.y = py - ((py - this.y) * next) / old
    this.scale = next
    this.clamp()
  }

  /** Mapa nesmí z obrazovky zmizet úplně. */
  private clamp(): void {
    if (!this.data) return
    const b = this.box()
    const s = this.scale
    const { width, height } = this
    this.wake()
    const keep = 120
    this.x = Math.min(width - keep - b.x * s, Math.max(keep - (b.x + b.w) * s, this.x))
    this.y = Math.min(height - keep - b.y * s, Math.max(keep - (b.y + b.h) * s, this.y))
  }

  /** Vycentruje mapu do volné plochy mezi panely. */
  fit(insets: { left: number; top: number; right: number; bottom: number }, most = 1.8): void {
    if (!this.data) return
    const w = Math.max(200, this.width - insets.left - insets.right)
    const h = Math.max(200, this.height - insets.top - insets.bottom)
    const b = this.box()
    this.scale = Math.max(0.6, Math.min(most, Math.min(w / b.w, h / b.h)))
    this.x = insets.left + w / 2 - (b.x + b.w / 2) * this.scale
    this.y = insets.top + h / 2 - (b.y + b.h / 2) * this.scale
    this.wake()
  }
}
