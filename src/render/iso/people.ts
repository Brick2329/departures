import type { Airline } from '../../data/airlines.ts'
import { handBag, suitcase, type HandBag } from './bags.ts'
import { C, shade, type G } from './iso.ts'
import { bubble, rr } from './marks.ts'

/** Barva části oblečení, `brand` je barva společnosti. */
type Tone = string

export interface Look {
  name: string
  skin: string
  hair: 'short' | 'long' | 'bun' | 'bald' | 'curly' | 'cap' | 'scarf' | 'bob' | 'officer'
  hairColor: string
  beard?: boolean
  glasses?: boolean
  /** Svrchní díl a jeho délka: bunda končí v pase, kabát pod koleny. */
  top: Tone
  cut: 'jacket' | 'coat' | 'dress' | 'sweater'
  /** Co je vidět pod rozepnutým kabátem nebo bundou. */
  shirt?: Tone
  /** Vodorovný pruh přes hrudník a záda. */
  band?: Tone
  scarf?: Tone
  legs: Tone
  bottom: 'trousers' | 'shorts' | 'skirt'
  /** Sukně po kotníky. */
  long?: boolean
  shoes: string
  height: number
  width: number
  bag: HandBag
  variant: number
}

const B = 'brand'

export const LOOKS: Look[] = [
  { name: 'Bunda a džíny', skin: '#E8B894', hair: 'short', hairColor: '#5A3A22', top: B, cut: 'jacket', shirt: '#EDEAE2', legs: '#46536B', bottom: 'trousers', shoes: '#2B2F38', height: 1, width: 1, bag: 'backpack', variant: 0 },
  { name: 'Kabát a šála', skin: '#F0CBAA', hair: 'long', hairColor: '#3A2418', top: '#C2A680', cut: 'coat', band: B, scarf: B, legs: '#3B3F4A', bottom: 'trousers', shoes: '#4A3528', height: 0.98, width: 0.94, bag: 'handbag', variant: 0 },
  { name: 'Oblek a vesta', skin: '#E3B18C', hair: 'bald', hairColor: '#A9A9A6', beard: true, glasses: true, top: '#5D6470', cut: 'jacket', shirt: B, band: B, legs: '#4B515C', bottom: 'trousers', shoes: '#22252C', height: 1.02, width: 1.08, bag: 'briefcase', variant: 0 },
  { name: 'Kšiltovka a mikina', skin: '#C98F66', hair: 'cap', hairColor: '#2B211C', top: '#8B929C', cut: 'sweater', band: B, legs: '#33415A', bottom: 'trousers', shoes: '#9AA3AE', height: 0.98, width: 1, bag: 'backpack', variant: 1 },
  { name: 'Šaty a drdol', skin: '#8A5A3C', hair: 'bun', hairColor: '#1F1815', top: B, cut: 'dress', legs: '#8A5A3C', bottom: 'skirt', shoes: '#2B2F38', height: 0.97, width: 0.92, bag: 'handbag', variant: 1 },
  { name: 'Polokošile a kraťasy', skin: '#EDBE9B', hair: 'short', hairColor: '#B5622C', beard: true, top: B, cut: 'sweater', legs: '#A8936B', bottom: 'shorts', shoes: '#6B5440', height: 1.03, width: 1.2, bag: 'trolley', variant: 0 },
  { name: 'Svetr a sukně', skin: '#6E452E', hair: 'curly', hairColor: '#241A16', top: B, cut: 'sweater', legs: '#4B515C', bottom: 'skirt', shoes: '#4A3528', height: 0.98, width: 0.98, bag: 'handbag', variant: 2 },
  { name: 'Šátek a dlouhý kabát', skin: '#D9A57E', hair: 'scarf', hairColor: B, top: '#6F7A72', cut: 'coat', band: B, legs: '#4F5852', bottom: 'skirt', long: true, shoes: '#2B2F38', height: 0.97, width: 0.98, bag: 'trolley', variant: 1 },
  { name: 'Plášť s pruhem', skin: '#F0CBAA', hair: 'short', hairColor: '#1F1C1E', glasses: true, top: '#59614F', cut: 'coat', shirt: '#EDEAE2', band: B, scarf: B, legs: '#33373F', bottom: 'trousers', shoes: '#22252C', height: 1.08, width: 0.92, bag: 'briefcase', variant: 1 },
  { name: 'Mikina a sluchátka', skin: '#E8B894', hair: 'bob', hairColor: '#D0A24C', top: B, cut: 'sweater', legs: '#2F333C', bottom: 'trousers', shoes: '#9AA3AE', height: 0.93, width: 0.92, bag: 'backpack', variant: 2 },
  { name: 'Kardigan a dlouhá sukně', skin: '#EBC3A3', hair: 'bun', hairColor: '#D8D8D4', glasses: true, top: B, cut: 'jacket', shirt: '#D9D3C6', legs: '#776C66', bottom: 'skirt', long: true, shoes: '#4A3528', height: 0.92, width: 1.04, bag: 'trolley', variant: 2 },
  { name: 'Sako a světlé kalhoty', skin: '#5B3826', hair: 'bald', hairColor: '#5B3826', top: B, cut: 'jacket', shirt: '#F3F5F1', legs: '#B9AE98', bottom: 'trousers', shoes: '#6B4A35', height: 1.05, width: 1.06, bag: 'briefcase', variant: 2 },
]

/** Šedá uniforma celého personálu. Tak ho nikdo nesplete s cestujícím žádné společnosti. */
const UNIFORM = { top: '#8E97A2', shirt: '#F3F5F1', legs: '#4C5666', shoes: '#1C2430', bag: 'handbag', variant: 0 } as const

export const STAFF: Record<'agent' | 'guard' | 'operator' | 'porter' | 'loader', Look> = {
  agent: { ...UNIFORM, name: 'Přepážka a gate', skin: '#EDBE9B', hair: 'bun', hairColor: '#5A3A22', cut: 'jacket', bottom: 'skirt', height: 0.98, width: 0.94 },
  guard: { ...UNIFORM, name: 'Rám, ruční detektor', skin: '#C98F66', hair: 'officer', hairColor: '#2B211C', cut: 'jacket', bottom: 'trousers', height: 1.04, width: 1.1 },
  operator: { ...UNIFORM, name: 'Obsluha rentgenu', skin: '#E3B18C', hair: 'short', hairColor: '#3A2418', cut: 'jacket', glasses: true, bottom: 'trousers', height: 1, width: 1 },
  porter: { ...UNIFORM, name: 'Nosič boxů', skin: '#8A5A3C', hair: 'short', hairColor: '#1F1815', cut: 'jacket', bottom: 'trousers', height: 1, width: 1.06 },
  loader: { ...UNIFORM, name: 'Nakládka', skin: '#E8B894', hair: 'cap', hairColor: '#4C5666', cut: 'jacket', bottom: 'trousers', height: 1, width: 1.12 },
}

export interface Pose {
  /** Směr na mapě: 0 vpravo dolů, 1 vlevo dolů, 2 vlevo nahoru, 3 vpravo nahoru. */
  dir: number
  /** Krok 0–3 při chůzi, -1 = stojí. */
  step?: number
  hand?: boolean
  bag?: boolean
  bagVariant?: number
  mood?: 'stuck' | 'trays'
  /** Kolik boxů nese nosič. */
  trays?: number
  /** Sedí, počátek je na zemi pod sedákem. */
  sit?: boolean
  /** Kontroluje doklady: 0–1 čte pas, 2–3 píše. */
  work?: number
  /** Drží ruční detektor. 0 = u těla, 1 = zvednutý ke kontrolovanému. */
  wand?: number
  /** Stojí v rámu s rozpaženýma rukama. */
  spread?: boolean
}

/** Kolik pod dlaní leží spodek kufříku, podle tvaru. */
const GRIP = [9, 10, 8]
/** Výška kufru po madlo, podle tvaru. */
const TROLLEY_TOP = [15, 14, 16]
const SUITCASE_TOP = [20, 18, 22]

export const SWING = [0, 1, 0, -1]

/** Nakreslí postavu, počátek je mezi chodidly. Vysoká je zhruba 42 px. */
export function person(g: G, look: Look, a: Airline, pose: Pose): void {
  const { dir, step = -1 } = pose
  const mirror = dir === 1 || dir === 2
  const back = dir > 1
  const tone = (t: Tone) => (t === B ? a.color : t)
  const swing = step < 0 ? 0 : SWING[step % 4]
  const bob = step < 0 ? 0 : step % 2 ? 0 : -0.8
  const w = look.width
  // Bližší ruka je vlevo při pohledu zepředu a vpravo při pohledu zezadu.
  const near = back ? 1 : -1

  g.save()
  if (mirror) g.scale(-1, 1)
  g.scale(look.height, look.height)
  g.lineCap = g.lineJoin = 'round'

  const trolley = () => {
    if (!pose.hand || look.bag !== 'trolley') return
    g.save()
    g.translate(-13, back ? 5 : -4)
    handBag(g, 'trolley', look.variant, a)
    g.restore()
  }
  const checked = () => {
    if (!pose.bag) return
    g.save()
    g.translate(13.5, back ? -5 : 5)
    suitcase(g, pose.bagVariant ?? look.variant, a)
    g.restore()
  }
  if (back) checked()
  else trolley()

  // Nohy
  const hip = -14
  const legs = tone(look.legs)
  if (pose.sit) {
    // Trup klesne na sedák, stehna míří dopředu a bérce dolů.
    const f = back ? -1 : 1
    for (const side of [-near, near]) {
      const x = side * 2.5 * w
      const bare = look.bottom === 'shorts' || (look.bottom === 'skirt' && !look.long)
      g.strokeStyle = shade(bare ? look.skin : legs, side === near ? 1 : 0.82)
      g.lineWidth = bare ? 3.2 : 4.4 * w
      g.beginPath(); g.moveTo(x + 6.5, -8 + 3 * f); g.lineTo(x + 6.5, -1 + 3 * f); g.stroke()
      g.strokeStyle = shade(look.cut === 'dress' ? tone(look.top) : legs, side === near ? 1 : 0.82)
      g.lineWidth = 5 * w
      g.beginPath(); g.moveTo(x, -8.5); g.lineTo(x + 6.5, -8.5 + 3 * f); g.stroke()
      g.strokeStyle = look.shoes
      g.lineWidth = 3.2
      g.beginPath(); g.moveTo(x + 6.2, 3 * f); g.lineTo(x + 8.6, 3 * f + f * 0.7); g.stroke()
    }
    g.translate(0, 5)
  }
  const leg = (side: number, s: number, dark: boolean) => {
    const fx = side * 2.7 * w + s * 4
    const fy = s * (back ? -1.6 : 1.6) - 1 - (s > 0 ? 0 : Math.abs(s) * 0.8)
    const bare = look.bottom !== 'trousers'
    g.strokeStyle = shade(bare ? look.skin : legs, dark ? 0.8 : 1)
    g.lineWidth = bare ? 3.2 : 4.6 * w
    g.beginPath(); g.moveTo(side * 2.5 * w, hip); g.lineTo(fx, fy - 1.4); g.stroke()
    if (look.bottom === 'shorts') {
      g.strokeStyle = shade(legs, dark ? 0.82 : 1)
      g.lineWidth = 5.4 * w
      g.beginPath(); g.moveTo(side * 2.5 * w, hip); g.lineTo(side * 2.6 * w + s * 1.6, hip + 5); g.stroke()
    }
    g.strokeStyle = look.shoes
    g.lineWidth = 3.4
    g.beginPath(); g.moveTo(fx - 0.6, fy); g.lineTo(fx + 1.8, fy + (back ? -0.7 : 0.7)); g.stroke()
  }
  if (!pose.sit) {
    leg(-near, -swing, true)
    leg(near, swing, false)
  }

  g.translate(0, bob)
  if (look.bottom === 'skirt' && look.cut !== 'dress' && !pose.sit) {
    const long = look.long
    const y = long ? -2.6 : -8
    trapezoid(g, 5 * w, hip - 2, (long ? 6.6 : 6) * w, y, legs)
  }

  // Trup
  const top = tone(look.top)
  const hem = pose.sit ? -12 : look.cut === 'coat' ? -6 : look.cut === 'dress' ? -8 : -12.5
  const spread = look.cut === 'coat' ? 7 : look.cut === 'dress' ? 7.4 : 5.9
  const arm = (side: number, s: number, dark: boolean) => {
    const carrying = pose.trays !== undefined && pose.trays > 0
    const hx = carrying ? side * 5 * w + (back ? 2 : 3) : side * 7.4 * w + s * 3
    const hy = carrying ? -17 : -14.5 + Math.abs(s) * -0.6
    const holds = side === near && !pose.sit && pose.hand && (look.bag === 'briefcase' || look.bag === 'handbag')
    if (holds && look.bag === 'briefcase') {
      // Držadlo je přesně v dlani, kufřík se houpe s rukou.
      g.save()
      g.translate(hx, hy + 1.2 + GRIP[look.variant])
      handBag(g, 'briefcase', look.variant, a)
      g.restore()
    }
    g.strokeStyle = shade(top, dark ? 0.74 : 0.88)
    g.lineWidth = 3.8
    if (pose.spread) {
      // Ruce do stran, na obrazovce tedy šikmo podle toho, kudy vede rám.
      const lean = (side < 0 ? 1 : -1) * (back ? -1 : 1) * 3.4
      const [x, y] = [side * 14.5, -24 + lean]
      g.beginPath(); g.moveTo(side * 5.4 * w, -24.6); g.lineTo(x, y); g.stroke()
      g.fillStyle = look.skin
      g.beginPath(); g.arc(x + side * 1.4, y + lean * 0.1, 1.8, 0, 7); g.fill()
      return
    }
    if (pose.wand !== undefined && side === near) {
      // Paže s plochým detektorem na rukojeti.
      const [x, y] = [side * 5.6 * w + 4 + pose.wand * 7, -15 - pose.wand * 6]
      g.beginPath(); g.moveTo(side * 5.6 * w, -24.4); g.lineTo(x, y); g.stroke()
      g.save()
      g.translate(x, y)
      g.rotate(-0.5 + pose.wand * 0.35)
      rr(g, -1, -1.2, 7, 2.4, 1, C.ink)
      rr(g, 5, -3, 10, 6, 2.2, C.ink)
      rr(g, 6.6, -1.5, 6.8, 3, 1.4, pose.wand > 0 ? C.scan : '#D3D8DC')
      g.restore()
      g.fillStyle = look.skin
      g.beginPath(); g.arc(x, y, 1.8, 0, 7); g.fill()
      return
    }
    const pulls = side < 0 ? pose.hand && look.bag === 'trolley' : pose.bag
    if (pulls && !pose.sit) {
      // Kufr táhne za madlo, tahle ruka se při chůzi nehoupe.
      const x = side < 0 ? -12.6 : 13
      const y = side < 0 ? (back ? 5 : -4) - TROLLEY_TOP[look.variant] : (back ? -5 : 5) - SUITCASE_TOP[pose.bagVariant ?? look.variant]
      g.beginPath(); g.moveTo(side * 5.6 * w, -24.4); g.lineTo(x, y - bob); g.stroke()
      g.fillStyle = look.skin
      g.beginPath(); g.arc(x, y - bob, 1.7, 0, 7); g.fill()
      return
    }
    if (pose.work !== undefined && !back) {
      const reads = pose.work < 2
      const [x, y] = side === near
        ? (reads ? [5.2, -19.5 - pose.work * 1.2] : [6.4, -15.4])
        : (reads ? [8.6, -18.5 - pose.work * 1.2] : [9.4, pose.work === 2 ? -17 : -14.8])
      if (reads && side === near) {
        // Otevřený pas v rukou.
        g.save(); g.translate(x + 2, y - 2.6); g.rotate(-0.14)
        rr(g, -3.6, -3, 7.2, 6, 0.8, C.dark); rr(g, -3, -2.5, 6, 5, 0.5, C.pale); rr(g, -2.4, -1.8, 2, 2.4, 0.3, C.metal)
        g.restore()
        g.strokeStyle = shade(top, 0.88); g.lineWidth = 3.8
      }
      g.beginPath(); g.moveTo(side * 5.6 * w, -24.4); g.lineTo(side * 5 * w + 2, -18.6); g.lineTo(x, y); g.stroke()
      g.fillStyle = look.skin
      g.beginPath(); g.arc(x, y, 1.7, 0, 7); g.fill()
      return
    }
    if (pose.work !== undefined) {
      // Zezadu je vidět jen pohyb loktů.
      const lift = pose.work % 2 ? 1.6 : 0
      g.beginPath(); g.moveTo(side * 5.6 * w, -24.4); g.lineTo(side * 7.6 * w, -18.4 - (side === near ? lift : 0)); g.lineTo(side * 4.6 * w, -16.6 - lift); g.stroke()
      return
    }
    if (pose.sit) { g.beginPath(); g.moveTo(side * 5.6 * w, -24.4); g.lineTo(side * 4.4 * w + 4.5, -15 + (back ? -1.4 : 1.4)); g.stroke(); return }
    g.beginPath(); g.moveTo(side * 5.6 * w, -24.4); g.lineTo(hx, hy); g.stroke()
    g.fillStyle = look.skin
    g.beginPath(); g.arc(hx, hy + 1.2, 1.7, 0, 7); g.fill()
  }
  arm(-near, swing, true)
  if (!back && pose.hand && look.bag === 'backpack') {
    // Batoh je zepředu vidět jen za ramenem.
    g.save(); g.translate(-5.2 * w, -13.4); handBag(g, 'backpack', look.variant, a); g.restore()
  }
  trapezoid(g, 5.9 * w, -27, spread * w, hem, top)
  if (look.cut !== 'dress' || back) {
    // Odvrácená strana trupu je tmavší, stejně jako stěny objektů.
    g.save()
    g.beginPath(); g.rect(back ? -12 : 2.6 * w, -30, back ? 12 - 2.6 * w : 12, 30); g.clip()
    trapezoid(g, 5.9 * w, -27, spread * w, hem, shade(top, 0.86))
    g.restore()
  }
  if (look.shirt && !back) {
    g.beginPath(); g.moveTo(-1.4, -27.4); g.lineTo(4, -27.4); g.lineTo(2.9, hem); g.lineTo(0.6, hem)
    g.fillStyle = tone(look.shirt); g.fill()
  }
  if (look.band) {
    g.fillStyle = tone(look.band)
    g.fillRect(-6.3 * w, -20.6, 12.6 * w, 4)
  }
  if (look.scarf) {
    rr(g, -4.4, -28.6, 8.8, 3.6, 1.8, tone(look.scarf))
    if (!back) rr(g, -3.6, -27, 3, 8, 1, tone(look.scarf))
  }
  if (!back && pose.hand && look.bag === 'backpack') {
    g.strokeStyle = '#3A424E'; g.lineWidth = 1.5
    g.beginPath(); g.moveTo(-4 * w, -27); g.lineTo(-4.2 * w, -17); g.stroke()
  }
  if (pose.hand && (look.bag === 'handbag' || look.bag === 'briefcase')) {
    if (look.bag === 'handbag') {
      g.strokeStyle = '#3A424E'; g.lineWidth = 1
      g.beginPath(); g.moveTo(-near * 4, -27); g.lineTo(near * 7 * w, -13); g.stroke()
    }
    // Kabelka visí na rameni a kývá se s rukou. Kufřík v ruce kreslí paže, vsedě leží u nohou.
    if (look.bag === 'handbag' || pose.sit) {
      g.save()
      g.translate(near * 8 * w - swing * 1.5, look.bag === 'handbag' ? -7 : -5)
      handBag(g, look.bag, look.variant, a)
      g.restore()
    }
  }
  arm(near, -swing, false)
  if (back && pose.hand && look.bag === 'backpack') {
    g.save(); g.translate(-0.6, -12.6); handBag(g, 'backpack', look.variant, a); g.restore()
  }

  // Při čtení a psaní skloní hlavu.
  const nod = pose.work === undefined ? 0 : pose.work < 2 ? 1.1 : pose.work === 2 ? 0.5 : 0
  g.translate(nod * (back ? 0 : 0.7), nod)
  head(g, look, a, back)
  g.translate(-nod * (back ? 0 : 0.7), -nod)
  g.translate(0, -bob - (pose.sit ? 5 : 0))

  if (pose.trays) {
    // Box při pohledu zepředu nese před sebou, zezadu ho zakrývá tělo jen zčásti.
    for (let i = 0; i < pose.trays; i++) rr(g, back ? 1 : -3, -17 - i * 2.8, 15, 2.4, 0.8, i % 2 ? '#C4CBD1' : C.tray)
  }
  if (back) trolley()
  else checked()
  g.restore()
  if (pose.mood) bubble(g, pose.mood, -44 * look.height + (pose.sit ? 5 : 0))
}

function trapezoid(g: G, topHalf: number, y0: number, bottomHalf: number, y1: number, fill: string): void {
  g.beginPath()
  g.moveTo(-topHalf + 2.4, y0)
  g.lineTo(topHalf - 2.4, y0)
  g.quadraticCurveTo(topHalf, y0, topHalf + 0.1, y0 + 2.6)
  g.lineTo(bottomHalf, y1 - 1)
  g.quadraticCurveTo(bottomHalf, y1, bottomHalf - 1, y1)
  g.lineTo(-bottomHalf + 1, y1)
  g.quadraticCurveTo(-bottomHalf, y1, -bottomHalf, y1 - 1)
  g.lineTo(-topHalf - 0.1, y0 + 2.6)
  g.quadraticCurveTo(-topHalf, y0, -topHalf + 2.4, y0)
  g.fillStyle = fill
  g.fill()
}

function head(g: G, look: Look, a: Airline, back: boolean): void {
  const y = -33
  const r = 6
  const hair = look.hairColor === B ? a.color : look.hairColor
  const circle = (x: number, cy: number, cr: number, fill: string) => {
    g.beginPath(); g.arc(x, cy, cr, 0, 7); g.fillStyle = fill; g.fill()
  }
  /** Vlasy shora a zezadu hlavy, obličej míří doprava. */
  const crown = (fill: string, size = r + 0.7) => {
    g.beginPath()
    g.arc(-0.2, y, size, Math.PI * 0.72, Math.PI * 1.93)
    g.quadraticCurveTo(1.6, y - 2.6, -2.2, y - 1.4)
    g.closePath()
    g.fillStyle = fill
    g.fill()
  }
  if (look.hair === 'long') rr(g, -7, y - 3, back ? 14 : 9.6, 13, 4.5, hair)
  if (look.hair === 'bob') rr(g, -7, y - 3, back ? 14 : 10.4, 9, 4, hair)
  if (look.hair === 'curly') circle(-0.6, y - 1.4, 8.6, hair)
  if (look.hair === 'scarf') { rr(g, -7.2, y - 2, 13.6, 10, 5, hair); circle(0, y, 7.1, hair) }

  circle(0, y, r, look.skin)
  if (back) {
    if (look.hair === 'bald') {
      g.beginPath(); g.arc(0, y, r + 0.2, 0.15, Math.PI - 0.15); g.fillStyle = look.hairColor; g.fill()
    } else circle(0, y - 0.4, look.hair === 'curly' ? 8.6 : r + 0.7, hair)
    if (look.hair === 'short' || look.hair === 'officer' || look.hair === 'cap') rr(g, -3.4, y + 4, 6.8, 3, 1.2, look.skin)
  } else {
    if (look.hair === 'scarf') {
      circle(0, y, 7.1, hair)
      g.beginPath(); g.ellipse(1.7, y + 0.2, 4.1, 4.9, 0, 0, 7); g.fillStyle = look.skin; g.fill()
    } else if (look.hair === 'bald') {
      g.beginPath(); g.arc(0, y, r + 0.2, Math.PI * 0.72, Math.PI * 1.08); g.lineTo(-3, y + 1); g.fillStyle = look.hairColor; g.fill()
    } else crown(hair)
    if (look.beard) {
      g.beginPath(); g.arc(0.3, y + 0.2, r, 0.12, Math.PI * 0.72); g.quadraticCurveTo(0.4, y + 1.4, 6, y + 1.2)
      g.fillStyle = look.hair === 'bald' ? '#A9A9A6' : hair; g.fill()
    }
    circle(1.5, y - 0.1, 0.85, C.ink)
    circle(4.6, y - 0.1, 0.85, C.ink)
    if (look.glasses) {
      g.strokeStyle = '#4A5260'; g.lineWidth = 0.55
      g.fillStyle = 'rgb(255 255 255 / 0.45)'
      for (const x of [-0.2, 3.3]) { g.beginPath(); g.arc(x + 1.5, y - 0.1, 1.6, 0, 7); g.fill(); g.stroke() }
      circle(1.5, y - 0.1, 0.7, C.ink)
      circle(4.6, y - 0.1, 0.7, C.ink)
    }
  }
  if (look.hair === 'bun') circle(back ? 0 : -3, y - 7.4, 3.3, hair)
  if (look.hair === 'bob') {
    // Sluchátka
    g.strokeStyle = C.dark; g.lineWidth = 1.5
    g.beginPath(); g.arc(0, y - 0.4, r + 1.5, Math.PI * 1.02, Math.PI * 1.98); g.stroke()
    rr(g, -8.4, y - 2, 3, 5.4, 1.4, C.dark)
    if (back) rr(g, 5.4, y - 2, 3, 5.4, 1.4, C.dark)
  }
  if (look.hair === 'cap' || look.hair === 'officer') {
    const color = look.hair === 'officer' ? '#2B3342' : look.top === UNIFORM.top ? UNIFORM.legs : a.color
    g.beginPath(); g.arc(0, y - 1.4, r + 0.9, Math.PI, 0); g.closePath(); g.fillStyle = color; g.fill()
    if (!back) rr(g, 1, y - 2.8, 9, 2.1, 1, shade(color, 0.74))
    else rr(g, -6.9, y - 2.6, 13.8, 1.6, 0.8, shade(color, 0.74))
  }
}
