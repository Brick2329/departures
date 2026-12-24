import { CanvasSource } from 'pixi.js'
import type { G } from './iso/iso.ts'

/** Kolik bodů textury připadá na jeden bod světa. Stačí na trojnásobné přiblížení i na displeje s dvojnásobnou hustotou. */
const DENSITY = 2
const PAGE = 2048
/** Mezera mezi obrázky, aby se při oddálení neprolínaly. */
const GAP = 8
/** Největší kresba v bodech světa. */
const ROOM = 512

/** Obrázek v textuře. `x`, `y` je jeho levý horní roh vůči počátku kresby v bodech světa. */
export interface Frame {
  page: number
  u0: number
  v0: number
  u1: number
  v1: number
  x: number
  y: number
  w: number
  h: number
  /** Otisk obsahu. */
  hash: number
}

export type Area = [number, number, number, number]

export const EMPTY: Frame = { page: 0, u0: 0, v0: 0, u1: 0, v1: 0, x: 0, y: 0, w: 0, h: 0, hash: 0 }

class Page {
  readonly source: CanvasSource
  readonly g: G
  /** Řady obrázků podobné výšky: [y, výška, kam až je zaplněná]. */
  private readonly rows: [number, number, number][] = []
  private bottom = GAP
  dirty = false

  constructor() {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = PAGE
    this.g = canvas.getContext('2d', { willReadFrequently: true })!
    this.source = new CanvasSource({ resource: canvas, autoGenerateMipmaps: true, scaleMode: 'linear', mipmapFilter: 'linear' })
  }

  place(w: number, h: number): [number, number] | null {
    let best: [number, number, number] | null = null
    for (const row of this.rows) {
      if (row[1] < h || row[1] > h * 1.35 + 8 || row[2] + w + GAP > PAGE) continue
      if (!best || row[1] < best[1]) best = row
    }
    if (!best) {
      const height = Math.ceil(h / 8) * 8
      if (this.bottom + height + GAP > PAGE) return null
      best = [this.bottom, height, GAP]
      this.rows.push(best)
      this.bottom += height + GAP
    }
    const x = best[2]
    best[2] += w + GAP
    return [x, best[0]]
  }
}

/** Předpřipravené obrázky. Kreslí se jednou na plátno, hra pak skládá jen hotové kusy. */
export class Atlas {
  readonly pages: Page[] = []
  private readonly side = ROOM * DENSITY
  /** Pomocná plátna. Prohlížeč při čtení kopíruje celé plátno, malé kresby proto mají svoje malé. */
  private readonly rooms = [160, 384, this.side].map((size) => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = size
    return canvas.getContext('2d', { willReadFrequently: true })!
  })

  /**
   * Nakreslí obrázek, ořízne prázdné okraje a uloží ho. `area` je [zleva, shora, zprava, zdola] kolem
   * počátku kresby, nic mimo ni v obrázku nebude. Shodný s `same` se neuloží podruhé.
   */
  bake(draw: (g: G) => void, area: Area, same?: Frame): Frame {
    const [ax, ay] = [Math.floor(area[0]), Math.floor(area[1])]
    const width = Math.min(this.side, (Math.ceil(area[2]) - ax) * DENSITY)
    const height = Math.min(this.side, (Math.ceil(area[3]) - ay) * DENSITY)
    const g = this.rooms.find((r) => r.canvas.width >= Math.max(width, height))!
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.clearRect(0, 0, width, height)
    g.save()
    g.beginPath(); g.rect(0, 0, width, height); g.clip()
    g.setTransform(DENSITY, 0, 0, DENSITY, -ax * DENSITY, -ay * DENSITY)
    draw(g)
    g.restore()

    const data = new Uint32Array(g.getImageData(0, 0, width, height).data.buffer)
    let x0 = width
    let x1 = -1
    let y0 = height
    let y1 = -1
    let hash = 0
    for (let y = 0; y < height; y++) for (let x = 0, o = y * width; x < width; x++) {
      const c = data[o + x]
      if (c === 0) continue
      hash = (Math.imul(hash, 31) + c + x * 7 + y * 131) | 0
      if (x < x0) x0 = x
      if (x > x1) x1 = x
      if (y < y0) y0 = y
      y1 = y
    }
    if (x1 < 0) return EMPTY
    if (same && same.hash === hash) return same
    const w = x1 - x0 + 1
    const h = y1 - y0 + 1
    let index = this.pages.length - 1
    let spot = index >= 0 ? this.pages[index].place(w, h) : null
    if (!spot) {
      this.pages.push(new Page())
      index++
      spot = this.pages[index].place(w, h)!
    }
    const page = this.pages[index]
    page.g.drawImage(g.canvas, x0, y0, w, h, spot[0], spot[1], w, h)
    page.dirty = true
    return {
      page: index, u0: spot[0] / PAGE, v0: spot[1] / PAGE, u1: (spot[0] + w) / PAGE, v1: (spot[1] + h) / PAGE,
      x: x0 / DENSITY + ax, y: y0 / DENSITY + ay, w: w / DENSITY, h: h / DENSITY, hash,
    }
  }

  /** Nahraje změněné stránky na grafickou kartu. */
  upload(): void {
    for (const p of this.pages) if (p.dirty) { p.dirty = false; p.source.update() }
  }
}
