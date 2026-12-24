import type { Kind } from '../../data/objects.ts'
import { C, type Decal, type G, type Model } from './iso.ts'
import { iconSign, rr, type Icon } from './marks.ts'
import { dirOf, staff, type Options } from './objects.ts'

/** Tlumené barvy zboží, aby nepřebily barvy společností. */
const GOODS = ['#C9B79C', '#A7B7A3', '#C7A79B', '#9FB0BC', '#D8CDB4', '#B3A5B5']

interface ShopLook {
  name: string
  sign: string
  icon: Icon
  floor: string
  wall: string
}

/** Podoby obchodu. Nový dostane tu, které je na letišti nejméně. */
export const SHOP_LOOKS: ShopLook[] = [
  { name: 'Novinky', sign: 'NOVINKY', icon: 'news', floor: '#D3D9DD', wall: '#B4BDC6' },
  { name: 'Kavárna', sign: 'KAVÁRNA', icon: 'cup', floor: '#CDBFA9', wall: '#8C7F72' },
  { name: 'Duty free', sign: 'DUTY FREE', icon: 'gift', floor: '#E9E8E3', wall: '#D9D6CC' },
  { name: 'Móda', sign: 'MÓDA', icon: 'hanger', floor: '#D8D2C6', wall: '#C7B8AC' },
]
export const shopName = (kind: Kind, look: number): string | null => (kind === 'shop' ? SHOP_LOOKS[look % SHOP_LOOKS.length].name : null)

/** Text na čelní desce, písmo se kreslí v bodech, ne v polích. */
const lettering = (text: string, ink: string): Decal => (g, w, h) => {
  g.save()
  g.translate(w / 2, h / 2 + 0.01)
  g.scale(1 / 32, 1 / 32)
  g.fillStyle = ink
  g.font = '700 7px "Space Grotesk Variable", sans-serif'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText(text, 0, 0)
  g.restore()
}

/** Zboží v řadách, každý kus nakreslí `item` do svého obdélníku. */
const rows = (count: number, step: number, item: (g: G, x: number, y: number, w: number, h: number, k: number) => void): Decal => (g, w, h) => {
  const rh = (h - 0.08) / count
  for (let r = 0; r < count; r++) {
    let k = r * 2
    for (let x = 0.07; x < w - step; x += step) item(g, x, 0.05 + r * rh, step * 0.78, rh - 0.05, k++)
    g.fillStyle = C.metal
    g.fillRect(0.04, 0.05 + (r + 1) * rh - 0.04, w - 0.08, 0.025)
  }
}

/** Obchod bez dveří: vzadu regály a pokladna, vpředu volná podlaha, kam lidé vejdou. */
export function shop(m: Model, o: Options): void {
  const n = (o.variant ?? 0) % SHOP_LOOKS.length
  const look = SHOP_LOOKS[n]
  m.box(0, 0, 0, 2, 2, 0.03, look.floor, { top: (g, w, h) => {
    g.fillStyle = 'rgb(28 36 48 / 0.07)'
    if (n === 1) for (let y = 0.2; y < h; y += 0.2) g.fillRect(0, y, w, 0.02)
    else if (n === 2) for (let x = 0; x < 4; x++) for (let y = x % 2; y < 4; y += 2) g.fillRect(x / 2, y / 2, 0.5, 0.5)
    // Práh ukazuje, kudy se vchází.
    g.fillStyle = C.metal
    g.fillRect(0, h - 0.06, w, 0.06)
  } })

  const back: Decal = n === 1 ? menu : n === 3 ? clothes : rows(3, n === 0 ? 0.2 : 0.15, n === 0 ? cover : bottle)
  // Zezadu je vidět jen hladká stěna se značkou obchodu.
  m.box(0.02, 0.02, 0.03, 1.96, 0.1, 1.2, look.wall, { 'v+': back })
  m.box(0, 0, 1.23, 2, 0.16, 0.3, C.ink, { 'v+': lettering(look.sign, '#fff'), 'v-': lettering(look.sign, '#fff') })
  for (const u of [0.02, 1.92]) m.box(u, 0.12, 0.03, 0.06, 0.84, 0.5, look.wall)

  if (n === 0) {
    m.box(0.16, 0.5, 0.03, 0.72, 0.34, 0.36, C.light, { 'v+': rows(1, 0.17, cover) })
    ;[0, 1, 2].forEach((k) => m.box(0.2 + k * 0.23, 0.55, 0.39, 0.18, 0.24, 0.05 + (k % 2) * 0.05, k % 2 ? '#E6E2D6' : '#D5D9DC'))
  } else if (n === 1) {
    // Kávovar a prosklená vitrína se zákusky.
    m.box(0.2, 0.5, 0.03, 0.85, 0.4, 0.42, '#75695E')
    m.box(0.2, 0.5, 0.45, 0.85, 0.4, 0.22, '#C6DDE4', { 'v+': (g, w, h) => { for (let x = 0.08, k = 0; x < w - 0.12; x += 0.17, k++) rr(g, x, h - 0.11, 0.12, 0.08, 0.03, ['#B9824F', '#D9C08A', '#9A6A4A'][k % 3]) } })
    m.box(0.2, 0.5, 0.67, 0.85, 0.4, 0.03, C.pale)
  } else if (n === 2) {
    m.box(0.16, 0.48, 0.03, 0.74, 0.4, 0.26, C.pale)
    m.box(0.26, 0.54, 0.29, 0.54, 0.28, 0.16, '#D9C08A')
    m.box(0.36, 0.6, 0.45, 0.34, 0.16, 0.14, '#C98A6B')
  } else {
    // Stojan s oblečením a stolek se složenými svetry.
    m.box(0.16, 0.5, 0.03, 0.72, 0.36, 0.34, '#B79F86')
    ;[0, 1, 2].forEach((k) => m.box(0.21 + k * 0.22, 0.56, 0.37, 0.17, 0.24, 0.08 + ((k + 1) % 2) * 0.06, GOODS[k * 2 % GOODS.length]))
  }
  if ((o.level ?? 0) >= 1) m.box(0.94, 0.16, 0.03, 0.16, 0.3, 1.0, C.pale, { 'v+': rows(4, 0.11, bottle), 'u-': rows(4, 0.13, bottle) })

  staff(m, o, 'agent', 1.52, 0.36, 0.03, 0.12, 1.35, { dir: dirOf(m, 'v+'), work: o.work })
  m.box(1.18, 0.66, 0.03, 0.72, 0.24, 0.52, n === 1 ? '#75695E' : C.light)
  m.box(1.15, 0.63, 0.55, 0.78, 0.3, 0.04, C.pale)
  m.box(1.24, 0.7, 0.59, 0.2, 0.14, 0.16, C.dark, { 'v+': (g, w, h) => rr(g, 0.03, 0.03, w - 0.06, h - 0.06, 0.02, o.active ? C.scan : '#7FB3A0') })
  if (n === 1) m.box(1.62, 0.68, 0.59, 0.24, 0.18, 0.26, C.metal, { 'v+': (g, w, h) => rr(g, 0.05, 0.05, w - 0.1, h * 0.4, 0.02, C.ink) })
  m.sprite(0.05, 0.96, 0.53, 0.06, 1, (g) => iconSign(g, look.icon, 22, 12))
}

const cover = (g: G, x: number, y: number, w: number, h: number, k: number): void => {
  rr(g, x, y, w, h, 0.01, k % 3 === 1 ? '#EDEAE2' : GOODS[(k * 5) % GOODS.length])
  g.fillStyle = k % 3 === 1 ? '#7A828D' : '#F3F1EA'
  g.fillRect(x + w * 0.15, y + h * 0.14, w * 0.7, h * 0.14)
}

const bottle = (g: G, x: number, y: number, w: number, h: number, k: number): void => {
  const tall = h * (0.62 + ((k * 7) % 4) * 0.1)
  const color = GOODS[(k * 3 + 1) % GOODS.length]
  rr(g, x, y + h - tall * 0.7, w, tall * 0.7, 0.015, color)
  rr(g, x + w * 0.32, y + h - tall, w * 0.36, tall * 0.4, 0.01, color)
}

/** Tabule s nabídkou nápojů. */
const menu: Decal = (g, w, h) => {
  for (let k = 0; k < 3; k++) {
    const x = 0.12 + k * ((w - 0.16) / 3)
    rr(g, x, 0.1, (w - 0.36) / 3, h * 0.42, 0.02, C.ink)
    for (let r = 0; r < 4; r++) rr(g, x + 0.06, 0.17 + r * 0.09, (w - 0.36) / 3 - (r % 2 ? 0.24 : 0.14), 0.03, 0.01, '#D9C08A')
  }
}

/** Ramínka s oblečením na tyči. */
const clothes: Decal = (g, w, h) => {
  g.fillStyle = C.dark
  g.fillRect(0.08, 0.2, w - 0.16, 0.03)
  for (let x = 0.14, k = 0; x < w - 0.22; x += 0.2, k++) {
    const long = h * (k % 3 === 1 ? 0.62 : 0.46)
    g.beginPath()
    g.moveTo(x + 0.08, 0.22); g.lineTo(x + 0.17, 0.32); g.lineTo(x + 0.15, 0.24 + long); g.lineTo(x + 0.01, 0.24 + long); g.lineTo(x - 0.01, 0.32)
    g.closePath()
    g.fillStyle = GOODS[(k * 5 + 3) % GOODS.length]
    g.fill()
  }
}
