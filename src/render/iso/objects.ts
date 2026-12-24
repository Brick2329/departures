import type { Airline } from '../../data/airlines.ts'
import { gameData } from '../../data/game.ts'
import type { Kind } from '../../data/objects.ts'
import { trayStack } from './bags.ts'
import { airlines } from '../../data/airlines.ts'
import { GATE_DESK, GATE_DOOR, GATE_SEATS } from '../../data/gate.ts'
import { doorAtStart } from '../../sim/world/gateroom.ts'
import { C, face, HALF_H, HALF_W, Model, RISE, upright, type Decal, type G, type Point, type Post, type Side } from './iso.ts'
import { companySign, arrow, iconSign, mark, rr, type Icon } from './marks.ts'
import { person, STAFF, type Pose } from './people.ts'

/** Výška, ve které jezdí věci po pásu. */
export const BELT_Z = 0.27

export interface Options {
  airline?: Airline
  /** Posun pásu v polích, roste s časem. */
  move?: number
  /** Odkud do pásu vjíždí boční pás: po směru jízdy vpravo a vlevo. */
  right?: boolean
  left?: boolean
  /** Boxy u vratného bodu a prázdné boxy u vyzvednutí. */
  trays?: number
  filter?: Airline | null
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

/** Jedna šipka na pásu, hra je posouvá sama. */
export function beltArrow(g: G, rot: number): void {
  const m = new Model(-0.5, -0.5, 1, 1, rot)
  const o = m.at(0.5, 0.5, 0.26)
  const du = m.at(1.5, 0.5, 0.26)
  const dv = m.at(0.5, 1.5, 0.26)
  g.save()
  g.transform(du[0] - o[0], du[1] - o[1], dv[0] - o[0], dv[1] - o[1], o[0], o[1])
  arrow(g, 0, 0, 0, 0.2, C.arrow)
  g.restore()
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
      lane(m, 0, 1, flow)
      if (o.left) stub(m, 'left')
      if (o.right) stub(m, 'right')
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
      if (!merge && o.filter) {
        const f = o.filter
        // Značka filtru stojí na straně, kam vybraná společnost odbočí.
        const [u, v] = [[0.97, 0.94], [0.06, 0.94], [0.06, 0.06]][o.filterOut ?? 0]
        m.sprite(u, v, 0, 0.08, 1.2, (g) => companySign(g, f, 28, 13))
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
      m.box(0.96, 0.84, 0.26, 0.08, 0.16, 0.2, C.metal)
      post(m, 0.06, 0.05, 'drop')
      break

    case 'reclaim':
      lane(m, 0, 2, rollers(move))
      m.box(0, 0.9, 0.16, 2, 0.1, 0.1, C.light)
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
      staff(m, o, 'agent', 0.52, 1.24, 0, 0.12, 1.35, { dir: dirOf(m, 'v+'), work: o.work })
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

    case 'loader':
      lane(m, 0, 1, flow)
      m.box(1.04, 0.1, 0.1, 0.92, 0.8, 0.1, C.metal)
      m.box(1.04, 0.1, 0.2, 0.92, 0.06, 0.3, C.light)
      m.box(1.9, 0.16, 0.2, 0.06, 0.68, 0.3, C.light, { 'u+': (g, w, h) => brandBand(g, w, h, a) })
      m.box(1.04, 0.84, 0.2, 0.92, 0.06, 0.3, C.light, { 'v+': (g, w, h) => brandBand(g, w, h, a) })
      for (const u of [1.16, 1.68]) for (const v of [0.06, 0.88]) m.box(u, v, 0, 0.16, 0.06, 0.16, C.ink)
      if (a) {
        staff(m, o, 'loader', 0.5, 0.0, 0, 0.12, 1.35, { dir: dirOf(m, 'v+') })
        m.sprite(1.94, 0.04, 0, 0.08, 1.4, (g) => companySign(g, a, 40, 15))
      }
      break

    case 'gate':
      gate(m, o)
      break
  }
  return m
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

/** Čekárna: místnost otevřená na straně, odkud lidé přicházejí, se sedačkami, pultem a nástupními dveřmi. */
function gate(m: Model, o: Options): void {
  const a = o.airline
  const L = 4
  const W = 3
  const start = doorAtStart(m.rot)
  /** Těleso ve vzdálenosti `s` od stěny s dveřmi. */
  const box = (s: number, v: number, z: number, l: number, w: number, h: number, color: string, d: Partial<Record<Side, Decal>> = {}) =>
    m.box(start ? s : L - s - l, v, z, l, w, h, color, d)
  const at = (s: number) => (start ? s : L - s)
  const inward: Side = start ? 'u+' : 'u-'
  const outward: Side = start ? 'u-' : 'u+'

  m.box(0, 0, 0, L, W, 0.03, '#D0D6DA', {
    top: (g, w, h) => {
      rr(g, start ? 1.24 : 0.14, 0.14, w - 1.38, 1.98, 0.06, '#BFC8CF')
      if (a) { g.fillStyle = a.color; g.fillRect(0, h - 0.12, w, 0.12) }
    },
  })
  // Stěny dál od hráče jsou vyšší, bližší jen naznačí nízký sokl.
  const wall = (side: Side) => (dirOf(m, side as 'u+') > 1 ? 0.72 : 0.16)
  const T = 0.08
  m.box(0, 0, 0.03, L, T, wall('v-'), C.wall)
  box(L - T, T, 0.03, T, W - T, wall(inward), C.wall)
  box(0, T, 0.03, T, 0.42, wall(outward), C.wall)
  box(0, 1.4, 0.03, T, W - 1.4, wall(outward), C.wall)
  // Nástupní dveře.
  const { v: dv } = GATE_DOOR
  for (const v of [dv - 0.46, dv + 0.37]) box(0, v, 0.03, 0.14, 0.09, 1.36, C.dark)
  box(0.02, dv - 0.37, 0.03, 0.05, 0.74, 1.36, '#A9CBD6', {
    [inward]: (g: G, w: number, h: number) => { rr(g, w / 2 - 0.015, 0, 0.03, h, 0, C.dark); rr(g, 0.08, h * 0.12, w / 2 - 0.16, h * 0.8, 0.02, '#C6DEE5'); rr(g, w / 2 + 0.08, h * 0.12, w / 2 - 0.16, h * 0.8, 0.02, '#C6DEE5') },
  })
  box(0, dv - 0.5, 1.39, 0.18, 1, 0.26, a?.color ?? C.dark)
  if (!a) return
  m.sprite(at(0.09), dv, 1.65, 0.1, 0.8, (g) => {
    rr(g, -15, -15, 30, 15, 2.5, C.ink)
    rr(g, -13, -13, 11, 11, 2, a.color)
    mark(g, a.logo, -7.5, -7.5, 3.6)
    if (!o.number) return
    g.fillStyle = '#fff'
    g.font = '600 11px "Space Grotesk Variable", sans-serif'
    g.textAlign = 'center'; g.textBaseline = 'middle'
    g.fillText(String(o.number), 6.5, -7)
  })
  // Pult obsluhy vedle dveří.
  const { s: ds, v0, v1 } = GATE_DESK
  staff(m, o, 'agent', at(0.42), (v0 + v1) / 2, 0.03, 0.12, 1.35, { dir: dirOf(m, inward as 'u+'), work: o.work })
  box(ds - 0.12, v0, 0.03, 0.2, v1 - v0, 0.56, C.light, { [inward]: (g: G, w: number, h: number, dir: number) => brandFront(g, w, h, dir, a) })
  box(ds - 0.16, v0 - 0.04, 0.59, 0.28, v1 - v0 + 0.08, 0.05, C.pale)
  box(ds - 0.08, v0 + 0.1, 0.64, 0.05, 0.22, 0.18, C.dark)
  for (const seat of GATE_SEATS) chair(m, at(seat.s), seat.v, seat.look > 0 ? 'v+' : 'v-', '#5F6B7A')
}

/** Jedno pole bezpečnostní stěny, vede ve směru y. Je nízká, aby nezakryla dění za sebou. */
export function wallModel(x: number, y: number): Model {
  const m = new Model(x, y, 1, 1)
  m.box(0.34, 0, 0, 0.32, 1, 0.72, C.wall)
  return m
}
