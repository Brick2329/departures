import type { G } from './iso/iso.ts'

/** Kolik bodů textury připadá na jeden bod světa. Stačí na trojnásobné přiblížení i na displeje s dvojnásobnou hustotou. */
const DENSITY = 2
/** Strana jedné stránky. */
export const PAGE = 2048
/** Kolik zmenšených verzí obrázku se ukládá. Kreslení oddálené mapy z nich čte rychleji a bez šumu. */
const LEVELS = 4
/** Obrázky začínají na násobcích, které vyjdou celé i v nejmenší verzi. Stejně velká je i mezera mezi nimi. */
const STEP = 1 << (LEVELS - 1)
/** Největší kresba v bodech světa. */
const ROOM = 512
/** Kolik stránek má textura na začátku. Běžné hře stačí, zvětšení by ji na čtvrt vteřiny zastavilo. */
const FIRST = 8
/** O kolik se zvětší, když obří letiště potřebuje víc. */
const MORE = 4

/** Obrázek v textuře, výřez je v jejích bodech. `x`, `y` je levý horní roh vůči počátku kresby v bodech světa. */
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

/** Rozvržení jedné stránky. Obrázky podobné výšky leží v řadě vedle sebe. */
class Page {
  /** [y, výška, kam až je řada zaplněná]. */
  private readonly rows: [number, number, number][] = []
  private bottom = STEP

  place(w: number, h: number): [number, number] | null {
    let best: [number, number, number] | null = null
    for (const row of this.rows) {
      if (row[1] < h || row[1] > h * 1.35 + 8 || row[2] + w + STEP > PAGE) continue
      if (!best || row[1] < best[1]) best = row
    }
    if (!best) {
      if (this.bottom + h + STEP > PAGE) return null
      best = [this.bottom, h, STEP]
      this.rows.push(best)
      this.bottom += h + STEP
    }
    const x = best[2]
    best[2] += w + STEP
    return [x, best[0]]
  }
}

/** Kousek textury, který čeká na nahrání, i se zmenšeninami. */
interface Patch { page: number; x: number; y: number; w: number; h: number; levels: Uint8Array<ArrayBuffer>[] }

const pad = (v: number) => Math.ceil(v / STEP) * STEP

/** Zmenší obrázek na polovinu, čtyři body zprůměruje do jednoho. */
function halve(from: Uint8Array, w: number, h: number): Uint8Array<ArrayBuffer> {
  const nw = w >> 1
  const nh = h >> 1
  const out = new Uint8Array(nw * nh * 4)
  for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) {
    const a = (y * 2 * w + x * 2) * 4
    const b = a + w * 4
    const o = (y * nw + x) * 4
    for (let k = 0; k < 4; k++) out[o + k] = (from[a + k] + from[a + 4 + k] + from[b + k] + from[b + 4 + k] + 2) >> 2
  }
  return out
}

/**
 * Předpřipravené obrázky. Kreslí se jednou na plátno, hra pak skládá jen hotové kusy.
 * Na grafickou kartu jde jen nový obrázek, ne celá stránka, takže nová podoba hru nezastaví.
 */
export class Atlas {
  private pages: Page[] = []
  private waiting: Patch[] = []
  private texture: WebGLTexture | null = null
  private layers = 0
  private wanted = FIRST
  private readonly side = ROOM * DENSITY
  /** Pomocná plátna. Prohlížeč při čtení kopíruje celé plátno, malé kresby proto mají svoje malé. */
  private readonly rooms = [160, 384, this.side].map((size) => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = size
    return canvas.getContext('2d', { willReadFrequently: true })!
  })

  /** Vezme místo předem. Každý gate má vlastní číslo, takže velké letiště potřebuje víc stránek. */
  reserve(gates: number): void {
    this.wanted = Math.max(this.wanted, FIRST + Math.ceil(gates / 5))
  }

  get pageCount(): number {
    return this.pages.length
  }

  /** Zapomene všechno, po ztrátě grafické karty. */
  clear(): void {
    this.pages = []
    this.waiting = []
    this.texture = null
    this.layers = 0
  }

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

    const pixels = g.getImageData(0, 0, width, height).data
    const data = new Uint32Array(pixels.buffer)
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
    const [pw, ph] = [pad(w), pad(h)]
    let index = this.pages.length - 1
    let spot = index >= 0 ? this.pages[index].place(pw, ph) : null
    if (!spot) {
      this.pages.push(new Page())
      index++
      spot = this.pages[index].place(pw, ph)!
    }

    // Barvy rovnou vynásobené krytím, aby se okraje při zmenšení nezbarvily.
    const first = new Uint8Array(pw * ph * 4)
    for (let y = 0; y < h; y++) {
      let from = ((y + y0) * width + x0) * 4
      let to = y * pw * 4
      for (let x = 0; x < w; x++, from += 4, to += 4) {
        const a = pixels[from + 3]
        if (a === 0) continue
        first[to] = (pixels[from] * a + 127) / 255
        first[to + 1] = (pixels[from + 1] * a + 127) / 255
        first[to + 2] = (pixels[from + 2] * a + 127) / 255
        first[to + 3] = a
      }
    }
    const levels = [first]
    for (let k = 1; k < LEVELS; k++) levels.push(halve(levels[k - 1], pw >> (k - 1), ph >> (k - 1)))
    this.waiting.push({ page: index, x: spot[0], y: spot[1], w: pw, h: ph, levels })
    return {
      page: index, u0: spot[0], v0: spot[1], u1: spot[0] + w, v1: spot[1] + h,
      x: x0 / DENSITY + ax, y: y0 / DENSITY + ay, w: w / DENSITY, h: h / DENSITY, hash,
    }
  }

  /** Nahraje nové obrázky na grafickou kartu a připojí texturu. */
  upload(gl: WebGL2RenderingContext): void {
    if (this.layers < Math.max(this.wanted, this.pages.length) || !this.texture) this.grow(gl)
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.texture)
    for (const p of this.waiting) p.levels.forEach((data, k) => {
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, k, p.x >> k, p.y >> k, p.page, p.w >> k, p.h >> k, 1, gl.RGBA, gl.UNSIGNED_BYTE, data)
    })
    this.waiting.length = 0
  }

  /** Založí větší texturu a přenese do ní dosavadní stránky, jen v paměti karty. */
  private grow(gl: WebGL2RenderingContext): void {
    const old = this.texture
    const kept = this.layers
    this.layers = Math.max(this.wanted, kept > 0 ? kept + MORE : 0, this.pages.length)
    this.texture = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.texture)
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, LEVELS, gl.RGBA8, PAGE, PAGE, this.layers)
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    if (!old) return
    const from = gl.createFramebuffer()
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, from)
    for (let page = 0; page < kept; page++) for (let k = 0; k < LEVELS; k++) {
      gl.framebufferTextureLayer(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, old, k, page)
      gl.copyTexSubImage3D(gl.TEXTURE_2D_ARRAY, k, 0, 0, page, 0, 0, PAGE >> k, PAGE >> k)
    }
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null)
    gl.deleteFramebuffer(from)
    gl.deleteTexture(old)
  }
}
