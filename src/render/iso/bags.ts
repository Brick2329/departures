import type { Airline } from '../../data/airlines.ts'
import { C, Model, shade, type G } from './iso.ts'
import { rr } from './marks.ts'

export type HandBag = 'backpack' | 'handbag' | 'briefcase' | 'trolley'
export const HAND_BAGS: HandBag[] = ['backpack', 'handbag', 'briefcase', 'trolley']
export const BAG_NAMES: Record<HandBag, string> = { backpack: 'Batoh', handbag: 'Kabelka', briefcase: 'Kufřík', trolley: 'Příruční kufr' }
export const VARIANTS = 3

const LEATHER = ['#6B4A35', '#3E4654', '#8C7A5E']
const CLOTH = ['#5A6472', '#3D4A42', '#7D7468']

/** Příruční zavazadlo zepředu, počátek uprostřed dole. Barva je přirozená, společnost poznáš podle barevného pruhu. */
export function handBag(g: G, type: HandBag, variant: number, a: Airline): void {
  const base = (type === 'backpack' || type === 'trolley' ? CLOTH : LEATHER)[variant]
  const side = shade(base, 0.76)
  g.lineCap = 'round'
  if (type === 'backpack') {
    const [w, h, r] = [[11, 13, 5], [10, 14, 2.5], [12, 12, 4]][variant]
    g.strokeStyle = side
    g.lineWidth = 1.4
    g.beginPath(); g.arc(0, -h, 2, Math.PI, 0); g.stroke()
    rr(g, -w / 2 + 2, -h, w, h, r, side)
    rr(g, -w / 2, -h, w, h, r, base)
    if (variant === 0) rr(g, -w / 2 + 2, -6, w - 4, 4.5, 1.5, side)
    if (variant === 1) rr(g, -w / 2, -h, w, 5, 2.5, side)
    if (variant === 2) { rr(g, -w / 2 + 1.5, -5, 3.6, 4, 1, side); rr(g, w / 2 - 5.1, -5, 3.6, 4, 1, side) }
    rr(g, -w / 2, -9, w, 3.4, 0, a.color)
  } else if (type === 'handbag') {
    g.strokeStyle = side
    g.lineWidth = 1.3
    g.beginPath(); g.ellipse(0, -7, 3.2, 4.4, 0, Math.PI, 0); g.stroke()
    const [w, h] = [[10, 7], [8, 8], [11, 6]][variant]
    if (variant === 1) rr(g, -w / 2, -h, w, h, 3.5, base)
    else {
      g.beginPath()
      g.moveTo(-w / 2 + 1.4, -h); g.lineTo(w / 2 - 1.4, -h); g.lineTo(w / 2, 0); g.lineTo(-w / 2, 0)
      g.fillStyle = base; g.fill()
    }
    rr(g, -w / 2 + 0.6, -h, w - 1.2, 2.8, 0.8, a.color)
  } else if (type === 'briefcase') {
    const [w, h, r] = [[13, 8, 1.2], [12, 9, 2.4], [14, 7, 1]][variant]
    g.strokeStyle = side
    g.lineWidth = 1.4
    g.strokeRect(-2.4, -h - 1.8, 4.8, 2.4)
    rr(g, -w / 2 + 1.8, -h, w, h, r, side)
    rr(g, -w / 2, -h, w, h, r, base)
    rr(g, -w / 2, -h + 2, w, 2.8, 0, a.color)
  } else {
    const [w, h, r] = [[9, 13, 2], [10, 12, 3.4], [9, 14, 1]][variant]
    g.strokeStyle = C.dark
    g.lineWidth = 1
    g.strokeRect(-2, -h - 5, 4, 6)
    rr(g, -w / 2 + 2, -h, w, h - 1, r, side)
    rr(g, -w / 2, -h, w, h - 1, r, base)
    if (variant === 0) for (const x of [-2.2, 0, 2.2]) rr(g, x - 0.4, -h + 1.5, 0.8, h - 4, 0, side)
    if (variant === 1) rr(g, -w / 2 + 1.5, -6, w - 3, 3.6, 1, side)
    rr(g, -w / 2, -h + 2.4, w, 3.2, 0, a.color)
    rr(g, -w / 2 + 0.8, -1.4, 2, 1.6, 0.8, C.ink)
    rr(g, w / 2 - 2.8, -1.4, 2, 1.6, 0.8, C.ink)
  }
}

/** Odbavený kufr, který člověk veze. Celý v barvě společnosti. */
export function suitcase(g: G, variant: number, a: Airline): void {
  const side = shade(a.color, 0.74)
  const [w, h, r] = [[14, 18, 3], [15, 16, 5.5], [13, 20, 1.6]][variant]
  g.strokeStyle = C.dark
  g.lineWidth = 1.2
  g.strokeRect(-2.6, -h - 5, 5.2, 6)
  rr(g, -w / 2 + 3, -h, w, h - 1.4, r, side)
  rr(g, -w / 2, -h, w, h - 1.4, r, a.color)
  if (variant === 0) for (const y of [-h + 3, -4.4]) rr(g, -w / 2 + 1.5, y, w - 3, 0.9, 0.4, side)
  if (variant === 1) for (const x of [-w / 2 + 2.4, w / 2 - 3.6]) rr(g, x, -h, 1.4, h - 1.4, 0, side)
  if (variant === 2) for (const [x, y] of [[-w / 2, -h], [w / 2 - 3, -h], [-w / 2, -4.4], [w / 2 - 3, -4.4]]) rr(g, x, y, 3, 3, 0.8, side)
  rr(g, -w / 2 + 1.4, -1.8, 2.6, 2, 1, C.ink)
  rr(g, w / 2 - 4, -1.8, 2.6, 2, 1, C.ink)
}

/** Kufr na pásu, stojí na delší hraně. `x`, `y` je jeho střed. */
export function beltSuitcase(x: number, y: number, z: number, rot: number, variant: number, a: Airline): Model {
  const [l, w, h] = [[0.56, 0.24, 0.42], [0.6, 0.3, 0.36], [0.5, 0.26, 0.5]][variant]
  const m = new Model(x - 0.5, y - 0.5, 1, 1, rot)
  const trim = shade(a.color, 0.66)
  const side = (g: G, fw: number, fh: number) => {
    if (variant === 0) { rr(g, 0, fh * 0.12, fw, 0.03, 0, trim); rr(g, 0, fh * 0.84, fw, 0.03, 0, trim) }
    if (variant === 1) { rr(g, fw * 0.16, 0, 0.05, fh, 0, trim); rr(g, fw * 0.76, 0, 0.05, fh, 0, trim) }
    if (variant === 2) for (const [cx, cy] of [[0, 0], [fw - 0.09, 0], [0, fh - 0.09], [fw - 0.09, fh - 0.09]]) rr(g, cx, cy, 0.09, 0.09, 0, trim)
  }
  m.box(0.5 - l / 2, 0.5 - w / 2, z, l, w, h, a.color, { 'v+': side, 'v-': side })
  m.box(0.42, 0.47, z + h, 0.16, 0.06, 0.05, C.dark)
  return m.solid()
}

/** Box na pásu s věcmi cestujícího. Bez zavazadla je prázdný a nepatří nikomu. */
export function tray(x: number, y: number, z: number, rot: number, content: { type: HandBag | 'things'; variant: number; airline: Airline } | null): Model {
  const m = new Model(x - 0.5, y - 0.5, 1, 1, rot)
  const band = content ? (g: G, w: number, h: number) => rr(g, 0, h * 0.35, w, h * 0.65, 0, content.airline.color) : () => {}
  m.box(0.17, 0.24, z, 0.66, 0.52, 0.12, C.tray, {
    'u+': band, 'u-': band, 'v+': band, 'v-': band,
    top: (g, w, h) => rr(g, 0.05, 0.05, w - 0.1, h - 0.1, 0.04, '#AEB6BE'),
  })
  if (!content) return m
  const { type, variant, airline } = content
  m.sprite(0.5, 0.5, z + 0.12, 0.3, 0.4, (g) => {
    g.translate(0, 4)
    if (type !== 'things') { g.scale(0.94, 0.94); handBag(g, type, variant, airline); return }
    // Složená bunda a notebook.
    rr(g, -11, -5, 14, 6, 2.4, CLOTH[variant])
    rr(g, -11, -5, 14, 3.2, 1, airline.color)
    g.beginPath(); g.moveTo(0, -1); g.lineTo(7, -4.5); g.lineTo(13, -1.5); g.lineTo(6, 2)
    g.fillStyle = C.dark; g.fill()
  })
  return m.solid()
}

export function trayStack(m: Model, u: number, v: number, z: number, count: number): void {
  for (let i = 0; i < count; i++) m.box(u - 0.29, v - 0.22, z + i * 0.055, 0.58, 0.44, 0.045, i % 2 ? '#CDD3D8' : C.tray)
}
