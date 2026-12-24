import { C, Model, type Decal, type G } from './iso.ts'
import { iconSign, rr } from './marks.ts'

/** Pruhy příjezdové cesty před vchody, vzdálenosti od kraje letiště v polích. */
export const ROAD = { walk: 1.6, bay: 2.9, middle: 4.1, far: 5.3, end: 6.2 } as const
/** O kolik polí cesta pokračuje za rohy letiště. */
export const ROAD_BEYOND = 12

const GLASS = '#9DB4BE'
const windows = (count: number, top: number, height: number): Decal => (g, w, h) => {
  const step = w / count
  for (let k = 0; k < count; k++) rr(g, k * step + step * 0.1, h * top, step * 0.8, h * height, 0.03, GLASS)
}

const wheels = (g: G, h: number, at: number[], r: number): void => {
  for (const x of at) for (const [k, color] of [[1, C.ink], [0.45, C.metal]] as const) {
    g.beginPath(); g.arc(x, h - 0.02, r * k, 0, 7)
    g.fillStyle = color
    g.fill()
  }
}

/** Osobní auto jedoucí ve směru y. `taxi` má šachovnici a světlo na střeše, `front` je k divákovi předkem. */
export function carModel(color: string, taxi: boolean, front: boolean): Model {
  const m = new Model(0, 0, 1, 2)
  // Pod karoserií je jen tma, kola jsou vidět z boku.
  m.box(0.14, 0.14, 0, 0.74, 1.72, 0.12, C.ink)
  m.box(0.08, 0.04, 0.12, 0.84, 1.92, 0.26, color, {
    'u+': (g, w, h) => {
      wheels(g, h, [0.42, w - 0.42], 0.15)
      if (taxi) for (let k = 0; k < 12; k++) { g.fillStyle = k % 2 ? C.ink : '#fff'; g.fillRect(w * 0.2 + k * 0.1, h * 0.3, 0.1, 0.05); g.fillStyle = k % 2 ? '#fff' : C.ink; g.fillRect(w * 0.2 + k * 0.1, h * 0.3 + 0.05, 0.1, 0.05) }
    },
    'v+': (g, w, h) => {
      for (const x of [0.05, w - 0.19]) rr(g, x, h * 0.24, 0.14, 0.07, 0.02, front ? '#FFFFFF' : '#8E5A54')
      rr(g, w / 2 - 0.14, h * 0.5, 0.28, 0.07, 0.01, C.pale)
    },
  })
  const v = front ? 0.36 : 0.58
  m.box(0.15, v, 0.38, 0.7, 1.06, 0.22, GLASS, { 'u+': (g, w, h) => { g.fillStyle = color; for (const x of [0, w / 2 - 0.03, w - 0.06]) g.fillRect(x, 0, 0.06, h) } })
  m.box(0.13, v - 0.02, 0.6, 0.74, 1.1, 0.05, color)
  if (taxi) m.box(0.32, v + 0.42, 0.65, 0.36, 0.16, 0.12, C.ink, { 'v+': (g, w, h) => rr(g, 0.04, 0.03, w - 0.08, h - 0.06, 0.01, '#FFF3C4') })
  return m
}

/** Autobus u zastávky, stojí zádí k divákovi. */
export function busModel(): Model {
  const m = new Model(0, 0, 1.2, 4.2)
  m.box(0.14, 0.14, 0, 0.94, 3.9, 0.14, C.ink)
  m.box(0.08, 0.04, 0.14, 1.06, 4.1, 1.16, '#E9ECEB', {
    'u+': (g, w, h, dir) => {
      windows(6, 0.14, 0.4)(g, w, h, dir)
      wheels(g, h, [0.62, w - 0.8], 0.19)
      g.fillStyle = C.metal
      g.fillRect(0, h * 0.68, w, 0.07)
      // Dveře k chodníku.
      for (const x of [1.05, 2.7]) { rr(g, x, h * 0.12, 0.5, h * 0.84, 0.03, C.dark); rr(g, x + 0.05, h * 0.17, 0.18, h * 0.7, 0.02, GLASS); rr(g, x + 0.27, h * 0.17, 0.18, h * 0.7, 0.02, GLASS) }
    },
    'v+': (g, w, h) => {
      rr(g, 0.12, h * 0.12, w - 0.24, h * 0.36, 0.04, GLASS)
      for (const x of [0.06, w - 0.2]) rr(g, x, h * 0.72, 0.14, 0.1, 0.02, '#8E5A54')
      rr(g, w / 2 - 0.16, h * 0.76, 0.32, 0.08, 0.01, C.light)
    },
  })
  m.box(0.1, 0.06, 1.3, 1.02, 4.06, 0.05, C.pale)
  for (const v of [0.9, 2.5]) m.box(0.32, v, 1.35, 0.56, 0.7, 0.08, C.light)
  return m
}

/** Přístřešek zastávky s lavičkou. Otevřený je k silnici. */
export function shelterModel(): Model {
  const m = new Model(0, 0, 0.8, 2.4)
  for (const v of [0.04, 2.3]) for (const u of [0.04, 0.7]) m.box(u, v, 0, 0.06, 0.06, 1.2, C.dark)
  m.box(0.71, 0.12, 0.12, 0.03, 2.16, 0.9, '#C6DDE4')
  m.box(0.42, 0.4, 0.26, 0.24, 1.6, 0.05, C.metal)
  for (const v of [0.5, 1.8]) m.box(0.5, v, 0, 0.06, 0.06, 0.26, C.dark)
  m.box(-0.06, -0.04, 1.2, 0.92, 2.48, 0.07, C.dark)
  m.sprite(0.1, 2.44, 0, 0.08, 1.8, (g) => iconSign(g, 'bus', 50))
  return m
}

export function taxiSignModel(): Model {
  return new Model(0, 0, 1, 1).sprite(0.5, 0.5, 0, 0.08, 1.8, (g) => iconSign(g, 'taxi', 46))
}

/** Pouliční lampa mezi pruhem pro zastavení a chodníkem. */
export function lampModel(): Model {
  const m = new Model(0, 0, 1, 1)
  m.box(0.45, 0.45, 0, 0.1, 0.1, 0.1, C.dark)
  m.box(0.475, 0.475, 0.1, 0.05, 0.05, 1.75, C.dark)
  m.box(-0.05, 0.45, 1.85, 0.58, 0.1, 0.06, C.dark)
  return m
}
