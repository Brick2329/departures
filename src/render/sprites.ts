import { FILTER_ALERT } from '../sim/state.ts'
import { airlines, type Airline } from '../data/airlines.ts'
import { gameData } from '../data/game.ts'
import type { Kind } from '../data/objects.ts'
import { EMPTY, type Area, type Atlas, type Frame } from './atlas.ts'
import { beltSuitcase, tray, trayStack } from './iso/bags.ts'
import { C, face, Model, paint, project, type G, type Post, type Prim } from './iso/iso.ts'
import { bubble, rr } from './iso/marks.ts'
import { barrierModel, beltArrow, BELT_Z, NOBODY, objectModel, wallModel, type Options } from './iso/objects.ts'
import { busModel, carModel, lampModel, shelterModel, taxiSignModel } from './iso/road.ts'
import { LOOKS, person, STAFF, type Look, type Pose } from './iso/people.ts'
import { slice } from './iso/slice.ts'

/** Kolik poloh má křídlo točitých dveří, než se začne opakovat. */
export const DOOR_PHASES = 8
/** Křídla jsou čtyři, po čtvrtotáčce vypadají stejně. */
const DOOR_PERIOD = Math.PI / 2 / 0.9
/** Od jaké výšky je díl nad hlavou nebo nad věcí na pásu. */
const OVERHEAD: Partial<Record<Kind, number>> = { xray: 0.78, tunnel: 0.8, crossing: 0.86, frame: 1.5, check: 0.9, chute: 0.7, gate: 1.35, entrance: 1.2, loader: 0.92 }

/** Kus objektu v atlasu. Hloubka i poloha jsou vůči levému hornímu rohu objektu na mapě. */
export interface Part {
  key: number
  frame: Frame
  /** Rozsvícená podoba, kreslí se přes základní. */
  lit?: Frame
  /** Podoby pohyblivého dílu. */
  phases?: Frame[]
}

export interface ObjectSet {
  low: Part[]
  parts: Part[]
  staff: Post[]
}

export interface ObjectLook {
  kind: Kind
  rot: number
  flip: boolean
  airline: number
  filter: number
  filterOut: number
  number: number
  /** Roh pásu a kryty podjezdu, viz `Options`. */
  bend: number
  ends: number
  /** Úroveň vylepšení, jen když je na objektu vidět. */
  level: number
  /** Podoba obchodu. */
  variant: number
}

/** V kolika natočeních jede šipka zatáčkou. */
const ARROW_TURNS = 6

const PERSON: Area = [-34, -62, 34, 14]
/** Kresba ve fázi, kterou má člověk právě v kroku: stojí, nebo jeden ze čtyř kroků. */
const STEPS = 5

/** Všechny hotové obrázky hry. Co ještě není, to se nakreslí při prvním použití. */
export class Sprites {
  readonly atlas: Atlas
  private readonly objects = new Map<string, ObjectSet>()
  private people: Frame[] = []
  private arrows: Frame[] = []
  /** Obrázky, které se nakreslí do zásoby, až bude chvíle. */
  private jobs: (() => void)[] = []
  private readonly misc = new Map<string, Frame>()
  private readonly ready = new Set<number>()

  constructor(atlas: Atlas) {
    this.atlas = atlas
  }

  /** Zapomene hotové obrázky, po ztrátě grafické karty. */
  clear(): void {
    this.objects.clear()
    this.misc.clear()
    this.ready.clear()
    this.people = []
    this.arrows = []
    this.jobs = []
  }

  /** Kreslí do zásoby, dokud nevyprší čas. Volá se jednou za snímek. */
  work(ms: number): void {
    if (this.jobs.length === 0) return
    const end = performance.now() + ms
    while (this.jobs.length > 0 && performance.now() < end) this.jobs.pop()!()
  }

  /** Objedná do zásoby lidi a věci společnosti, aby hra při jejich příchodu nezaškubala. */
  prepare(airline: number): void {
    if (airline < 0 || this.ready.has(airline)) return
    this.ready.add(airline)
    const jobs: (() => void)[] = []
    for (let look = 0; look < LOOKS.length; look++) {
      for (const dir of [0, 2]) for (const hand of [false, true]) {
        for (const bag of [false, true]) for (const step of [-1, 0, 1, 3]) jobs.push(() => this.person(look, airline, dir, step, hand, bag, false))
        jobs.push(() => this.person(look, airline, dir, -1, hand, false, true))
      }
      for (const rot of [0, 1]) for (const luggage of [true, false]) jobs.push(() => this.tray(rot, look, luggage, airline))
      for (const dir of [0, 2]) jobs.push(() => this.spread(look, airline, dir))
    }
    for (let rot = 0; rot < 4; rot++) for (let shape = 0; shape < 3; shape++) jobs.push(() => this.suitcase(rot, shape, airline))
    if (this.ready.size === 1) {
      for (const dir of [0, 2]) for (const step of [-1, 0, 1, 3]) for (let trays = 0; trays <= 5; trays++) jobs.push(() => this.staff('porter', dir, { step, trays }))
      for (let rot = 0; rot < 4; rot++) for (let k = -ARROW_TURNS; k <= ARROW_TURNS; k++) jobs.push(() => this.arrow(rot, (k / ARROW_TURNS) * (Math.PI / 2)))
      for (let n = 1; n <= 20; n++) jobs.push(() => this.stack(0, 0.1, n), () => this.label(String(n), n < 3 ? C.queue : '#FFFFFF', C.ink))
      for (const kind of ['stuck', 'trays', 'alert'] as const) jobs.push(() => this.bubble(kind))
    }
    // Berou se od konce. Nejdřív to, co se objeví první.
    this.jobs.unshift(...jobs.reverse())
  }

  /** Zrcadlení (směry 1 a 2) si řeší ten, kdo kreslí. */
  person(look: number, airline: number, dir: number, step: number, hand: boolean, bag: boolean, sit: boolean): Frame {
    const back = dir > 1 ? 1 : 0
    // Mezi dvěma došlapy vypadá postava pokaždé stejně.
    if (step === 2) step = 0
    const id = ((((((look * airlines.length + airline) * 2 + back) * STEPS + step + 1) * 2 + (hand ? 1 : 0)) * 2 + (bag ? 1 : 0)) * 2) + (sit ? 1 : 0)
    return this.people[id] ??= this.bakePerson(LOOKS[look], airlines[airline], { dir: back ? 3 : 0, step, hand, bag, bagVariant: look % 3, sit })
  }

  staff(who: keyof typeof STAFF, dir: number, pose: Omit<Pose, 'dir'>): Frame {
    const back = dir > 1
    return this.once(`${who} ${back} ${pose.step} ${pose.work} ${pose.wand} ${pose.trays}`, () =>
      this.bakePerson(STAFF[who], NOBODY, { ...pose, dir: back ? 3 : 0 }))
  }

  private bakePerson(look: Look, a: Airline, pose: Pose): Frame {
    return this.atlas.bake((g) => person(g, look, a, pose), PERSON)
  }

  bubble(kind: 'stuck' | 'trays' | 'alert'): Frame {
    return this.once(`bubble ${kind}`, () => this.atlas.bake((g) => bubble(g, kind, 0), [-10, -16, 10, 6]))
  }

  /** `angle` je natočení v zatáčce, od -90 do 90 stupňů. */
  arrow(rot: number, angle = 0): Frame {
    const turn = Math.round((angle / (Math.PI / 2)) * ARROW_TURNS)
    return this.arrows[rot * 32 + turn + 16] ??= this.atlas.bake((g) => beltArrow(g, rot, (turn / ARROW_TURNS) * (Math.PI / 2)), [-20, -24, 20, 12])
  }

  /** Cestující v rámu s rozpaženýma rukama. */
  spread(look: number, airline: number, dir: number): Frame {
    const back = dir > 1
    return this.once(`spread ${look} ${airline} ${back}`, () => this.bakePerson(LOOKS[look], airlines[airline], { dir: back ? 3 : 0, spread: true }))
  }

  /** Díl pásek kolem fronty. */
  barrier(part: 'post' | 'x' | 'y'): Frame {
    return this.once(`barrier ${part}`, () => this.model(barrierModel(part)))
  }

  suitcase(rot: number, shape: number, airline: number): Frame {
    return this.once(`case ${rot} ${shape} ${airline}`, () => this.model(beltSuitcase(0, 0, BELT_Z, rot, shape, airlines[airline])))
  }

  /** Box s příručním zavazadlem podle podoby majitele, nebo se složenými věcmi. */
  tray(rot: number, look: number, luggage: boolean, airline: number): Frame {
    const variant = luggage ? LOOKS[look].variant : look % 3
    const type = luggage ? LOOKS[look].bag : 'things'
    return this.once(`tray ${rot % 2} ${type} ${variant} ${airline}`, () =>
      this.model(tray(0, 0, BELT_Z, rot % 2, { type, variant, airline: airlines[airline] })))
  }

  /** Prázdný box na cestě zpátky. */
  emptyTray(rot: number): Frame {
    return this.once(`empty ${rot % 2}`, () => this.model(tray(0, 0, BELT_Z, rot % 2, null)))
  }

  /** Hromádka prázdných boxů u vratného bodu nebo u vyzvednutí. */
  stack(rot: number, z: number, count: number): Frame {
    return this.once(`stack ${rot % 2} ${z} ${count}`, () => {
      const m = new Model(-0.5, -0.5, 1, 1, rot % 2)
      trayStack(m, 0.5, 0.5, z, count)
      return this.model(m)
    })
  }

  /** Poloprůhledné obarvení jednoho pole pásu. */
  tint(color: string): Frame {
    return this.once(`tint ${color}`, () => this.atlas.bake((g) => {
      g.globalAlpha = 0.6
      const m = new Model(-0.5, -0.5, 1, 1)
      face(g, [m.at(0.1, 0.1, 0.26), m.at(0.9, 0.1, 0.26), m.at(0.9, 0.9, 0.26), m.at(0.1, 0.9, 0.26)], color)
    }, [-34, -28, 34, 18]))
  }

  /** Štítek s textem, počátek uprostřed. */
  label(text: string, fill: string, ink: string): Frame {
    return this.once(`label ${text} ${fill}`, () => {
      const half = 6 + text.length * 4
      return this.atlas.bake((g) => {
        g.font = '600 11px "Inter Variable", sans-serif'
        const w = g.measureText(text).width + 9
        rr(g, -w / 2 - 1, -9, w + 2, 18, 5, ink)
        rr(g, -w / 2, -8, w, 16, 4, fill)
        g.fillStyle = ink
        g.textAlign = 'center'
        g.textBaseline = 'middle'
        g.fillText(text, 0, 0.6)
      }, [-half - 6, -12, half + 6, 12])
    })
  }

  wall(): ObjectSet {
    return this.set('wall', () => wallModel(0, 0), 9)
  }

  object(o: ObjectLook): ObjectSet {
    const id = [o.kind, o.rot, o.flip ? 1 : 0, o.airline, o.kind === 'splitter' ? `${o.filter} ${o.filterOut}` : '', o.number, o.bend, o.ends, o.level, o.variant].join(' ')
    const make = (extra: Options) => objectModel(o.kind, 0, 0, o.rot, o.flip, {
      airline: airlines[o.airline], filter: airlines[o.filter] ?? null, filterOut: o.filterOut, number: o.number,
      filterAlert: o.filter === FILTER_ALERT, level: o.level, variant: o.variant,
      bend: o.bend, ends: o.ends, bare: true, ...extra,
    })
    return this.set(id, make, OVERHEAD[o.kind] ?? 9, o.kind)
  }

  /** Co stojí u příjezdové cesty. */
  roadside(what: 'taxi' | 'bus' | 'shelter' | 'sign' | 'lamp'): ObjectSet {
    const make = { taxi: () => carModel('#D9DCDB', true, false), bus: busModel, shelter: shelterModel, sign: taxiSignModel, lamp: lampModel }[what]
    return this.set(`road ${what}`, make, 9)
  }

  /** Auto, které kolem jen projíždí. */
  car(shade: number, front: boolean): Frame {
    return this.once(`car ${shade} ${front}`, () => this.model(carModel(['#C3C9CE', '#8D969F', '#DADDD9'][shade], false, front)))
  }

  /** Celý objekt v jednom kuse pro průhledný náhled stavby, v dílech by prosvítaly spáry. */
  preview(kind: Kind, rot: number, flip: boolean, bend = 0, variant = 0): Frame {
    return this.once(`preview ${kind} ${rot} ${flip} ${bend} ${variant}`, () => this.model(objectModel(kind, 0, 0, rot, flip, { bare: true, bend, variant })))
  }

  /** Rozřeže objekt na díly. Svítící stav se uloží jen u dílů, na kterých je vidět. */
  private set(id: string, make: (extra: Options) => Model, over: number, kind?: Kind): ObjectSet {
    const known = this.objects.get(id)
    if (known) return known
    const model = make({})
    const dark = slice(model.prims, over)
    const lights = kind === 'xray' || kind === 'counter' || kind === 'frame' || kind === 'check' || kind === 'shop'
    const lit = lights ? slice(make({ active: true, glow: 1 }).prims, over) : null
    const area = areaOf(model.prims)
    const size = kind ? gameData.objects[kind] : { length: 1, width: 1 }
    const part = (key: number, draw: (g: G) => void, on: ((g: G) => void) | null | undefined, clip?: [number, number]): Part => {
      const box: Area = clip ? [Math.max(area[0], clip[0]), area[1], Math.min(area[2], clip[1]), area[3]] : area
      const frame = this.atlas.bake(draw, box)
      const bright = on ? this.atlas.bake(on, box, frame) : frame
      return bright === frame ? { key, frame } : { key, frame, lit: bright }
    }
    const set: ObjectSet = {
      low: dark.low ? [part((size.length + size.width) / 2, dark.low, lit?.low)] : [],
      parts: dark.pieces.map((p, i) => part(p.key, p.draw, lit?.pieces[i].draw, p.clip)).filter((p) => p.frame !== EMPTY),
      staff: model.staff,
    }
    if (kind === 'entrance') {
      // Křídla se točí, u ostatních dílů vyjde pokaždé stejný obrázek.
      const all = Array.from({ length: DOOR_PHASES }, (_, k) => slice(make({ move: (k / DOOR_PHASES) * DOOR_PERIOD }).prims, over).pieces)
      set.parts.forEach((p, i) => { p.phases = all.map((pieces) => this.atlas.bake(pieces[i].draw, area, p.frame)) })
    }
    this.objects.set(id, set)
    return set
  }

  private model(m: Model): Frame {
    return this.atlas.bake((g) => paint(g, m.prims), areaOf(m.prims))
  }

  private once(id: string, make: () => Frame): Frame {
    let f = this.misc.get(id)
    if (!f) this.misc.set(id, f = make())
    return f
  }
}

/** Plocha na obrazovce, do které se díly vejdou, i s cedulemi nad nimi. */
export function areaOf(prims: Prim[]): Area {
  const a: Area = [Infinity, Infinity, -Infinity, -Infinity]
  for (const p of prims) {
    const side = p.flat ? 44 : 2
    const up = p.flat ? 76 : 2
    a[0] = Math.min(a[0], project(p.x0, p.y1)[0] - side)
    a[1] = Math.min(a[1], project(p.x0, p.y0, p.flat ? p.z0 : p.z1)[1] - up)
    a[2] = Math.max(a[2], project(p.x1, p.y0)[0] + side)
    a[3] = Math.max(a[3], project(p.x1, p.y1, p.z0)[1] + (p.flat ? 16 : 2))
  }
  return a
}
