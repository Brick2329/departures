import type { GameData } from '../data/game.ts'
import type { Kind } from '../data/objects.ts'
import { AIRLINE_SHIFT, CARRIES, FACES, HAS_BAG, HAS_LUGGAGE, HEADER, IS_ALERT, IS_BAG, IS_EMPTY, LOOK_SHIFT, NEEDS_TRAYS, SITS, SPREADS, STRIDE, STUCK, WEIGHS } from '../sim/snapshot.ts'
import { accessDir, DX, DY } from '../sim/world/geometry.ts'
import { loadOf } from '../ui/load.ts'
import { FRAME_MS, type MapObject, type ObjectStatus } from '../worker/protocol.ts'
import type { Frame } from './atlas.ts'
import type { Batch } from './batch.ts'
import { C, HALF_H, HALF_W, RISE, type Post } from './iso/iso.ts'
import { BELT_Z, bendPoint, workPhase } from './iso/objects.ts'
import { ROAD, ROAD_BEYOND } from './iso/road.ts'
import { DOOR_PHASES, type ObjectLook, type ObjectSet, type Part, type Sprites } from './sprites.ts'
import { Track } from './tracks.ts'

/** O kolik déle než jeden snímek trvá přesun, aby se obraz při malém zpoždění nezastavil. */
const SLACK = 1.15
/** Kolikrát noha došlápne na jedno pole. */
const STEPS_PER_TILE = 3.5
/** Kolik polí za vteřinu ujede pás, jeho šipky jedou stejně. */
const ARROW_STEP = 0.5
/** Nejvyšší kresba sahá tolik bodů nad místo, kde stojí. */
const TALL = 130
const TICKS = 20

/** Objekt na mapě a jeho okamžitý stav. */
interface Body {
  o: MapObject
  set: ObjectSet
  x: number
  y: number
  depth: number
  busy: boolean
  /** Váha: 0 nic, 1 váží, 2 a víc = leží na ní kufr daného tvaru. */
  load: number
  /** Hodnoty minulého snímku, podle nich se pozná událost. */
  was: number
  worked: boolean
  /** Plynulé rozsvěcení 0–1. */
  glow: number
  trays: number
  /** Kdy stavba dosedne na místo, 0 = už stojí. */
  born: number
}

/** Jak dlouho nová stavba dosedá (ms) a o kolik se opozdí každá další z téhož tahu. */
const LAND_MS = 230
const LAND_STEP = 14

/** Díl objektu na svém místě. Seznam je seřazený podle hloubky. */
interface Placed { key: number; x: number; y: number; part: Part; body: Body | null }

/** Rovný úsek pásu, po kterém jedou šipky. */
interface Lane { x: number; y: number; rot: number; length: number; fadeIn: boolean; fadeOut: boolean; bend: number; speed: number }

interface Badge { x: number; y: number; frame: Frame }

/** Objekt, který se teprve staví. */
export interface Preview { kind: Kind; x: number; y: number; rot: number; flip: boolean; ok: boolean; bend?: number; look?: number }

/** Druhy, po kterých jedou stejné šipky. */
const ARROWED: Kind[] = ['belt', 'counter', 'xray', 'tunnel', 'loader', 'check', 'chute']

export interface Bounds { left: number; top: number; right: number; bottom: number }

/** Směr na obrazovce, který vznikne zrcadlením kresby směru 0 nebo 3. */
const mirrored = (dir: number) => dir === 1 || dir === 2

/**
 * Skládá obraz z hotových kusů. Díly objektů jsou seřazené dopředu, lidé a věci se seřadí každý
 * snímek a obojí se slije dohromady.
 */
export class Scene {
  readonly people = new Track()
  readonly items = new Track()
  readonly porters = new Track()
  private readonly sprites: Sprites
  private data!: GameData
  private bodies = new Map<number, Body>()
  private low: Placed[] = []
  private parts: Placed[] = []
  private keys = new Float32Array(0)
  /** Pole, kde pás vede pod podlahou: bit 1 kryt nad vjezdem, 2 nad výjezdem, 4 vždy, výš je směr jízdy. */
  private below = new Uint8Array(0)
  private lanes: Lane[] = []
  private badges: Badge[] = []
  private previews: Preview[] = []
  private frame = 1
  private at = 0
  private tick0 = 0
  private tick1 = 0
  private last = 0
  /** Po načtení jiné mapy stavby prostě stojí. */
  private fresh = true
  /** Bez ozdobných animací. */
  calm = false

  // Pohyblivé věci jednoho snímku.
  private n = 0
  private order = new Float64Array(1024)
  private readonly dynFrame: Frame[] = []
  private dynX = new Float32Array(1024)
  private dynY = new Float32Array(1024)
  private dynMirror = new Uint8Array(1024)
  private dynAlpha = new Float32Array(1024)

  constructor(sprites: Sprites) {
    this.sprites = sprites
  }

  /** Po načtení jiné hry se staré polohy nesmí míchat s novými. */
  reset(): void {
    this.frame += 2
    this.fresh = true
  }

  setMap(data: GameData, objects: MapObject[]): void {
    this.data = data
    const before = this.bodies
    this.bodies = new Map()
    this.low = []
    this.parts = []
    this.lanes = []
    this.below = new Uint8Array(data.map.width * data.map.height)
    const { width, height, wallX } = data.map
    const at = new Map<number, MapObject>()
    for (const o of objects) for (const t of o.tiles) at.set(t, o)
    let gates = 0
    const now = performance.now()
    let landed = 0
    for (const o of objects) {
      this.sprites.prepare(o.airline)
      const set = this.sprites.object(lookOfObject(o, o.kind === 'gate' ? ++gates : 0, at, width))
      const old = before.get(o.id)
      const body: Body = {
        o, set, x: (o.x - o.y) * HALF_W, y: (o.x + o.y) * HALF_H, depth: o.x + o.y,
        busy: false, load: old?.load ?? 0, was: old?.load ?? 0, worked: old?.busy ?? false, glow: old?.glow ?? 0, trays: old?.trays ?? 0,
        born: old ? (old.o.level === o.level ? old.born : now) : this.fresh || this.calm ? 0 : now + Math.min(500, landed++ * LAND_STEP),
      }
      this.bodies.set(o.id, body)
      this.place(set, body, body.x, body.y, body.depth)
      this.addLane(o, at, width)
      if (o.kind === 'underpass') this.below[o.tiles[0]] = lookOfObject(o, 0, at, width).ends | 4 | (o.rot << 3)
      if (o.lane.length > 0) this.addBarrier(o, width)
    }
    this.addRoadside(objects.filter((o) => o.kind === 'entrance').map((o) => o.y), height)
    const wall = this.sprites.wall()
    for (let y = 0; y < height; y++) {
      if (!at.has(y * width + wallX)) this.place(wall, null, (wallX - y) * HALF_W, (wallX + y) * HALF_H, wallX + y)
    }
    this.fresh = false
    this.low.sort((a, b) => a.key - b.key)
    this.parts.sort((a, b) => a.key - b.key)
    this.keys = Float32Array.from(this.parts, (p) => p.key)
  }

  private place(set: ObjectSet, body: Body | null, x: number, y: number, depth: number): void {
    for (const part of set.low) this.low.push({ key: depth + part.key, x, y, part, body })
    for (const part of set.parts) this.parts.push({ key: depth + part.key, x, y, part, body })
  }

  /** Taxíky, autobus a lampy před vchody. Úseky mezi přechody se střídají, taxi a autobus. */
  private addRoadside(doors: number[], height: number): void {
    const put = (what: Parameters<Sprites['roadside']>[0], x: number, y: number) =>
      this.place(this.sprites.roadside(what), null, (x - y) * HALF_W, (x + y) * HALF_H, x + y)
    const edges = [-3, ...doors.sort((a, b) => a - b), height + 3]
    for (let k = 0; k + 1 < edges.length; k++) {
      const from = edges[k] + (k > 0 ? 1.6 : 0)
      const to = edges[k + 1] - 0.6
      if (k % 2 === 0) {
        for (let y = to - 2.1, n = 0; y >= from && n < 3; y -= 2.4, n++) put('taxi', -ROAD.bay + 0.15, y)
        put('sign', -ROAD.walk - 0.2, to - 0.5)
      } else if (to - from > 4.2) {
        put('bus', -ROAD.bay + 0.05, from)
        put('shelter', -1.25, from + 0.9)
      }
      put('lamp', -ROAD.end + 0.1, (from + to) / 2)
    }
  }

  /** Pásky kolem fronty: hrany polí mimo průchod, vjezd a místa u stanice. */
  private addBarrier(o: MapObject, width: number): void {
    const order = new Map(o.lane.map((t, k) => [t, k]))
    const edges = new Map<string, ['x' | 'y', number, number]>()
    const posts = new Map<string, [number, number]>()
    o.lane.forEach((t, k) => {
      const [x, y] = [t % width, Math.floor(t / width)]
      for (let d = 0; d < 4; d++) {
        const nx = x + DX[d]
        const n = nx < 0 || nx >= width ? -1 : t + DX[d] + DY[d] * width
        const other = order.get(n)
        if (other !== undefined ? Math.abs(other - k) === 1 : n === o.mouth ? k === o.lane.length - 1 : k === 0 && o.spots.includes(n)) continue
        const [ex, ey] = [x + (d === 0 ? 1 : 0), y + (d === 1 ? 1 : 0)]
        const part = d % 2 ? 'x' : 'y'
        edges.set(`${part} ${ex} ${ey}`, [part, ex, ey])
        for (const [px, py] of [[ex, ey], [ex + (d % 2), ey + 1 - (d % 2)]]) posts.set(`${px} ${py}`, [px, py])
      }
    })
    const put = (frame: Frame, x: number, y: number, key: number) =>
      this.parts.push({ key, x: (x - y) * HALF_W, y: (x + y) * HALF_H, part: { key: 0, frame }, body: null })
    for (const [part, x, y] of edges.values()) put(this.sprites.barrier(part), x, y, x + y + 0.5)
    for (const [x, y] of posts.values()) put(this.sprites.barrier('post'), x, y, x + y + 0.01)
  }

  private addLane(o: MapObject, at: Map<number, MapObject>, width: number): void {
    const length = this.data.objects[o.kind].length
    // Spojka, rozdělovač a křížení mají vlastní šipky, odkládání a výdej válečky.
    if (!ARROWED.includes(o.kind)) return
    const first = o.tiles[0]
    const last = o.tiles[length - 1]
    const bend = bendOf(o)
    // Pole objektu jdou po směru pásu, první je vjezd.
    const joins = (t: number, d: number, ahead: boolean) => {
      const x = (t % width) + DX[d]
      const n = x < 0 || x >= width ? undefined : at.get(t + DX[d] + DY[d] * width)
      if (n === undefined || !ARROWED.includes(n.kind)) return false
      return ahead ? n.rot === o.rot || (bendOf(n) !== 0 && n.feed === o.rot) : n.rot === (d + 2) % 4
    }
    this.lanes.push({
      x: (first % width) + 0.5, y: Math.floor(first / width) + 0.5, rot: o.rot, length: o.kind === 'loader' ? 0.8 : length, bend,
      speed: (o.kind === 'belt' || o.kind === 'chute') && o.level > 0 ? 1 / (this.data.upgrades[o.kind]?.[o.level - 1]?.time ?? 1) : 1,
      fadeIn: !joins(first, bend !== 0 ? (o.feed + 2) % 4 : (o.rot + 2) % 4, false), fadeOut: o.kind === 'loader' || !joins(last, o.rot, true),
    })
  }

  read(buffer: ArrayBuffer): void {
    const s = new Float32Array(buffer)
    const now = performance.now()
    const t = this.progress(now)
    this.tick0 += (this.tick1 - this.tick0) * t
    if (s[0] < this.tick1 || s[0] - this.tick1 > 200) this.tick0 = s[0]
    this.tick1 = s[0]
    this.at = now
    this.frame++
    let o = HEADER
    this.people.read(s, o, s[1], this.frame, t)
    this.items.read(s, o += s[1] * STRIDE, s[2], this.frame, t)
    this.porters.read(s, o += s[2] * STRIDE, s[3], this.frame, t)
    o += s[3] * STRIDE
    for (const b of this.bodies.values()) { b.was = b.load; b.worked = b.busy; b.busy = false; b.load = 0 }
    for (let k = 0; k < s[4]; k++, o += STRIDE) {
      const b = this.bodies.get(s[o])
      if (!b) continue
      b.busy = s[o + 1] > 0
      b.load = s[o + 2]
    }
    if (this.onSound) for (const b of this.bodies.values()) this.listen(b)
  }

  /** Zavolá se, když je na mapě co slyšet. Poloha je v bodech světa. */
  onSound: ((what: 'beep' | 'alert' | 'scan' | 'thud' | 'stamp', x: number, y: number) => void) | null = null

  private listen(b: Body): void {
    const { kind } = b.o
    if (kind === 'frame') { if (b.load === 1 && b.was !== 1) this.onSound!('beep', b.x, b.y) }
    else if (kind === 'xray') {
      if (b.load === 1 && b.was !== 1) this.onSound!('alert', b.x, b.y)
      else if (b.busy && !b.worked) this.onSound!('scan', b.x, b.y)
    } else if (kind === 'counter') {
      if (b.load > 1 && b.was <= 1) this.onSound!('thud', b.x, b.y)
      else if (b.worked && !b.busy) this.onSound!('stamp', b.x, b.y)
    }
  }

  /** Kolik lidí je v záběru a na mapě a kolik polí pásů je vidět. Pro hlasitost ruchu. */
  crowd(view: Bounds): { people: number; belts: number } {
    let people = 0
    let belts = 0
    const p = this.people
    for (let k = 0; k < p.count; k++) {
      const id = p.ids[k]
      const x = (p.x1[id] - p.y1[id]) * HALF_W
      const y = (p.x1[id] + p.y1[id]) * HALF_H
      if (x > view.left && x < view.right && y > view.top && y < view.bottom) people++
    }
    for (const l of this.lanes) {
      const x = (l.x - l.y) * HALF_W
      const y = (l.x + l.y) * HALF_H
      if (x > view.left && x < view.right && y > view.top && y < view.bottom) belts += l.length
    }
    return { people, belts }
  }

  private progress(now: number): number {
    return Math.min(1, Math.max(0, (now - this.at) / (FRAME_MS * SLACK)))
  }

  /** Zásoby boxů a značky nad objekty, obnovuje se několikrát za sekundu. */
  setStatus(status: ObjectStatus[], overlay: boolean): void {
    this.badges = []
    const { returns, reclaim } = this.data.objects
    for (const s of status) {
      const b = this.bodies.get(s.id)
      if (!b) continue
      const { o } = b
      b.trays = s.trays
      const { length, width } = this.data.objects[o.kind]
      const [w, h] = o.rot % 2 ? [width, length] : [length, width]
      const x = b.x + ((w - h) / 2) * HALF_W
      const y = b.y + ((w + h) / 2) * HALF_H
      const belt = o.kind === 'belt' || o.kind === 'merger' || o.kind === 'splitter' || o.kind === 'crossing'
      // Nakládka volného gatu nemá problém, jen zatím nikomu nepatří.
      if (!o.usable && !(o.kind === 'loader' && o.airline < 0)) this.badges.push({ x, y: y - 52, frame: this.sprites.bubble('stuck') })
      if (returns && o.kind === 'returns') {
        // Barva varuje, když zásoba dochází.
        this.badges.push({ x, y: y - 44, frame: this.sprites.label(String(s.trays), s.trays < 3 ? C.queue : '#FFFFFF', C.ink) })
      } else if (reclaim && o.kind === 'reclaim' && s.trays > 0) {
        this.badges.push({ x, y: y - 34, frame: this.sprites.label(String(s.trays), s.trays >= this.data.reclaimLimit ? C.queue : '#FFFFFF', C.ink) })
      }
      if (overlay && belt) {
        const load = loadOf(s)
        if (load !== 'idle') this.badges.push({ x, y, frame: this.sprites.tint(load === 'jam' ? C.jam : load === 'busy' ? C.queue : C.good) })
      } else if (overlay && o.kind !== 'entrance' && o.kind !== 'returns') {
        const load = loadOf(s)
        const fill = load === 'jam' ? C.jam : load === 'busy' ? C.queue : load === 'good' ? C.good : '#FFFFFF'
        const light = load === 'jam' || load === 'good'
        this.badges.push({ x, y: y - 12, frame: this.sprites.label(`${Math.round(Math.max(s.working, 0) * 100)} %`, fill, light ? '#FFFFFF' : C.ink) })
      }
    }
  }

  setPreviews(list: Preview[]): void {
    this.previews = list
  }

  /** Naplní dávku vším, co je v záběru. Meze jsou v bodech světa. */
  draw(batch: Batch, now: number, view: Bounds): void {
    if (!this.data) return
    const t = this.progress(now)
    const time = (this.tick0 + (this.tick1 - this.tick0) * t) / TICKS
    const passed = Math.min(0.1, (now - this.last) / 1000)
    this.last = now
    batch.begin()
    for (const b of this.bodies.values()) {
      const goal = b.o.kind === 'counter' ? (b.load > 0 ? 1 : 0) : b.busy ? 1 : 0
      if (b.glow !== goal) b.glow = goal > b.glow ? Math.min(1, b.glow + passed * 5) : Math.max(0, b.glow - passed * 2.5)
    }
    const breath = 0.68 + 0.32 * Math.sin(time * 2.1)

    for (const p of this.low) if (inside(p.part.frame, p.x, p.y, view)) this.putPart(batch, p, time, breath)
    this.drawArrows(batch, time, view)

    this.collect(t, time, view)
    const order = this.order.subarray(0, this.n).sort()

    // Díly mimo svislý záběr se přeskočí hned, hloubka odpovídá výšce na obrazovce.
    let i = lowerBound(this.keys, (view.top - 40) / HALF_H)
    const end = lowerBound(this.keys, (view.bottom + TALL) / HALF_H)
    for (let k = 0; k <= this.n; k++) {
      const key = k < this.n ? order[k] : Infinity
      const depth = k < this.n ? Math.floor(key / SLOTS) / FINE - LIFT : Infinity
      for (; i < end && this.parts[i].key <= depth; i++) {
        const p = this.parts[i]
        if (inside(p.part.frame, p.x, p.y, view)) this.putPart(batch, p, time, breath)
      }
      if (k === this.n) break
      const d = key % SLOTS
      batch.put(this.dynFrame[d], this.dynX[d], this.dynY[d], this.dynMirror[d] === 1, this.dynAlpha[d])
    }

    for (const p of this.previews) {
      batch.put(this.sprites.preview(p.kind, p.rot, p.flip, p.bend, p.look), (p.x - p.y) * HALF_W, (p.x + p.y) * HALF_H, false, 0.75)
    }
    for (const b of this.bodies.values()) {
      // Pípnutí rámu a podezřelý box, který otevírá obsluha rentgenu.
      if (b.load !== 1 || (b.o.kind !== 'frame' && b.o.kind !== 'xray')) continue
      const x = b.o.kind === 'xray' ? b.x + HALF_W : b.x
      const y = b.y + (b.o.kind === 'xray' ? 2 : 1) * HALF_H - (b.o.kind === 'xray' ? 1.35 : 1.85) * RISE
      const alert = this.sprites.bubble('alert')
      if (inside(alert, x, y, view)) batch.put(alert, x, y)
    }
    for (const b of this.badges) if (inside(b.frame, b.x, b.y, view)) batch.put(b.frame, b.x, b.y)
  }

  private putPart(batch: Batch, p: Placed, time: number, breath: number): void {
    const { part, body } = p
    if (body && body.born > 0) {
      const t = (this.last - body.born) / LAND_MS
      if (t < 1) {
        // Dosedne shora a zpomalí. Kreslí se jen hlavní obrázek, světla počkají.
        if (t > 0) batch.put(part.frame, p.x, p.y - (1 - t) ** 3 * 22, false, Math.min(1, t * 3))
        return
      }
      body.born = 0
    }
    batch.put(part.phases ? part.phases[Math.floor(time * 4.6) % DOOR_PHASES] : part.frame, p.x, p.y)
    if (part.lit && body && body.glow > 0) batch.put(part.lit, p.x, p.y, false, body.o.kind === 'xray' ? body.glow * breath : body.glow)
  }

  private drawArrows(batch: Batch, time: number, view: Bounds): void {
    for (const l of this.lanes) {
      const shift = (time * this.data.beltSpeed * l.speed) % ARROW_STEP
      const frame = this.sprites.arrow(l.rot)
      const [ux, uy] = [DX[l.rot], DY[l.rot]]
      const x0 = (l.x - l.y) * HALF_W
      const y0 = (l.x + l.y) * HALF_H
      if (x0 < view.left - 200 || x0 > view.right + 200 || y0 < view.top - 120 || y0 > view.bottom + 120) continue
      for (let d = shift; d < l.length; d += ARROW_STEP) {
        // Na konci pásu šipka zmizí plynule, dál už nejede.
        const alpha = Math.min(1, l.fadeIn ? (d - 0.12) * 6 : 1, l.fadeOut ? (l.length - d - 0.12) * 6 : 1)
        if (alpha <= 0) continue
        const p = l.bend ? bendPoint(l.bend, d) : null
        const [u, v] = p ? [p.u, p.v] : [d - 0.5, 0]
        const x = l.x + ux * u - uy * v
        const y = l.y + uy * u + ux * v
        batch.put(p ? this.sprites.arrow(l.rot, p.angle) : frame, (x - y) * HALF_W, (x + y) * HALF_H, false, alpha)
      }
    }
  }

  /** Zařadí jednu pohyblivou věc. `x`, `y` jsou v polích, `z` je výška, `bias` posune pořadí. */
  private add(frame: Frame, x: number, y: number, z: number, mirror: boolean, view: Bounds, bias = 0, alpha = 1): void {
    const px = (x - y) * HALF_W
    const py = (x + y) * HALF_H - z * RISE
    if (px < view.left - 50 || px > view.right + 50 || py < view.top - 20 || py > view.bottom + 80) return
    if (this.n === this.dynX.length) this.widen()
    const i = this.n++
    this.dynFrame[i] = frame
    this.dynX[i] = px
    this.dynY[i] = py
    this.dynMirror[i] = mirror ? 1 : 0
    this.dynAlpha[i] = alpha
    // Hloubka a pořadové číslo v jednom čísle se seřadí naráz.
    this.order[i] = Math.floor((x + y + bias + LIFT) * FINE) * SLOTS + i
  }

  /** Je věc zrovna pod podlahou podjezdu? Na krytech u krajů je ještě vidět. */
  private isBelow(x: number, y: number): boolean {
    const [tx, ty] = [Math.floor(x), Math.floor(y)]
    const mode = this.below[ty * this.data.map.width + tx]
    if (!mode) return false
    const rot = mode >> 3
    const along = DX[rot] * (x - tx - 0.5) + DY[rot] * (y - ty - 0.5)
    return (!(mode & 1) || along > -0.36) && (!(mode & 2) || along < 0.36)
  }

  private widen(): void {
    const size = this.dynX.length * 2
    const grow = <T extends Float32Array | Float64Array | Uint8Array>(from: T, to: T): T => { to.set(from); return to }
    this.order = grow(this.order, new Float64Array(size))
    this.dynX = grow(this.dynX, new Float32Array(size))
    this.dynY = grow(this.dynY, new Float32Array(size))
    this.dynMirror = grow(this.dynMirror, new Uint8Array(size))
    this.dynAlpha = grow(this.dynAlpha, new Float32Array(size))
  }

  private collect(t: number, time: number, view: Bounds): void {
    this.n = 0
    const s = this.sprites
    const c = this.items
    for (let k = 0; k < c.count; k++) {
      const id = c.ids[k]
      const flags = c.state[id]
      const pose = c.pose[id]
      const look = pose >> LOOK_SHIFT
      const airline = (flags >> AIRLINE_SHIFT) & 7
      const frame = flags & IS_EMPTY ? s.emptyTray(pose & 3) : flags & IS_BAG ? s.suitcase(pose & 3, look, airline) : s.tray(pose & 3, look, (pose & HAS_LUGGAGE) !== 0, airline)
      const x = c.x0[id] + (c.x1[id] - c.x0[id]) * t
      const y = c.y0[id] + (c.y1[id] - c.y0[id]) * t
      if (this.isBelow(x, y)) continue
      this.add(frame, x, y, 0, false, view)
      if (flags & IS_ALERT) this.add(s.bubble('alert'), x, y, 0.78, false, view, 0.02)
    }

    const p = this.people
    for (let k = 0; k < p.count; k++) {
      const id = p.ids[k]
      const flags = p.state[id]
      const pose = p.pose[id]
      const x = p.x0[id] + (p.x1[id] - p.x0[id]) * t
      const y = p.y0[id] + (p.y1[id] - p.y0[id]) * t
      const moving = p.stride[id] > 0.001
      if (!moving && pose & FACES) p.dir[id] = pose & 3
      const dir = p.dir[id]
      const sit = !moving && (pose & SITS) !== 0
      const step = moving ? Math.floor((p.walked[id] - p.stride[id] * (1 - t) + 64) * STEPS_PER_TILE) & 3 : -1
      const look = pose >> LOOK_SHIFT
      const frame = !moving && pose & SPREADS ? s.spread(look, (flags >> AIRLINE_SHIFT) & 7, dir)
        : s.person(look, (flags >> AIRLINE_SHIFT) & 7, dir, step, (flags & CARRIES) !== 0, (flags & HAS_BAG) !== 0 && !(pose & WEIGHS), sit)
      this.add(frame, x, y, 0.03, mirrored(dir), view, sit ? 0.05 : 0)
      if (flags & (NEEDS_TRAYS | STUCK)) this.add(s.bubble(flags & NEEDS_TRAYS ? 'trays' : 'stuck'), x, y, sit ? 1.3 : 1.42, false, view, 0.02)
    }

    // Po silnici občas projede auto, na krajích se plynule objeví a zmizí.
    const span = this.data.map.height + 2 * ROAD_BEYOND
    for (let k = 0; k < Math.ceil(span / 20); k++) for (const front of [false, true]) {
      const along = (time * 3.2 + k * 20 + (front ? 9 : 0)) % span
      const y = front ? along - ROAD_BEYOND : span - along - ROAD_BEYOND
      const x = front ? -ROAD.far + 0.1 : -ROAD.middle + 0.1
      this.add(s.car((k * 2 + (front ? 1 : 0)) % 3, front), x, y, 0, false, view, 1.5, Math.min(1, along / 3, (span - along) / 3))
    }

    const h = this.porters
    for (let k = 0; k < h.count; k++) {
      const id = h.ids[k]
      const moving = h.stride[id] > 0.001
      const step = moving ? Math.floor((h.walked[id] - h.stride[id] * (1 - t) + 64) * STEPS_PER_TILE) & 3 : -1
      const frame = s.staff('porter', h.dir[id], { step, trays: Math.min(10, h.state[id]) })
      this.add(frame, h.x0[id] + (h.x1[id] - h.x0[id]) * t, h.y0[id] + (h.y1[id] - h.y0[id]) * t, 0.03, mirrored(h.dir[id]), view)
    }

    for (const b of this.bodies.values()) {
      const { o } = b
      for (const w of b.set.staff) this.add(this.workerFrame(b, w, time), o.x + w.x, o.y + w.y, w.z, mirrored(w.dir), view, 0.05)
      if (b.load > 1) {
        const tile = o.tiles[o.tiles.length - 1]
        const width = this.data.map.width
        this.add(s.suitcase((accessDir(o.rot, o.flip) + 2) % 4, b.load - 2, Math.max(0, o.airline)), (tile % width) + 0.5, Math.floor(tile / width) + 0.5, 0, false, view)
      }
      if (b.trays > 0 && o.kind === 'returns') this.add(s.stack(o.rot, 0.1, Math.min(b.trays, 20)), o.x + 0.5, o.y + 0.5, 0, false, view)
      if (b.trays > 0 && o.kind === 'reclaim') {
        // Prázdné boxy se vrší na konci výdeje.
        const [dx, dy] = [DX[o.rot], DY[o.rot]]
        const first = o.tiles[0]
        const width = this.data.map.width
        this.add(s.stack(o.rot, BELT_Z, Math.min(b.trays, 10)), (first % width) + 0.5 + dx * 1.1, Math.floor(first / width) + 0.5 + dy * 1.1, 0, false, view)
      }
    }
  }

  private workerFrame(b: Body, w: Post, time: number): Frame {
    const s = this.sprites
    if (w.who === 'agent') return s.staff('agent', w.dir, { work: b.busy ? workPhase(time + b.o.id) : undefined })
    if (w.who === 'guard') return s.staff('guard', w.dir, { wand: b.busy ? Math.round((0.5 + 0.5 * Math.sin(time * 4)) * 4) / 4 : 0 })
    return s.staff(w.who, w.dir, { sit: w.who === 'operator' })
  }
}

/** Jemnost hloubky a místo pro pořadové číslo v jednom čísle s dvojitou přesností. */
const FINE = 1024
const SLOTS = 65536
const LIFT = 64

function inside(f: Frame, x: number, y: number, v: Bounds): boolean {
  const left = x + f.x
  const top = y + f.y
  return left < v.right && left + f.w > v.left && top < v.bottom && top + f.h > v.top
}

function lowerBound(keys: Float32Array, value: number): number {
  let lo = 0
  let hi = keys.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (keys[mid] < value) lo = mid + 1
    else hi = mid
  }
  return lo
}

/** Roh pásu: z které strany se do něj vjíždí. */
function bendOf(o: MapObject): number {
  if (o.kind !== 'belt' || o.feed < 0) return 0
  return o.feed === (o.rot + 3) % 4 ? 1 : o.feed === (o.rot + 1) % 4 ? -1 : 0
}

/** Podoba objektu. Pás se sám zaoblí do rohu, podjezdy za sebou mají kryt jen na krajích. */
function lookOfObject(o: MapObject, number: number, at: Map<number, MapObject>, width: number): ObjectLook {
  const follows = (d: number) => {
    const x = (o.tiles[0] % width) + DX[d]
    const n = x < 0 || x >= width ? undefined : at.get(o.tiles[0] + DX[d] + DY[d] * width)
    return n?.kind === 'underpass' && n.rot === o.rot
  }
  const ends = o.kind !== 'underpass' ? 0 : (follows((o.rot + 2) % 4) ? 0 : 1) + (follows(o.rot) ? 0 : 2)
  return {
    kind: o.kind, rot: o.rot, flip: o.flip, airline: o.airline, filter: o.filter, filterOut: o.filterOut, number,
    bend: bendOf(o), ends,
    level: o.kind === 'counter' ? (o.level >= 2 ? 2 : 0) : o.kind === 'deposit' || o.kind === 'reclaim' || o.kind === 'shop' ? Math.min(1, o.level) : 0,
    variant: o.kind === 'shop' ? o.look : 0,
  }
}
