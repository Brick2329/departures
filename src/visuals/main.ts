import '@fontsource-variable/space-grotesk'
import '@fontsource-variable/inter'
import '@fontsource/ibm-plex-mono/500.css'
import '../ui/style.css'
import './visuals.css'
import { airlines, type Airline } from '../data/airlines.ts'
import { gameData } from '../data/game.ts'
import type { Kind } from '../data/objects.ts'
import { BAG_NAMES, beltSuitcase, handBag, HAND_BAGS, suitcase, tray, VARIANTS } from '../render/iso/bags.ts'
import { face, Model, paint, project, type G, type Prim } from '../render/iso/iso.ts'
import { BELT_Z, chair, objectModel, wallModel, workPhase, type Options } from '../render/iso/objects.ts'
import { LOOKS, person, STAFF, type Look, type Pose } from '../render/iso/people.ts'
import { busModel, carModel, lampModel, shelterModel } from '../render/iso/road.ts'
import { SHOP_LOOKS } from '../render/iso/shops.ts'
import { gateSpot } from '../data/gate.ts'
import { gateToMap } from '../sim/world/gateroom.ts'
import { button, byId, el, logo } from '../ui/dom.ts'
import { NAMES } from '../ui/names.ts'
import { Live, LIVE_H, LIVE_W } from './live.ts'

const DENSITY = Math.max(2, window.devicePixelRatio)
let airline: Airline = airlines[0]
let time = 0

type Painter = (g: G) => void

/** Plátno s vlastním měřítkem. Překreslí se po změně společnosti, animované i průběžně. */
class Board {
  readonly canvas = el('canvas')
  readonly animated: boolean
  visible = false
  private readonly draw: Painter
  private readonly scale: number

  constructor(w: number, h: number, scale: number, draw: Painter, animated = false) {
    this.draw = draw
    this.scale = scale * DENSITY
    this.animated = animated
    this.canvas.width = w * DENSITY
    this.canvas.height = h * DENSITY
    this.canvas.style.width = `${w}px`
    boards.set(this.canvas, this)
    watcher.observe(this.canvas)
  }

  paint(): void {
    const g = this.canvas.getContext('2d')!
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.clearRect(0, 0, this.canvas.width, this.canvas.height)
    g.scale(this.scale, this.scale)
    this.draw(g)
  }
}

const boards = new Map<Element, Board>()
const watcher = new IntersectionObserver((list) => {
  for (const e of list) {
    const b = boards.get(e.target)!
    b.visible = e.isIntersecting
    if (b.visible) b.paint()
  }
}, { rootMargin: '200px' })

const at = (g: G, x: number, y: number, draw: Painter) => { g.save(); g.translate(x, y); draw(g); g.restore() }
const walk = () => Math.floor(time * 6) % 4

function card(code: string, name: string, ...canvases: Board[]): HTMLElement {
  return el('figure', {}, ...canvases.map((b) => b.canvas), el('figcaption', {}, el('b', {}, code), name))
}

function tiles(g: G, l: number, w: number): void {
  for (let x = 0; x < l; x++) for (let y = 0; y < w; y++) {
    face(g, [project(x + 0.02, y + 0.02), project(x + 0.98, y + 0.02), project(x + 0.98, y + 0.98), project(x + 0.02, y + 0.98)], '#D9DDD7')
  }
}

// Cestující
LOOKS.forEach((look, i) => {
  byId('people').append(card(`P${i + 1}`, look.name, new Board(178, 150, 1, (g) => {
    const pose = (dir: number): Pose => ({ dir, step: walk(), hand: true, bag: false, bagVariant: i % 3 })
    at(g, 58, 134, (c) => { c.scale(2.45, 2.45); person(c, look, airline, pose(0)) })
    at(g, 148, 62, (c) => person(c, look, airline, pose(3)))
    at(g, 148, 130, (c) => person(c, look, airline, { ...pose(1), step: -1 }))
  }, true)))
})

const line = (scale: number) => new Board(12 * 62 * scale + 20, 4 * 60 * scale + 14, scale, (g) => {
  airlines.forEach((a, row) => LOOKS.forEach((look, i) => at(g, 34 + i * 62, 52 + row * 60, (c) =>
    person(c, look, a, { dir: (i + row) % 4, step: walk(), hand: true, bag: (i + row) % 4 === 0, bagVariant: i % 3 }))))
}, true)
byId('crowd').append(line(1).canvas)
byId('far').append(line(0.5).canvas)

// Personál a stavy
const staff: [string, Look, Pose, string][] = [
  ['S1', STAFF.agent, { dir: 0 }, STAFF.agent.name], ['S2', STAFF.guard, { dir: 0, wand: 0 }, STAFF.guard.name],
  ['S3', STAFF.operator, { dir: 0, sit: true }, STAFF.operator.name], ['S4', STAFF.porter, { dir: 0, trays: 5 }, STAFF.porter.name],
  ['S5', STAFF.loader, { dir: 0 }, STAFF.loader.name],
  ['S6', LOOKS[1], { dir: 0, hand: true, mood: 'stuck' }, 'Nemá kam jít'], ['S7', LOOKS[3], { dir: 0, hand: true, mood: 'trays' }, 'Čeká na boxy'],
  ['S8', LOOKS[0], { dir: 0, hand: true, sit: true }, 'Sedí v čekárně'],
]
const WALKS = [STAFF.porter, STAFF.loader]
for (const [code, look, pose, name] of staff) {
  byId('staff').append(card(code, name, new Board(178, 166, 1, (g) => {
    const live = { ...pose, step: WALKS.includes(look) ? walk() : -1, work: look === STAFF.agent ? workPhase(time) : undefined, wand: pose.wand === undefined ? undefined : 0.5 + 0.5 * Math.sin(time * 4) }
    const draw = (x: number, y: number, scale: number, dir: number) => at(g, x, y, (c) => {
      c.scale(scale, scale)
      if (!pose.sit) { person(c, look, airline, { ...live, dir }); return }
      const m = new Model(-0.5, -0.5, 1, 1)
      chair(m, 0.5, 0.5, (['u+', 'v+', 'u-', 'v-'] as const)[dir], look === STAFF.operator ? '#343D4B' : '#5F6B7A')
      m.sprite(0.5, 0.5, 0.03, 0.2, 1.1, (k) => person(k, look, airline, { ...live, dir }))
      paint(c, m.prims)
    })
    draw(62, 152, 2.6, 0)
    draw(142, 72, 1, 3)
    draw(142, 144, 1, 1)
  }, true)))
}

// Zavazadla
let z = 0
for (const type of HAND_BAGS) {
  byId('bags').append(card(`Z${++z}`, `${BAG_NAMES[type]}, 3 tvary`, new Board(178, 92, 1, (g) => {
    for (let v = 0; v < VARIANTS; v++) at(g, 32 + v * 56, 76, (c) => { c.scale(3, 3); handBag(c, type, v, airline) })
  })))
}
byId('bags').append(card(`Z${++z}`, 'Odbavený kufr, 3 tvary', new Board(178, 92, 1, (g) => {
  for (let v = 0; v < VARIANTS; v++) at(g, 30 + v * 58, 84, (c) => { c.scale(2.9, 2.9); suitcase(c, v, airline) })
})))
const onBelt = (g: G, x: number, y: number, scale: number, rot: number, items: Prim[]) => at(g, x, y, (c) => {
  c.scale(scale, scale)
  paint(c, [...objectModel('belt', 0, 0, rot, false, { move: 0.25 }).prims, ...items])
})
byId('bags').append(card(`Z${++z}`, 'Kufr na pásu, oba směry', new Board(178, 92, 1, (g) => {
  onBelt(g, 48, 46, 1.25, 0, beltSuitcase(0.5, 0.5, BELT_Z, 0, 0, airline).prims)
  onBelt(g, 132, 46, 1.25, 1, beltSuitcase(0.5, 0.5, BELT_Z, 1, 1, airline).prims)
})))
byId('bags').append(card(`Z${++z}`, 'Box se zavazadlem a s věcmi', new Board(178, 92, 1, (g) => {
  onBelt(g, 48, 46, 1.25, 0, tray(0.5, 0.5, BELT_Z, 0, { type: 'backpack', variant: 0, airline }).prims)
  onBelt(g, 132, 46, 1.25, 1, tray(0.5, 0.5, BELT_Z, 1, { type: 'things', variant: 1, airline }).prims)
})))
byId('bags').append(card(`Z${++z}`, 'Prázdný box', new Board(178, 92, 1, (g) => {
  onBelt(g, 90, 46, 1.25, 0, tray(0.5, 0.5, BELT_Z, 0, null).prims)
})))
byId('bagrow').append(new Board(1040, 4 * 48 + 10, 1, (g) => {
  airlines.forEach((a, row) => {
    const y = 34 + row * 48
    HAND_BAGS.forEach((type, k) => { for (let v = 0; v < 3; v++) at(g, 20 + (k * 3 + v) * 28, y, (c) => handBag(c, type, v, a)) })
    for (let v = 0; v < 3; v++) at(g, 372 + v * 34, y + 2, (c) => suitcase(c, v, a))
    for (let v = 0; v < 3; v++) onBelt(g, 510 + v * 74, y - 10, 1, v % 2, beltSuitcase(0.5, 0.5, BELT_Z, v % 2, v, a).prims)
    ;[...HAND_BAGS, 'things' as const].slice(0, 4).forEach((type, k) =>
      onBelt(g, 740 + k * 74, y - 10, 1, k % 2, tray(0.5, 0.5, BELT_Z, k % 2, { type, variant: k % 3, airline: a }).prims))
  })
}).canvas)

// Objekty
const NOTES: Partial<Record<Kind, string>> = {
  entrance: 'Prosklené točité dveře, křídla se otáčejí', counter: 'Pracovník za pultem, vedle váha, za ním pás. Zabírá 2×2 pole', deposit: 'Válečky a šipka dolů do boxu',
  xray: 'Při skenování svítí zelené světlo zevnitř, obsluha sedí u obrazovky. Zabírá 3×2 pole', frame: 'Vedle stojí pracovník s ručním detektorem. Zabírá 1×2 pole. Cestující v něm chvíli stojí s rozpaženýma rukama', reclaim: 'Válečky a šipka nahoru, prázdné boxy se vrší na konci',
  returns: 'Výška sloupce ukazuje zásobu', gate: 'Čekárna s 20 sedačkami. Pult a dveře jsou u vnější stěny, tubus vede k letadlu. Volný gate je prázdný', merger: 'Šipky se sbíhají', splitter: 'Šipky se rozbíhají, cedule ukazuje filtr',
  crossing: 'Dva pásy pod společnou stříškou', tunnel: 'Vznikne sám, když pás kufrů přejede stěnu', loader: 'Nákladový otvor vedle gatu, venku čeká vozík', underpass: 'Pás vede pod podlahou, lidé přejdou po krytu',
  shop: 'Bez dveří, lidé vejdou dovnitř. Vzadu regály a pokladna, čtyři podoby se střídají samy. Zabírá 2×2 pole', check: 'Kontrolka na oblouku svítí žlutě, když pracovník prověřuje podezřelý box. Zabírá 2×2 pole', search: 'Rohož se zástěnou, cestující stojí před pracovníkem', chute: 'Vznikne sám, když pás vede přes stěnu zpátky do haly',
}
const ORDER: Kind[] = ['entrance', 'counter', 'deposit', 'returns', 'xray', 'reclaim', 'frame', 'gate', 'tunnel', 'loader', 'belt', 'underpass', 'merger', 'splitter', 'crossing', 'shop', 'check', 'search', 'chute']

/** Objekt vycentrovaný na bod, s kusem stěny u průchodů. */
function place(g: G, kind: Kind, rot: number, options: Options): void {
  const def = gameData.objects[kind]
  const across = rot % 2 === 1
  const l = across ? def.width : def.length
  const w = across ? def.length : def.width
  const [cx, cy] = project(l / 2, w / 2, 0.4)
  g.translate(-cx, -cy)
  tiles(g, l, w)
  const list = [...objectModel(kind, 0, 0, rot, false, options).prims]
  if (def.zone === 'wall' && rot % 2 === 0) {
    const x = rot === 2 ? 0 : Math.floor(def.length / 2)
    list.push(...wallModel(x, -1).prims, ...wallModel(x, def.width).prims)
  }
  if (kind === 'gate' && options.airline) {
    // Pár čekajících, aby bylo vidět sezení. Skutečné obsazování ukazuje živá ukázka.
    const box = { ...def, x: 0, y: 0 }
    for (const n of [0, 2, 3, 5, 6, 8, 11, 18, 21]) {
      const spot = gateSpot(n)
      const [px, py] = gateToMap(box, spot.s, spot.v)
      list.push(...sitter(px, py, LOOKS[n % LOOKS.length], options.airline!, spot.look === 0 ? 0 : spot.look > 0 ? 1 : 3, spot.sit))
    }
  }
  paint(g, list)
}

function sitter(x: number, y: number, look: Look, a: Airline, dir: number, sit: boolean): Prim[] {
  return new Model(x - 0.5, y - 0.5, 1, 1).sprite(0.5, 0.5, 0.04, 0.2, 1.2, (g) => person(g, look, a, { dir, sit, hand: true })).prims
}

ORDER.forEach((kind, i) => {
  const options = (): Options => ({ airline, move: time, trays: kind === 'reclaim' ? 6 : 14, filter: kind === 'splitter' ? airline : null, filterOut: 1, number: 1, active: time % 9 < 6, work: time % 9 < 6 ? workPhase(time) : undefined })
  const fixed = gameData.objects[kind].zone === 'wall' || gameData.objects[kind].fixed
  const square = ['counter', 'shop', 'check'].includes(kind)
  const big = kind === 'gate' ? [1.15, 360] : [2, 230]
  byId('objects').append(card(`B${i + 1}`, `${NAMES[kind]}. ${NOTES[kind] ?? 'Šipky jedou ve směru pohybu'}`,
    new Board(458, big[1], 1, (g) => at(g, 229, big[1] / 2 + 14, (c) => { c.scale(big[0], big[0]); place(c, kind, kind === 'chute' ? 2 : 0, options()) }), true),
    ...(fixed ? [] : [new Board(458, square ? 240 : 120, 1, (g) => {
      for (let rot = 0; rot < 4; rot++) {
        const [x, y] = square ? [140 + (rot % 2) * 180, 72 + Math.floor(rot / 2) * 112] : [58 + rot * 114, 66]
        at(g, x, y, (c) => place(c, kind, rot, { ...options(), variant: rot }))
      }
    }, true)])))
})
// Obchody z přední strany a co stojí u příjezdové cesty
byId('shops').append(new Board(960, 210, 1, (g) => {
  SHOP_LOOKS.forEach((_, variant) => at(g, 120 + variant * 240, 120, (c) => { c.scale(1.6, 1.6); place(c, 'shop', 0, { variant, work: workPhase(time) }) }))
}, true).canvas)
byId('road').append(new Board(960, 190, 1, (g) => {
  const models = [carModel('#D9DCDB', true, false), carModel('#C3C9CE', false, true), busModel(), shelterModel(), lampModel()]
  models.forEach((m, i) => at(g, [120, 270, 470, 700, 860][i], [80, 80, 60, 80, 110][i], (c) => { c.scale(1.4, 1.4); paint(c, m.prims) }))
}).canvas)
byId('branded').append(new Board(960, 560, 1, (g) => {
  airlines.forEach((a, i) => {
    const [x, y] = [(i % 2) * 480, Math.floor(i / 2) * 280]
    at(g, x + 260, y + 90, (c) => place(c, 'gate', 0, { airline: a, number: i + 1 }))
    at(g, x + 70, y + 120, (c) => place(c, 'counter', 0, { airline: a }))
    at(g, x + 150, y + 220, (c) => place(c, 'loader', 0, { airline: a }))
  })
}).canvas)

// Živá ukázka
const live = new Live()
const liveCanvas = byId('live') as HTMLCanvasElement
let zoom = 1
function setZoom(v: number): void {
  zoom = v
  liveCanvas.width = LIVE_W * v * DENSITY
  liveCanvas.height = LIVE_H * v * DENSITY
  liveCanvas.style.width = `${LIVE_W * v}px`
  zooms.forEach((b, i) => b.setAttribute('aria-pressed', String(ZOOMS[i][0] === v)))
}
const ZOOMS: [number, string][] = [[0.5, 'Oddáleno'], [1, 'Herní velikost'], [2, 'Zvětšeno 2×']]
const zooms = ZOOMS.map(([v, name]) => button(name, () => setZoom(v)))
byId('zoom').append(...zooms)
setZoom(1)
let liveVisible = true
new IntersectionObserver(([e]) => { liveVisible = e.isIntersecting }).observe(liveCanvas)

// Přepínače
const picks = airlines.map((a) => {
  const b = button(logo(a), () => {
    airline = a
    picks.forEach((p, i) => p.setAttribute('aria-pressed', String(airlines[i] === a)))
    for (const board of boards.values()) if (board.visible) board.paint()
  })
  b.append(a.name)
  b.setAttribute('aria-pressed', String(a === airline))
  return b
})
byId('airlines').append(...picks)
const SIGHTS: [string, string][] = [['', 'Běžný zrak'], ['deutan', 'Deuteranopie'], ['protan', 'Protanopie'], ['gray', 'Šedá']]
const sights = SIGHTS.map(([id, name], i) => {
  const b = button(name, () => {
    document.body.dataset.sight = id
    sights.forEach((s, k) => s.setAttribute('aria-pressed', String(i === k)))
  })
  b.setAttribute('aria-pressed', String(i === 0))
  return b
})
byId('sight').append(...sights)

let last = performance.now()
let nextBoards = 0
function frame(now: number): void {
  const dt = (now - last) / 1000
  last = now
  time += Math.min(dt, 0.2)
  if (liveVisible) {
    live.advance(dt)
    const g = liveCanvas.getContext('2d')!
    g.setTransform(zoom * DENSITY, 0, 0, zoom * DENSITY, 0, 0)
    g.clearRect(0, 0, LIVE_W, LIVE_H)
    g.translate(14 * 32 + 20, 64)
    live.draw(g)
  }
  // Kartám stačí pomalejší překreslování.
  if (now > nextBoards) {
    nextBoards = now + 80
    for (const b of boards.values()) if (b.visible && b.animated) b.paint()
  }
  requestAnimationFrame(frame)
}
await document.fonts.ready
requestAnimationFrame(frame)

