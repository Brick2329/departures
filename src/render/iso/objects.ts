import type { Airline } from '../../data/airlines.ts'
import { gameData } from '../../data/game.ts'
import type { Kind } from '../../data/objects.ts'
import { trayStack } from './bags.ts'
import { airlines } from '../../data/airlines.ts'
import { GATE_DESK, GATE_DOOR, GATE_SEATS } from '../../data/gate.ts'
import { C, face, HALF_H, HALF_W, Model, RISE, shade, upright, type Decal, type G, type Point, type Post, type Side } from './iso.ts'
import { companySign, arrow, iconSign, mark, rr, type Icon } from './marks.ts'
import { person, STAFF, type Pose } from './people.ts'

/** Výška, ve které jezdí věci po pásu. */
export const BELT_Z = 0.27

export interface Options {
  airline?: Airline
  /** Posun pásu v polích, roste s časem. */
  move?: number
  /** Roh pásu: z které strany se do něj vjíždí. 1 = vpravo po směru jízdy, -1 = vlevo, 0 = rovný. */
  bend?: number
  /** Podjezd: 1 = nad vjezdem je kryt, 2 = nad výjezdem, 3 = oba. Uprostřed delšího podjezdu není žádný. */
  ends?: number
  /** Boxy u vratného bodu a prázdné boxy u vyzvednutí. */
  trays?: number
  filter?: Airline | null
  /** Rozdělovač vybírá podezřelé boxy. */
  filterAlert?: boolean
  /** Kolik vylepšení objekt má. Vidět je samoobsluha a přístup z obou stran. */
  level?: number
  filterOut?: number
  number?: number
  /** Objekt zrovna pracuje: rentgen skenuje, rám kontroluje, váha váží. */
  active?: boolean
  /** Síla světla uvnitř rentgenu, jinak se odvodí z času. */
  glow?: number
  /** Obsluha u pultu kontroluje doklady, 0–3 je fáze pohybu. */
  work?: number
  /** Bez zaměstnanců a hromádek boxů, ty si hra kreslí sama. */
  bare?: boolean
}

/** Jedna šipka na pásu, hra je posouvá sama. `angle` je natočení v zatáčce. */
export function beltArrow(g: G, rot: number, angle = 0): void {
  const m = new Model(-0.5, -0.5, 1, 1, rot)
  const o = m.at(0.5, 0.5, 0.26)
  const du = m.at(1.5, 0.5, 0.26)
  const dv = m.at(0.5, 1.5, 0.26)
  g.save()
  g.transform(du[0] - o[0], du[1] - o[1], dv[0] - o[0], dv[1] - o[1], o[0], o[1])
  g.rotate(angle)
  arrow(g, 0, 0, 0, 0.2, C.arrow)
  g.restore()
}

/** Bod v zatáčce pásu a natočení šipky. `t` je podíl cesty 0–1, souřadnice jsou od středu pole. */
export function bendPoint(bend: number, t: number): { u: number; v: number; angle: number } {
  const a = (t * Math.PI) / 2
  return { u: 0.5 - 0.5 * Math.cos(a), v: bend * (0.5 - 0.5 * Math.sin(a)), angle: -bend * (Math.PI / 2 - a) }
}

/** Pohyblivé šipky na pásu. */
function chevrons(move: number, color: string = C.arrow, step = 0.5): Decal {
  return (g, w, h) => {
    g.save()
    g.beginPath(); g.rect(0, 0, w, h); g.clip()
    for (let x = ((move % step) + step) % step - step / 2; x < w + step; x += step) arrow(g, x, h / 2, 0, 0.2, color)
    g.restore()
  }
}

function rollers(move: number): Decal {
  return (g, w, h) => {
    g.fillStyle = '#7F8996'
    for (let x = ((move % 0.14) + 0.14) % 0.14; x < w; x += 0.14) g.fillRect(x, 0.04, 0.045, h - 0.08)
  }
}

/** Pás po celé délce: šedý rám a tmavá plocha. */
function lane(m: Model, u: number, len: number, top: Decal): void {
  m.box(u, 0.1, 0, len, 0.8, 0.2, C.metal)
  m.box(u, 0.16, 0.2, len, 0.68, 0.06, C.belt, { top })
}

const BEND_STEPS = 10

/** Rohový kus: pás se zaoblí kolem vnitřního rohu pole, takže na oba sousedy plynule naváže. */
function bendLane(m: Model, bend: number, move: number | null): void {
  const point = (r: number, k: number, z: number): Point => {
    const a = (k / BEND_STEPS) * (Math.PI / 2)
    return m.at(1 - r * Math.cos(a), 0.5 + bend * (0.5 - r * Math.sin(a)), z)
  }
  /** Prstenec mezi poloměry. Kreslí se jen stěny přivrácené k divákovi a horní plocha. */
  const ring = (r0: number, r1: number, z0: number, z1: number, color: string) => {
    m.shape(0, 0, z0, 1, 1, z1 - z0, (g) => {
      for (const [r, out] of [[r1, 1], [r0, -1]]) for (let k = 0; k < BEND_STEPS; k++) {
        const a = ((k + 0.5) / BEND_STEPS) * (Math.PI / 2)
        const [ox, oy] = m.map(0, 0)
        const [nx, ny] = m.map(-Math.cos(a) * out, -bend * Math.sin(a) * out)
        if (nx - ox + ny - oy <= 0) continue
        face(g, [point(r, k, z1), point(r, k + 1, z1), point(r, k + 1, z0), point(r, k, z0)], shade(color, ny - oy > nx - ox ? 0.86 : 0.74))
      }
      // Čela tam, kde pás na nic nenavazuje.
      for (const [k, side] of [[0, bend > 0 ? 'v+' : 'v-'], [BEND_STEPS, 'u+']] as const) {
        const d = dirOf(m, side)
        if (d < 2) face(g, [point(r0, k, z1), point(r1, k, z1), point(r1, k, z0), point(r0, k, z0)], shade(color, d === 1 ? 0.86 : 0.74))
      }
      const top: Point[] = []
      for (let k = 0; k <= BEND_STEPS; k++) top.push(point(r1, k, z1))
      for (let k = BEND_STEPS; k >= 0; k--) top.push(point(r0, k, z1))
      face(g, top, color)
      if (move === null || z0 === 0) return
      for (const t of [move % 0.5, (move % 0.5) + 0.5]) {
        const p = bendPoint(bend, t)
        const [u, v] = [0.5 + p.u, 0.5 + p.v]
        const o = m.at(u, v, z1)
        const du = m.at(u + 1, v, z1)
        const dv = m.at(u, v + 1, z1)
        g.save()
        g.transform(du[0] - o[0], du[1] - o[1], dv[0] - o[0], dv[1] - o[1], o[0], o[1])
        g.rotate(p.angle)
        arrow(g, 0, 0, 0, 0.2, C.arrow)
        g.restore()
      }
    })
  }
  ring(0.1, 0.9, 0, 0.2, C.metal)
  ring(0.16, 0.84, 0.2, 0.26, C.belt)
}

function stub(m: Model, side: 'left' | 'right'): void {
  const v = side === 'left' ? 0 : 0.9
  m.box(0.16, v, 0, 0.68, 0.1, 0.2, C.metal)
  m.box(0.16, side === 'left' ? 0 : 0.84, 0.2, 0.68, 0.16, 0.06, C.belt)
}

function post(m: Model, u: number, v: number, icon: Icon, height = 40): void {
  m.sprite(u, v, 0, 0.1, 1.6, (g) => iconSign(g, icon, height))
}

function lamp(color: string): Decal {
  return (g, w, h) => rr(g, w / 2 - 0.12, h / 2 - 0.05, 0.24, 0.1, 0.05, color)
}

/** Nakreslí objekt na dané místo mapy. Rozměry bere z herních dat. */
export function objectModel(kind: Kind, x: number, y: number, rot = 0, flip = false, o: Options = {}): Model {
  const def = gameData.objects[kind]
  const m = new Model(x, y, def.length, def.width, rot, flip)
  const move = o.move ?? 0
  const a = o.airline
  const flow = o.bare ? () => {} : chevrons(move)

  switch (kind) {
    case 'belt':
      if (o.bend) bendLane(m, o.bend, o.bare ? null : move)
      else lane(m, 0, 1, flow)
      break

    case 'underpass':
      underpass(m, o.ends ?? 3)
      break

    case 'merger':
    case 'splitter': {
      const merge = kind === 'merger'
      stub(m, 'left')
      stub(m, 'right')
      lane(m, 0, 1, (g, w, h) => {
        // Světlý talíř odliší spojku a rozdělovač od obyčejného pásu.
        g.fillStyle = '#66717F'
        g.beginPath(); g.arc(w / 2, h / 2, 0.33, 0, 7); g.fill()
        const [cx, cy] = [w / 2, h / 2]
        if (merge) {
          arrow(g, cx - 0.04, cy - 0.2, 1, 0.19, '#fff')
          arrow(g, cx - 0.04, cy + 0.2, 3, 0.19, '#fff')
          arrow(g, cx + 0.2, cy, 0, 0.27, '#fff')
        } else {
          arrow(g, cx, cy - 0.21, 3, 0.21, '#fff')
          arrow(g, cx, cy + 0.21, 1, 0.21, '#fff')
          arrow(g, cx + 0.23, cy, 0, 0.21, '#fff')
          rr(g, cx - 0.3, cy - 0.035, 0.34, 0.07, 0.03, '#fff')
        }
      })
      if (!merge && (o.filter || o.filterAlert)) {
        const f = o.filter
        // Značka filtru stojí na straně, kam vybraná společnost odbočí.
        const [u, v] = [[0.97, 0.94], [0.06, 0.94], [0.06, 0.06]][o.filterOut ?? 0]
        m.sprite(u, v, 0, 0.08, 1.2, (g) => (f ? companySign(g, f, 28, 13) : iconSign(g, 'lens', 28)))
      }
      break
    }

    case 'crossing': {
      stub(m, 'left')
      stub(m, 'right')
      lane(m, 0, 1, () => {})
      for (const u of [0.02, 0.88]) for (const v of [0.02, 0.88]) m.box(u, v, 0, 0.1, 0.1, 0.86, C.metal)
      m.box(0.02, 0.02, 0.86, 0.96, 0.96, 0.08, C.object, {
        top: (g, w, h) => {
          g.fillStyle = C.belt
          g.fillRect(0, h / 2 - 0.1, w, 0.2)
          g.fillStyle = C.object
          g.fillRect(w / 2 - 0.15, 0, 0.3, h)
          g.fillStyle = C.belt
          g.fillRect(w / 2 - 0.1, 0, 0.2, h)
        },
      })
      break
    }

    case 'xray':
      xray(m, o)
      break

    case 'tunnel':
      lane(m, 0, 2, flow)
      m.box(0.5, 0, 0, 1.45, 0.14, 0.92, C.metal)
      m.box(0.5, 0.86, 0, 1.45, 0.14, 0.92, C.metal, { 'v+': (g, w, h) => rr(g, 0.12, h * 0.34, w - 0.24, 0.1, 0.05, C.good) })
      m.box(0.54, 0.14, 0.8, 0.05, 0.72, 0.12, C.ink)
      m.box(0.5, 0, 0.92, 1.45, 1, 0.1, C.wall)
      m.sprite(1.22, 0.5, 1.02, 0.3, 0.6, (g) => iconSign(g, 'suitcase', 9))
      break

    case 'deposit':
      lane(m, 0, 2, rollers(move))
      m.box(0, 0.9, 0.16, 2, 0.1, 0.1, C.light)
      if (o.level) m.box(0, 0, 0.16, 2, 0.1, 0.1, C.light)
      m.box(0.96, 0.84, 0.26, 0.08, 0.16, 0.2, C.metal)
      post(m, 0.06, 0.05, 'drop')
      break

    case 'reclaim':
      lane(m, 0, 2, rollers(move))
      m.box(0, 0.9, 0.16, 2, 0.1, 0.1, C.light)
      if (o.level) m.box(0, 0, 0.16, 2, 0.1, 0.1, C.light)
      m.box(1.94, 0.14, 0.2, 0.06, 0.72, 0.22, C.metal)
      if (o.trays && !o.bare) trayStack(m, 1.6, 0.5, BELT_Z, Math.min(o.trays, 10))
      post(m, 0.06, 0.05, 'pick')
      break

    case 'returns':
      m.box(0.1, 0.12, 0, 0.8, 0.76, 0.1, C.metal)
      for (const v of [0.12, 0.82]) m.box(0.1, v, 0.1, 0.06, 0.06, 0.9, C.metal)
      if (!o.bare) trayStack(m, 0.54, 0.5, 0.1, Math.min(o.trays ?? 14, 20))
      post(m, 0.05, 0.05, 'trays', 46)
      break

    case 'frame': {
      m.box(0.06, 0.08, 0, 0.88, 0.84, 0.03, C.metal, { top: chevrons(0.25, C.pale, 0.5) })
      const light = lamp(o.active ? C.scan : C.good)
      for (const v of [0.02, 0.84]) m.box(0.34, v, 0.03, 0.32, 0.14, 1.5, C.light)
      m.box(0.34, 0.02, 1.53, 0.32, 0.96, 0.2, C.pale, { 'u-': light, 'u+': light })
      // Pracovník stojí hned za rámem, zbytek pole dorovná stěna.
      m.box(0.34, 1.0, 0, 0.32, 1, 0.42, C.wall)
      staff(m, o, 'guard', 0.86, 1.36, 0, 0.12, 1.35, { dir: dirOf(m, 'v-'), wand: o.active ? 0.5 + 0.5 * Math.sin(move * 4) : 0 })
      break
    }

    case 'entrance':
      revolvingDoor(m, move)
      break

    case 'counter':
      lane(m, 0, 2, flow)
      // Samoobsluha má místo pracovníka stojan s obrazovkou.
      if ((o.level ?? 0) >= 2) {
        m.box(0.3, 1.5, 0.65, 0.44, 0.08, 0.62, C.ink, { 'v+': (g, w, h) => { rr(g, 0.04, 0.05, w - 0.08, h - 0.1, 0.03, '#DDEBE6'); rr(g, 0.09, 0.12, w - 0.18, 0.08, 0.02, a?.color ?? C.dark); rr(g, 0.09, 0.27, w - 0.18, 0.05, 0.02, '#7FB3A0'); rr(g, 0.09, 0.37, w - 0.26, 0.05, 0.02, '#7FB3A0') } })
      } else staff(m, o, 'agent', 0.52, 1.24, 0, 0.12, 1.35, { dir: dirOf(m, 'v+'), work: o.work })
      m.box(0.04, 1.64, 0, 0.96, 0.26, 0.6, C.light, { 'v+': (g, w, h, dir) => brandFront(g, w, h, dir, a) })
      m.box(0, 1.6, 0.6, 1.04, 0.34, 0.05, C.pale)
      m.box(0.72, 1.68, 0.65, 0.2, 0.06, 0.2, C.dark)
      // Váha: nízká plošina, válečky k pásu a sloupek s displejem.
      m.box(1.12, 0.92, 0, 0.8, 0.98, 0.2, C.metal)
      m.box(1.18, 0.92, 0.2, 0.68, 0.92, 0.05, C.ink, { top: scaleTop })
      m.box(1.08, 1.0, 0.2, 0.05, 0.84, 0.16, C.light)
      m.box(1.91, 1.0, 0.2, 0.05, 0.84, 0.16, C.light)
      m.sprite(1.98, 1.94, 0, 0.06, 1, (g) => scaleDisplay(g, o.active === true))
      if (a) m.sprite(0.06, 1.06, 0, 0.08, 1.8, (g) => companySign(g, a, 52, 17))
      break

    case 'shop':
      shop(m, o)
      break

    case 'check':
      checkPoint(m, o, flow)
      break

    case 'search':
      searchPoint(m, o)
      break

    case 'chute':
      lane(m, 0, 2, flow)
      m.box(0.5, 0, 0, 1.45, 0.14, 0.72, C.metal)
      m.box(0.5, 0.86, 0, 1.45, 0.14, 0.72, C.metal)
      m.box(0.54, 0.14, 0.62, 0.05, 0.72, 0.1, C.ink)
      m.box(0.5, 0, 0.72, 1.45, 1, 0.08, C.wall)
      m.sprite(1.22, 0.5, 0.8, 0.3, 0.6, (g) => iconSign(g, 'trays', 9))
      break

    case 'loader':
      loadingDock(m, o, flow)
      break

    case 'gate':
      gate(m, o)
      break
  }
  return m
}

/** Tlumené barvy zboží, výrazné patří jen společnostem. */
const GOODS = ['#C9B79C', '#A7B7A3', '#C7A79B', '#9FB0BC', '#D8CDB4', '#B3A5B5']

/** Obchod: vzadu regály, vpředu pult s pokladnou, zákazníci stojí před ním. */
function shop(m: Model, o: Options): void {
  m.box(0, 0, 0, 2, 2, 0.03, '#D8D2C6')
  const shelf = (rows: number, step: number): Decal => (g, w, h) => {
    rr(g, 0.04, 0.05, w - 0.08, h - 0.08, 0.02, C.pale)
    const rh = (h - 0.12) / rows
    for (let r = 0; r < rows; r++) {
      let k = r * 2
      for (let x = 0.09; x < w - step; x += step) {
        const tall = rh * (0.5 + ((k * 7 + r * 3) % 4) * 0.09)
        rr(g, x, 0.07 + (r + 1) * rh - tall - 0.03, step * 0.74, tall, 0.02, GOODS[k++ % GOODS.length])
      }
      g.fillStyle = C.metal
      g.fillRect(0.04, 0.07 + (r + 1) * rh - 0.03, w - 0.08, 0.03)
    }
  }
  m.box(0.04, 0.04, 0.03, 1.92, 0.3, 1.2, C.object, { 'v+': shelf(3, 0.16) })
  m.box(0.04, 0.34, 0.03, 0.3, 0.86, 0.86, C.object, { 'u+': shelf(2, 0.15) })
  if ((o.level ?? 0) >= 1) m.box(1.66, 0.34, 0.03, 0.3, 0.86, 0.86, C.object, { 'u-': shelf(2, 0.15) })
  staff(m, o, 'agent', 1.0, 1.12, 0.03, 0.12, 1.35, { dir: dirOf(m, 'v+'), work: o.work })
  m.box(0.1, 1.56, 0.03, 1.8, 0.32, 0.52, C.light, { 'v+': (g, w, h) => {
    for (let x = 0; x < w - 0.01; x += 0.3) rr(g, x + 0.03, 0.08, 0.24, h - 0.16, 0.02, x % 0.6 < 0.3 ? '#C9B79C' : '#DCCFB8')
  } })
  m.box(0.06, 1.52, 0.55, 1.88, 0.4, 0.05, C.pale)
  m.box(1.3, 1.6, 0.6, 0.26, 0.2, 0.16, C.dark, { 'v-': (g, w, h) => rr(g, 0.03, 0.03, w - 0.06, h - 0.06, 0.02, o.active ? C.scan : '#7FB3A0') })
  for (const [u, c] of [[0.3, 0], [0.46, 2], [0.62, 3]] as const) m.box(u, 1.66, 0.6, 0.1, 0.1, 0.14, GOODS[c])
  post(m, 0.06, 1.95, 'shop', 44)
}

/** Dodatečná kontrola: pás a vedle něj pracovník se stolem a testovacím přístrojem. */
function checkPoint(m: Model, o: Options, flow: Decal): void {
  lane(m, 0, 2, flow)
  m.box(1.04, 0, 0.2, 0.08, 0.1, 0.72, C.metal)
  m.box(1.04, 0.9, 0.2, 0.08, 0.1, 0.72, C.metal)
  m.box(1.0, 0, 0.92, 0.16, 1, 0.12, C.light, { 'u+': lamp(o.active ? C.queue : C.good), 'u-': lamp(o.active ? C.queue : C.good) })
  m.box(0.08, 1.12, 0, 0.78, 0.76, 0.48, C.object, { top: (g, w, h) => rr(g, 0.06, 0.06, w - 0.12, h - 0.12, 0.04, C.light) })
  m.box(0.16, 1.24, 0.48, 0.4, 0.5, 0.24, C.dark, { top: (g, w) => rr(g, 0.06, 0.08, w - 0.12, 0.18, 0.03, o.active ? C.queue : '#7FB3A0'), 'v+': (g, w, h) => rr(g, 0.05, 0.06, w - 0.1, h - 0.14, 0.02, '#5B6675') })
  staff(m, o, 'guard', 1.5, 1.34, 0, 0.12, 1.35, { dir: dirOf(m, 'v-'), wand: o.active ? 0.5 + 0.5 * Math.sin((o.move ?? 0) * 4) : 0 })
  post(m, 0.05, 1.95, 'lens', 40)
}

/** Ruční prohlídka: rohož se zástěnou a pracovník s detektorem, cestující stojí před ním. */
function searchPoint(m: Model, o: Options): void {
  m.box(0.04, 0.04, 0, 0.92, 0.92, 0.03, C.metal, { top: (g, w, h) => rr(g, 0.08, 0.08, w - 0.16, h - 0.16, 0.05, C.dark) })
  m.box(0.04, 0.04, 0.03, 0.92, 0.07, 1.0, C.light, { 'v+': (g, w, h) => rr(g, 0.08, 0.1, w - 0.16, h - 0.2, 0.03, C.object) })
  m.box(0.04, 0.11, 0.03, 0.07, 0.5, 1.0, C.light)
  staff(m, o, 'guard', 0.54, 0.62, 0.03, 0.12, 1.35, { dir: dirOf(m, 'v+'), wand: o.active ? 0.5 + 0.5 * Math.sin((o.move ?? 0) * 4) : 0 })
  post(m, 0.92, 0.1, 'hand', 44)
}

/** Fáze práce s doklady v čase: chvíli čte, chvíli píše. */
export function workPhase(time: number): number {
  return [0, 0, 1, 1, 0, 1, 2, 3, 2, 3, 2, 3][Math.floor(time * 3) % 12]
}

/** Personál nemá barvu žádné společnosti. */
export const NOBODY: Airline = { ...airlines[0], color: C.metal }

function staff(m: Model, o: Options, who: Post['who'], u: number, v: number, z: number, size: number, h: number, pose: Pose): void {
  if (!o.bare) { m.sprite(u, v, z, size, h, (g) => person(g, STAFF[who], NOBODY, pose)); return }
  const [x, y] = m.map(u, v)
  m.staff.push({ who, x, y, z, dir: pose.dir })
}

/** Směr na mapě pro místní stranu. */
function dirOf(m: Model, side: 'u+' | 'u-' | 'v+' | 'v-'): number {
  const [x0, y0] = m.map(0, 0)
  const [x1, y1] = side[0] === 'v' ? m.map(0, 1) : m.map(1, 0)
  const d = x1 > x0 ? 0 : x1 < x0 ? 2 : y1 > y0 ? 1 : 3
  return side[1] === '+' ? d : (d + 2) % 4
}

function brandFront(g: G, w: number, h: number, dir: number, a?: Airline): void {
  if (!a) return
  g.fillStyle = a.color
  g.fillRect(0, h * 0.18, w, h * 0.56)
  upright(g, w / 2, h * 0.46, dir, () => mark(g, a.logo, 0, 0, 4.6))
}

function brandBand(g: G, w: number, h: number, a?: Airline): void {
  if (!a) return
  g.fillStyle = a.color
  g.fillRect(0, h * 0.3, w, h * 0.5)
}

/** Prolnutí dvou barev, výsledek je zase plný odstín. */
function mix(a: string, b: string, t: number): string {
  const [x, y] = [parseInt(a.slice(1), 16), parseInt(b.slice(1), 16)]
  const f = (s: number) => Math.round(((x >> s) & 255) * (1 - t) + ((y >> s) & 255) * t)
  return `#${((1 << 24) | (f(16) << 16) | (f(8) << 8) | f(0)).toString(16).slice(1)}`
}

/** Jak silně svítí vnitřek rentgenu (0–1). Klidné nadechnutí trvá asi tři sekundy. */
function xrayPulse(o: Options): number {
  return o.glow ?? (o.active ? 0.65 + 0.35 * Math.sin((o.move ?? 0) * 2.1) : 0)
}

/** Rentgen: uzavřený tunel, vedle něj sedí obsluha u obrazovky. */
function xray(m: Model, o: Options): void {
  // Skříň je neprůhledná. Světlo je vidět jen tam, kudy opravdu může ven: ústím tunelu,
  // škvírami v krytu a jako odlesk na pásu.
  const pulse = xrayPulse(o)
  const lit = pulse > 0
  const core = mix(C.ink, '#7CF0AE', pulse)
  const rim = mix(C.ink, C.good, pulse * 0.8)
  const belt = o.bare ? () => {} : chevrons(o.move ?? 0)
  lane(m, 0, 3, (g, w, h, dir) => {
    belt(g, w, h, dir)
    if (!lit) return
    g.fillStyle = C.scan
    for (const [len, alpha] of [[0.62, 0.14], [0.42, 0.18], [0.22, 0.26]]) {
      g.globalAlpha = alpha * pulse
      g.fillRect(0.6 - len, 0.04, len, h - 0.08)
      g.fillRect(2.4, 0.04, len, h - 0.08)
    }
    g.globalAlpha = 1
  })
  const slits: Decal = (g, w, h) => {
    for (let k = 0; k < 5; k++) {
      const x = w / 2 - 0.5 + k * 0.22
      rr(g, x, h * 0.24, 0.11, h * 0.34, 0.03, C.ink)
      if (lit) { rr(g, x + 0.015, h * 0.26, 0.08, h * 0.3, 0.02, rim); rr(g, x + 0.035, h * 0.3, 0.04, h * 0.22, 0.02, core) }
    }
  }
  // Hloubka tunelu: tmavý okraj a uvnitř jasnější střed.
  const mouth: Decal = (g, w, h) => {
    rr(g, 0, 0, w, h, 0, C.ink)
    if (!lit) return
    rr(g, 0.05, h * 0.12, w - 0.1, h * 0.88, 0.04, rim)
    rr(g, 0.15, h * 0.32, w - 0.3, h * 0.68, 0.04, core)
  }
  m.box(0.55, 0.02, 0, 1.9, 0.12, 1.1, C.light, { 'v-': slits })
  m.box(0.55, 0.86, 0, 1.9, 0.12, 1.1, C.light, { 'v+': slits })
  m.box(0.56, 0.14, 0.78, 0.05, 0.72, 0.32, C.object)
  m.box(2.39, 0.14, 0.78, 0.05, 0.72, 0.32, C.object)
  m.box(0.66, 0.14, 0.26, 0.05, 0.72, 0.52, C.ink, { 'u-': mouth })
  m.box(2.28, 0.14, 0.26, 0.05, 0.72, 0.52, C.ink, { 'u+': mouth })
  // Věc má z ústí vyjíždět, ne se v něm zjevit, proto se tma uvnitř řadí hlouběji.
  for (const p of m.prims.slice(-2)) p.shift = -0.7
  m.box(0.55, 0.02, 1.1, 1.9, 0.96, 0.12, C.pale, {
    top: (g, w, h) => { rr(g, 0.16, 0.16, w - 0.32, h - 0.32, 0.06, C.light); rr(g, w - 0.5, h / 2 - 0.05, 0.2, 0.1, 0.05, lit ? C.scan : C.good) },
  })
  // Pracoviště: stůl v místě stěny, obrazovka natočená k obsluze.
  m.box(0.16, 1.16, 0, 0.7, 0.74, 0.5, C.object, { top: (g, w, h) => rr(g, 0.1, 0.1, w - 0.2, h - 0.2, 0.04, C.light) })
  m.box(0.94, 1.1, 0, 0.62, 0.84, 0.46, C.light)
  m.box(0.9, 1.06, 0.46, 0.7, 0.92, 0.05, C.pale)
  m.box(1.08, 1.48, 0.51, 0.08, 0.1, 0.12, C.dark)
  m.box(1.06, 1.14, 0.6, 0.08, 0.76, 0.5, C.ink, { 'u+': (g, w, h) => screen(g, w, h, o.active === true, pulse) })
  m.box(1.36, 1.3, 0.51, 0.14, 0.44, 0.03, C.dark)
  chair(m, 2.06, 1.52, 'u-', C.dark)
  staff(m, o, 'operator', 2.06, 1.52, 0.03, 0.2, 1.1, { dir: dirOf(m, 'u-'), sit: true })
}

/** Snímek na obrazovce obsluhy. */
function screen(g: G, w: number, h: number, active: boolean, pulse: number): void {
  rr(g, 0.05, 0.05, w - 0.1, h - 0.1, 0.03, active ? mix('#BFE8D2', C.scan, pulse * 0.5) : '#DDEBE6')
  if (!active) { rr(g, 0.14, h / 2 - 0.02, w - 0.28, 0.04, 0.02, '#7FB3A0'); return }
  rr(g, w / 2 - 0.22, h / 2 - 0.09, 0.44, 0.24, 0.05, '#2F7F58')
  rr(g, w / 2 - 0.07, h / 2 - 0.15, 0.14, 0.05, 0.02, '#2F7F58')
  rr(g, w / 2 - 0.13, h / 2 - 0.03, 0.12, 0.12, 0.05, C.ink)
  rr(g, w / 2 + 0.06, h / 2 - 0.05, 0.08, 0.16, 0.02, '#D9A441')
}

/** Židle: sedák na noze a opěradlo proti směru pohledu. */
export function chair(m: Model, u: number, v: number, look: 'u+' | 'u-' | 'v+' | 'v-', color: string): void {
  const r = 0.16
  // Noha stojí na podlaze čekárny, ne v ní, jinak by se pletlo pořadí kreslení.
  m.box(u - 0.04, v - 0.04, 0.03, 0.08, 0.08, 0.15, C.metal)
  m.box(u - r, v - r, 0.18, 2 * r, 2 * r, 0.06, color)
  const back = 0.05
  if (look === 'u-') m.box(u + r, v - r, 0.18, back, 2 * r, 0.42, color)
  else if (look === 'u+') m.box(u - r - back, v - r, 0.18, back, 2 * r, 0.42, color)
  else if (look === 'v+') m.box(u - r, v - r - back, 0.18, 2 * r, back, 0.42, color)
  else m.box(u - r, v + r, 0.18, 2 * r, back, 0.42, color)
}

const scaleTop: Decal = (g, w, h) => {
  g.fillStyle = '#7F8996'
  for (let y = 0.04; y < h * 0.34; y += 0.1) g.fillRect(0.05, y, w - 0.1, 0.05)
  rr(g, 0.06, h * 0.4, w - 0.12, h * 0.54, 0.05, C.metal)
  rr(g, 0.12, h * 0.46, w - 0.24, h * 0.42, 0.04, C.light)
}

/** Displej váhy, při vážení svítí. */
function scaleDisplay(g: G, active: boolean): void {
  rr(g, -1.1, -25, 2.2, 25, 1, C.dark)
  rr(g, -8, -34, 16, 10, 2, C.ink)
  rr(g, -6.4, -32.4, 12.8, 6.8, 1, active ? C.scan : '#5D6A78')
  g.fillStyle = active ? C.ink : '#C9D1D8'
  for (const x of [-4.6, -1.2, 2.2]) g.fillRect(x, -30.6, 2.2, 3.4)
}

const GLASS = 'rgb(178 212 224 / 0.5)'

/** Prosklené točité dveře: válec se čtyřmi křídly pod kulatou stříškou. */
function revolvingDoor(m: Model, move: number): void {
  const R = 0.47
  const top = 1.26
  const rim = (z: number, r: number, from = 0, to = Math.PI * 2): Point[] => {
    const out: Point[] = []
    for (let k = 0; k <= 32; k++) {
      const t = from + ((to - from) * k) / 32
      out.push(m.at(0.5 + Math.cos(t) * r, 0.5 + Math.sin(t) * r, z))
    }
    return out
  }
  const disc = (g: G, z: number, r: number, color: string) => face(g, rim(z, r), color)
  const [cx, cy] = m.at(0.5, 0.5, 0)
  const rx = R * HALF_W * Math.SQRT2
  const ry = R * HALF_H * Math.SQRT2
  /** Prosklené boky pláště. Ve směru chůze zůstává průchod otevřený. `side` 1 = bližší díly, -1 = vzdálenější. */
  const shell = (g: G, side: 1 | -1) => {
    const step = Math.PI / 24
    for (const middle of [Math.PI / 2, -Math.PI / 2]) {
      const pts: Point[] = []
      for (let k = -7; k <= 7; k++) {
        const t = middle + k * step
        const p = m.at(0.5 + Math.cos(t) * R, 0.5 + Math.sin(t) * R)
        if ((p[1] - cy) * side >= -0.01) pts.push(p)
      }
      if (pts.length < 2) continue
      g.beginPath()
      for (const [x, y] of pts) g.lineTo(x, y)
      for (const [x, y] of [...pts].reverse()) g.lineTo(x, y - top * RISE)
      g.closePath()
      g.fillStyle = GLASS
      g.fill()
      g.strokeStyle = C.dark
      g.lineWidth = 2.2
      for (const k of [-7, 7]) {
        const t = middle + k * step
        const [x, y] = m.at(0.5 + Math.cos(t) * R, 0.5 + Math.sin(t) * R)
        if ((y - cy) * side < 0) continue
        g.beginPath(); g.moveTo(x, y); g.lineTo(x, y - top * RISE); g.stroke()
      }
      g.lineWidth = 2
      g.beginPath()
      for (const [x, y] of pts) g.lineTo(x, y - 1)
      g.stroke()
    }
  }
  m.free(0.02, 0.02, 0, 0.2, 0.2, top, (g) => {
    disc(g, 0, R + 0.02, C.dark)
    disc(g, 0, R - 0.04, '#5B6675')
    shell(g, -1)
    // Křídla se točí kolem středového sloupku, vzdálenější se kreslí dřív.
    const wings = [0, 1, 2, 3].map((k) => move * 0.9 + (k * Math.PI) / 2)
      .map((t) => ({ foot: [cx + Math.cos(t) * rx * 0.94, cy + Math.sin(t) * ry * 0.94] as Point }))
      .sort((a, b) => a.foot[1] - b.foot[1])
    const h = (top - 0.06) * RISE
    let pole = false
    const drawPole = () => { pole = true; rr(g, cx - 1.4, cy - top * RISE, 2.8, top * RISE, 1, C.dark) }
    for (const { foot: [x, y] } of wings) {
      if (!pole && y >= cy) drawPole()
      g.beginPath(); g.moveTo(cx, cy); g.lineTo(x, y); g.lineTo(x, y - h); g.lineTo(cx, cy - h); g.closePath()
      g.fillStyle = GLASS; g.fill()
      g.strokeStyle = C.metal; g.lineWidth = 1.6; g.stroke()
    }
    if (!pole) drawPole()
  })
  m.free(0.78, 0.78, 0, 0.2, 0.2, top, (g) => shell(g, 1))
  m.free(0, 0, top, 1, 1, 0.2, (g) => {
    const H = 0.2 * RISE
    const y = cy - top * RISE
    const [ex, ey] = [rx * 1.05, ry * 1.05]
    g.beginPath(); g.ellipse(cx, y, ex, ey, 0, 0, Math.PI); g.lineTo(cx - ex, y - H); g.ellipse(cx, y - H, ex, ey, 0, Math.PI, 0, true); g.closePath()
    g.fillStyle = C.dark; g.fill()
    g.beginPath(); g.ellipse(cx, y - H, ex, ey, 0, 0, 7); g.fillStyle = C.pale; g.fill()
    g.beginPath(); g.ellipse(cx, y - H, ex * 0.72, ey * 0.72, 0, 0, 7); g.fillStyle = C.light; g.fill()
  })
}

/** Pás zajede pod podlahu a za podjezdem zase vyjede, lidé přejdou po krytu. */
function underpass(m: Model, ends: number): void {
  m.box(0, 0.06, 0, 1, 0.88, 0.02, C.metal)
  m.box(ends & 1 ? 0.2 : 0, 0.1, 0.02, 1 - (ends & 1 ? 0.2 : 0) - (ends & 2 ? 0.2 : 0), 0.8, 0.02, C.light, {
    top: (g, w, h) => {
      g.fillStyle = '#BCC4CB'
      for (let x = 0.04; x < w - 0.04; x += 0.11) g.fillRect(x, 0.05, 0.045, h - 0.1)
      arrow(g, w / 2, h / 2, 0, 0.17, C.dark)
    },
  })
  const hood = (u: number, inner: Side) => {
    m.box(u, 0.1, 0.02, 0.2, 0.8, 0.18, C.metal, { [inner]: (g: G, w: number, h: number) => rr(g, 0.06, 0.03, w - 0.12, h - 0.03, 0, C.ink) })
    m.box(u, 0.16, 0.2, 0.2, 0.68, 0.06, C.belt)
  }
  if (ends & 1) hood(0, 'u+')
  if (ends & 2) hood(0.8, 'u-')
}

/** Nákladový otvor ve vnější stěně: pás projede dvířky ven k vozíku pro letadlo. */
function loadingDock(m: Model, o: Options, flow: Decal): void {
  const a = o.airline
  m.box(0, 0, 0, 1, 1, 0.03, '#D0D6DA')
  lane(m, 0, 1, flow)
  for (const v of [0, 0.88]) m.box(0.78, v, 0.03, 0.22, 0.12, 0.9, C.metal)
  // Gumové pásky v otvoru, zevnitř tma.
  m.box(0.8, 0.12, 0.26, 0.05, 0.76, 0.6, C.ink)
  for (const p of m.prims.slice(-1)) p.shift = -0.6
  m.box(0.94, 0.12, 0.27, 0.05, 0.76, 0.66, C.dark, { 'u+': (g, w, h) => { for (let x = 0.03; x < w - 0.05; x += 0.12) rr(g, x, 0.04, 0.09, h - 0.08, 0.01, '#4A5565') } })
  m.box(0.76, -0.02, 0.93, 0.26, 1.04, 0.22, a?.color ?? C.dark, a ? { 'u+': (g, w, h, dir) => upright(g, w / 2, h / 2, dir, () => mark(g, a.logo, 0, 0, 3)) } : {})
  m.sprite(0.88, 0.5, 1.15, 0.1, 0.5, (g) => iconSign(g, 'suitcase', 8))
  // Rampa a vozík už stojí venku.
  m.box(1.02, 0.18, 0, 0.3, 0.64, 0.18, C.metal)
  m.box(1.02, 0.22, 0.18, 0.3, 0.56, 0.04, C.belt)
  for (const u of [1.5, 2.12]) for (const v of [0.08, 0.86]) m.box(u, v, 0, 0.16, 0.06, 0.16, C.ink)
  m.box(1.4, 0.1, 0.1, 1, 0.8, 0.1, C.metal)
  m.box(1.4, 0.1, 0.2, 1, 0.06, 0.3, C.light)
  m.box(2.34, 0.16, 0.2, 0.06, 0.68, 0.3, C.light, { 'u+': (g, w, h) => brandBand(g, w, h, a) })
  m.box(1.4, 0.84, 0.2, 1, 0.06, 0.3, C.light, { 'v+': (g, w, h) => brandBand(g, w, h, a) })
  if (a) staff(m, o, 'loader', 1.36, 1.12, 0, 0.12, 1.35, { dir: dirOf(m, 'v-') })
}

/** Kolik polí za okraj letiště sahá tubus. */
export const JETWAY = 5

/**
 * Čekárna na kraji letiště. Lidé přicházejí zevnitř, pult a dveře jsou u vnější stěny
 * a za nimi vede tubus k letadlu. Dokud gate nikomu nepatří, je prázdný.
 */
function gate(m: Model, o: Options): void {
  const a = o.airline
  const { length: L, width: W } = gameData.objects.gate
  /** Těleso ve vzdálenosti `s` od vnější stěny. */
  const box = (s: number, v: number, z: number, l: number, w: number, h: number, color: string, d: Partial<Record<Side, Decal>> = {}) =>
    m.box(L - s - l, v, z, l, w, h, color, d)

  m.box(0, 0, 0, L, W, 0.03, '#D0D6DA', {
    top: (g, w, h) => {
      if (a) {
        for (const v of [0.12, 2.36]) rr(g, 0.1, v, w - 1.3, 1.52, 0.06, '#BFC8CF')
        g.fillStyle = a.color
        g.fillRect(0, 0.08, 0.12, h - 0.16)
        return
      }
      // Volný gate zve ke kliknutí.
      g.strokeStyle = '#A9B1B9'
      g.lineWidth = 0.05
      g.setLineDash([0.2, 0.14])
      g.strokeRect(0.25, 0.3, w - 0.6, h - 0.6)
      g.setLineDash([])
      rr(g, w / 2 - 0.5, h / 2 - 0.07, 0.9, 0.14, 0.03, '#98A1AB')
      rr(g, w / 2 - 0.12, h / 2 - 0.45, 0.14, 0.9, 0.03, '#98A1AB')
    },
  })
  const T = 0.08
  const door = GATE_DOOR.v
  // Stěny jsou jen nízké, aby nezakryly pás kufrů a lidi.
  m.box(0.7, 0, 0.03, L - 0.7, T, 0.34, C.wall)
  m.box(0.7, W - T, 0.03, L - 0.7, T, 0.16, C.wall)
  box(0, T, 0.03, T, door - 0.5 - T, 0.16, C.wall)
  box(0, door + 0.5, 0.03, T, W - T - door - 0.5, 0.16, C.wall)
  // Nástupní dveře.
  for (const v of [door - 0.5, door + 0.4]) box(-0.04, v, 0.03, 0.16, 0.1, 1.36, C.dark)
  box(-0.06, door - 0.54, 1.39, 0.2, 1.08, 0.26, a?.color ?? C.metal)
  m.sprite(L - 0.04, door, 1.65, 0.1, 0.8, (g) => {
    const wide = a ? 15 : 8
    rr(g, -wide, -15, wide * 2, 15, 2.5, C.ink)
    if (a) { rr(g, -13, -13, 11, 11, 2, a.color); mark(g, a.logo, -7.5, -7.5, 3.6) }
    if (!o.number) return
    g.fillStyle = '#fff'
    g.font = '600 11px "Space Grotesk Variable", sans-serif'
    g.textAlign = 'center'; g.textBaseline = 'middle'
    g.fillText(String(o.number), a ? 6.5 : 0, -7)
  })
  jetway(m, L, door, a)
  if (!a) return
  // Pult obsluhy vedle dveří, obsluha stojí zády k letadlu.
  const { s: ds, v0, v1 } = GATE_DESK
  staff(m, o, 'agent', L - 0.24, (v0 + v1) / 2, 0.03, 0.12, 1.35, { dir: dirOf(m, 'u-'), work: o.work })
  box(ds, v0, 0.03, 0.2, v1 - v0, 0.56, C.light, { 'v+': (g, w, h) => brandBand(g, w, h, a) })
  box(ds - 0.04, v0 - 0.04, 0.59, 0.28, v1 - v0 + 0.08, 0.05, C.pale, {
    top: (g, _, h) => { g.fillStyle = a.color; g.fillRect(0.03, 0.06, 0.06, h - 0.12) },
  })
  box(ds + 0.02, v0 + 0.1, 0.64, 0.05, 0.22, 0.18, C.dark)
  for (const seat of GATE_SEATS) chair(m, L - seat.s, seat.v, seat.look > 0 ? 'v+' : 'v-', '#5F6B7A')
}

/** Nástupní tubus: dva teleskopické díly s okny a kabina, která dosedá na letadlo. */
function jetway(m: Model, from: number, v: number, a?: Airline): void {
  const windows = (count: number): Decal => (g, w, h) => {
    const step = w / count
    for (let k = 0; k < count; k++) rr(g, k * step + step * 0.14, h * 0.2, step * 0.72, h * 0.32, 0.03, '#A9CBD6')
    if (a) { g.fillStyle = a.color; g.fillRect(0, h * 0.68, w, h * 0.13) }
  }
  const part = (u: number, l: number, half: number, z: number, top: number, count: number) => {
    m.box(u, v - half, z, l, half * 2, top - z, C.light, { 'v+': windows(count) })
    m.box(u, v - half - 0.03, top, l, half * 2 + 0.06, 0.05, C.pale)
  }
  part(from + 0.02, 2.1, 0.5, 0.16, 1.16, 4)
  part(from + 2.12, 1.7, 0.58, 0.1, 1.24, 3)
  // Podvozek pod druhým dílem.
  for (const w of [v - 0.42, v + 0.3]) m.box(from + 3, w, 0, 0.3, 0.12, 0.1, C.ink)
  m.box(from + 3.82, v - 0.7, 0.06, JETWAY - 4.1, 1.4, 1.24, C.object, {
    'v+': (g, w, h) => rr(g, 0.12, h * 0.18, w - 0.24, h * 0.34, 0.03, '#A9CBD6'),
    'u+': (g, w, h) => { rr(g, 0.1, 0.1, w - 0.2, h - 0.1, 0.04, C.dark); rr(g, 0.26, 0.24, w - 0.52, h - 0.24, 0.03, '#5B6675') },
  })
  m.box(from + 3.78, v - 0.74, 1.3, JETWAY - 4.02, 1.48, 0.06, a?.color ?? C.metal)
}

/** Jeden díl pásek kolem fronty: sloupek v rohu pole, nebo páska podél hrany ve směru x či y. */
export function barrierModel(part: 'post' | 'x' | 'y'): Model {
  const m = new Model(0, 0, 1, 1)
  if (part === 'post') {
    m.box(-0.07, -0.07, 0, 0.14, 0.14, 0.03, C.dark)
    m.box(-0.025, -0.025, 0.03, 0.05, 0.05, 0.55, C.dark)
  } else if (part === 'x') m.box(0.03, -0.012, 0.44, 0.94, 0.024, 0.08, TAPE)
  else m.box(-0.012, 0.03, 0.44, 0.024, 0.94, 0.08, TAPE)
  return m
}
const TAPE = '#3F6F8F'

/** Jedno pole bezpečnostní stěny, vede ve směru y. Je nízká, aby nezakryla dění za sebou. */
export function wallModel(x: number, y: number): Model {
  const m = new Model(x, y, 1, 1)
  m.box(0.34, 0, 0, 0.32, 1, 0.72, C.wall)
  return m
}
