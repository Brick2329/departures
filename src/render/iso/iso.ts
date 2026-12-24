/** Plochá izometrie 2:1. Jedno pole měří při základním přiblížení 64×32 px, výška jednoho pole 32 px. */
export const HALF_W = 32
export const HALF_H = 16
export const RISE = 32

export type G = CanvasRenderingContext2D
export type Point = [number, number]

export function project(x: number, y: number, z = 0): Point {
  return [(x - y) * HALF_W, (x + y) * HALF_H - z * RISE]
}

export const C = {
  floor: '#E4E7E2', grid: '#D6DAD4', wall: '#A3ABB4', object: '#B9C0C8', light: '#D3D8DC', pale: '#EEF0ED',
  belt: '#4C5666', arrow: '#98A3B3', ink: '#1C2430', dark: '#343D4B', metal: '#8A939E',
  good: '#2E8B57', queue: '#F2B705', jam: '#D13B2E', scan: '#4FD08A', tray: '#DDE1E4',
} as const

/** Ztmaví barvu. Stěny těles mají jen plné odstíny, žádné přechody ani stíny. */
export function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16)
  const f = (v: number) => Math.round(v * k)
  return `rgb(${f(n >> 16)} ${f((n >> 8) & 255)} ${f(n & 255)})`
}

/** Kus obrazu s prostorem, který zabírá. Podle něj se určí pořadí kreslení. */
export interface Prim {
  x0: number; y0: number; z0: number
  x1: number; y1: number; z1: number
  /** Kresba čelem k divákovi, na obrazovce větší než prostor, který zabírá. Nedá se rozříznout. */
  flat?: boolean
  /** Posun v pořadí kreslení: záporný = počítá se jako dál od diváka. */
  shift?: number
  draw: (g: G) => void
}

const EPS = 0.001

/** 1 = `a` je blíž k divákovi než `b`, -1 = dál, 0 = na pořadí nezáleží. */
function closer(a: Prim, b: Prim): number {
  // Tělesa, která se na obrazovce nepřekryjí, na sebe nečekají. Zabrání to zbytečným kruhům.
  if ((a.x1 - a.y0) <= (b.x0 - b.y1) + EPS || (b.x1 - b.y0) <= (a.x0 - a.y1) + EPS) return 0
  if (a.x0 >= b.x1 - EPS) return 1
  if (b.x0 >= a.x1 - EPS) return -1
  if (a.y0 >= b.y1 - EPS) return 1
  if (b.y0 >= a.y1 - EPS) return -1
  if (a.z0 >= b.z1 - EPS) return 1
  if (b.z0 >= a.z1 - EPS) return -1
  return a.x0 + a.x1 + a.y0 + a.y1 + a.z0 + a.z1 - (b.x0 + b.x1 + b.y0 + b.y1 + b.z0 + b.z1)
}

/** Nakreslí tělesa odzadu dopředu. */
export function paint(g: G, list: Prim[]): void {
  const n = list.length
  const behind: number[][] = list.map(() => [])
  for (let i = 0; i < n; i++) for (let k = i + 1; k < n; k++) {
    const c = closer(list[i], list[k])
    if (c > 0) behind[i].push(k)
    else if (c < 0) behind[k].push(i)
  }
  const done = new Uint8Array(n)
  const visit = (i: number) => {
    if (done[i]) return
    done[i] = 1
    for (const k of behind[i]) visit(k)
    list[i].draw(g)
  }
  for (let i = 0; i < n; i++) visit(i)
}

/** Kde zaměstnanec stojí nebo sedí, v souřadnicích mapy. */
export interface Post { who: 'agent' | 'guard' | 'operator' | 'loader'; x: number; y: number; z: number; dir: number }

export type Side = 'top' | 'u+' | 'u-' | 'v+' | 'v-'
/** Kresba na stěně tělesa. Jednotka je jedno pole, počátek levý horní roh stěny. */
export type Decal = (g: G, w: number, h: number, dir: number) => void

/** Objekt v místních souřadnicích: `u` po směru, `v` napříč, přístup lidí je na straně větších `v`. */
export class Model {
  readonly prims: Prim[] = []
  /** Zaměstnanci objektu, když se kreslí zvlášť. */
  readonly staff: Post[] = []
  private readonly x: number
  private readonly y: number
  private readonly len: number
  private readonly wid: number
  readonly rot: number
  private readonly flip: boolean

  constructor(x: number, y: number, len: number, wid: number, rot = 0, flip = false) {
    this.x = x
    this.y = y
    this.len = len
    this.wid = wid
    this.rot = rot
    this.flip = flip
  }

  /** Místní bod do souřadnic mapy. */
  map(u: number, v: number): Point {
    if (this.flip) v = this.wid - v
    const [a, b] = this.rot === 0 ? [u, v] : this.rot === 1 ? [this.wid - v, u]
      : this.rot === 2 ? [this.len - u, this.wid - v] : [v, this.len - u]
    return [this.x + a, this.y + b]
  }

  /** Místní bod na obrazovku. */
  at(u: number, v: number, z = 0): Point {
    const [x, y] = this.map(u, v)
    return project(x, y, z)
  }

  private bounds(u: number, v: number, l: number, w: number): { x0: number; y0: number; x1: number; y1: number } {
    const [ax, ay] = this.map(u, v)
    const [bx, by] = this.map(u + l, v + w)
    return { x0: Math.min(ax, bx), y0: Math.min(ay, by), x1: Math.max(ax, bx), y1: Math.max(ay, by) }
  }

  /** Směr na mapě, kam míří místní strana. Vidět jsou jen 0 (vpravo dolů) a 1 (vlevo dolů). */
  private facing(side: Side): number {
    const s = side === 'u+' ? 0 : side === 'u-' ? 2 : side === (this.flip ? 'v-' : 'v+') ? 1 : 3
    return (s + this.rot) % 4
  }

  box(u: number, v: number, z: number, l: number, w: number, h: number, color: string, decals: Partial<Record<Side, Decal>> = {}): this {
    const b = this.bounds(u, v, l, w)
    const { x0, y0, x1, y1 } = b
    const top = z + h
    this.prims.push({
      ...b, z0: z, z1: top,
      draw: (g) => {
        face(g, [project(x0, y1, top), project(x1, y1, top), project(x1, y1, z), project(x0, y1, z)], shade(color, 0.86))
        face(g, [project(x1, y1, top), project(x1, y0, top), project(x1, y0, z), project(x1, y1, z)], shade(color, 0.74))
        face(g, [project(x0, y0, top), project(x1, y0, top), project(x1, y1, top), project(x0, y1, top)], color)
        for (const side of Object.keys(decals) as Side[]) {
          const draw = decals[side]!
          g.save()
          if (side === 'top') {
            const o = this.at(u, v, top)
            const du = this.at(u + 1, v, top)
            const dv = this.at(u, v + 1, top)
            g.transform(du[0] - o[0], du[1] - o[1], dv[0] - o[0], dv[1] - o[1], o[0], o[1])
            draw(g, l, w, -1)
          } else {
            const dir = this.facing(side)
            if (dir > 1) { g.restore(); continue }
            const o = dir === 0 ? project(x1, y1, top) : project(x0, y1, top)
            g.transform(HALF_W, dir === 0 ? -HALF_H : HALF_H, 0, RISE, o[0], o[1])
            draw(g, dir === 0 ? y1 - y0 : x1 - x0, h, dir)
          }
          g.restore()
        }
      },
    })
    return this
  }

  /** Vlastní kresba na obrazovce s počátkem v místním bodě. Rozměry určují jen pořadí. */
  sprite(u: number, v: number, z: number, size: number, h: number, draw: (g: G) => void): this {
    return this.free(u - size / 2, v - size / 2, z, size, size, h, (g) => {
      const [px, py] = this.at(u, v, z)
      g.save()
      g.translate(px, py)
      draw(g)
      g.restore()
    })
  }

  /** Těleso vlastního tvaru. Na rozdíl od `free` se řadí i řeže jako kvádr daných rozměrů. */
  shape(u: number, v: number, z: number, l: number, w: number, h: number, draw: (g: G) => void): this {
    this.prims.push({ ...this.bounds(u, v, l, w), z0: z, z1: z + h, draw })
    return this
  }

  /**
   * Spojí díly do jednoho celku, který se řadí podle prvního z nich. Pohyblivá věc jinak při přejezdu
   * mezi poli patří každým dílem jinam a šedý rám dalšího pásu by se nakreslil přes ni.
   */
  solid(): this {
    const parts = this.prims.splice(0)
    const top = Math.max(...parts.map((p) => p.z1))
    this.prims.push({ ...parts[0], z1: top, draw: (g) => { for (const p of parts) p.draw(g) } })
    return this
  }

  free(u: number, v: number, z: number, l: number, w: number, h: number, draw: (g: G) => void): this {
    this.prims.push({ ...this.bounds(u, v, l, w), z0: z, z1: z + h, flat: true, draw })
    return this
  }
}

/** Na boční stěně zruší zkosení, dál se kreslí v pixelech čelem k divákovi. */
export function upright(g: G, x: number, y: number, dir: number, draw: () => void): void {
  g.save()
  g.translate(x, y)
  g.transform(1 / HALF_W, (dir === 0 ? HALF_H : -HALF_H) / (HALF_W * RISE), 0, 1 / RISE, 0, 0)
  draw()
  g.restore()
}

export function face(g: G, points: Point[], fill: string): void {
  g.beginPath()
  for (const [x, y] of points) g.lineTo(x, y)
  g.closePath()
  g.fillStyle = fill
  g.fill()
  // Tenký obtah stejnou barvou zakryje spáru mezi stěnami.
  g.strokeStyle = fill
  g.lineWidth = 0.4
  g.stroke()
}
