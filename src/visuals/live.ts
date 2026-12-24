import { airlines } from '../data/airlines.ts'
import { makeContract } from '../data/contracts.ts'
import { sharedLine } from '../data/layouts.ts'
import { beltSuitcase, tray } from '../render/iso/bags.ts'
import { C, face, Model, paint, project, type G, type Prim } from '../render/iso/iso.ts'
import { BELT_Z, objectModel, wallModel, workPhase } from '../render/iso/objects.ts'
import { gateSpot } from '../data/gate.ts'
import { heading } from '../render/iso/heading.ts'
import { LOOKS, person, STAFF } from '../render/iso/people.ts'
import { Sim } from '../sim/sim.ts'
import { AIRLINE_SHIFT, CARRIES, HAS_BAG, HEADER, IS_BAG, NEEDS_TRAYS, STRIDE, STUCK } from '../sim/snapshot.ts'
import { feedOf } from '../sim/belts/cells.ts'
import { FILTER_ALERT, State, type GameObject } from '../sim/state.ts'
import { accessDir, DX, DY } from '../sim/world/geometry.ts'

export const LIVE_W = 39 * 32 + 40
export const LIVE_H = 39 * 16 + 90

interface Dot { x: number; y: number; dir: number; moving: boolean }

/** Simulace přímo na stránce, nakreslená izometricky. */
export class Live {
  private readonly sim = new Sim({ seed: 3, contracts: [makeContract('regional', 0, { bagShare: 60 }), makeContract('regional', 1, { bagShare: 60 })] })
  private before = new Map<string, Dot>()
  private after = new Map<string, Dot>()
  private list: { key: string; group: number; id: number; flags: number }[] = []
  private rest = 0
  private time = 0

  constructor() {
    this.sim.build(sharedLine)
    this.sim.step(1500)
    this.read()
    this.read()
  }

  advance(seconds: number): void {
    this.time += seconds
    this.rest += Math.min(seconds, 0.2) * 20
    while (this.rest >= 1) {
      this.rest--
      this.sim.step()
      this.read()
    }
  }

  private read(): void {
    const s = new Float32Array(this.sim.snapshot(null))
    this.before = this.after
    this.after = new Map()
    this.list = []
    let o = HEADER
    for (let group = 0; group < 3; group++) for (let n = 0; n < s[group + 1]; n++, o += STRIDE) {
      const key = `${group}:${s[o]}`
      const old = this.before.get(key)
      const dx = s[o + 1] - (old?.x ?? s[o + 1])
      const dy = s[o + 2] - (old?.y ?? s[o + 2])
      const moving = Math.abs(dx) + Math.abs(dy) > 0.001
      const dir = heading(old?.dir ?? 0, dx, dy)
      this.after.set(key, { x: s[o + 1], y: s[o + 2], dir, moving })
      this.list.push({ key, group, id: s[o], flags: s[o + 3] })
    }
  }

  draw(g: G): void {
    const w = this.sim.world
    face(g, [project(0, 0), project(w.width, 0), project(w.width, w.height), project(0, w.height)], C.floor)
    g.strokeStyle = C.grid
    g.lineWidth = 1
    g.beginPath()
    for (let x = 0; x <= w.width; x++) { g.moveTo(...project(x, 0)); g.lineTo(...project(x, w.height)) }
    for (let y = 0; y <= w.height; y++) { g.moveTo(...project(0, y)); g.lineTo(...project(w.width, y)) }
    g.stroke()

    const prims: Prim[] = []
    for (let y = 0; y < w.height; y++) if (!w.objectAt[y * w.width + w.wallX]) prims.push(...wallModel(w.wallX, y).prims)
    let gates = 0
    for (const o of w.objects.values()) {
      prims.push(...objectModel(o.kind, o.x, o.y, o.rot, o.flip, {
        airline: airlines[o.airline], move: this.time, trays: o.trays,
        level: o.level, filterAlert: o.filter === FILTER_ALERT,
        filter: airlines[o.filter] ?? null, filterOut: o.filterOut, bend: this.bend(o), ends: 3, number: o.kind === 'gate' ? ++gates : 0, active: this.active(o),
        work: this.working(o) ? workPhase(this.time + o.id) : undefined,
      }).prims)
    }
    for (const e of this.list) {
      const a = this.before.get(e.key) ?? this.after.get(e.key)!
      const b = this.after.get(e.key)!
      const t = Math.abs(a.x - b.x) + Math.abs(a.y - b.y) > 3 ? 1 : this.rest
      const x = a.x + (b.x - a.x) * t
      const y = a.y + (b.y - a.y) * t
      const airline = airlines[(e.flags >> AIRLINE_SHIFT) & 7]
      if (e.group === 1) {
        const owner = w.boxes.f.owner[e.id]
        const look = LOOKS[owner % LOOKS.length]
        const cell = w.boxes.f.ref[e.id]
        const rot = Math.max(0, w.cells.dir[cell] ?? 0)
        if (e.flags & IS_BAG) prims.push(...beltSuitcase(x, y, BELT_Z, rot, w.boxes.f.shape[e.id], airline).prims)
        else {
          const first = (w.boxes.f.shape[e.id] ?? 0) === 1
          prims.push(...tray(x, y, BELT_Z, rot, { type: first ? look.bag : 'things', variant: first ? look.variant : e.id % 3, airline }).prims)
        }
        continue
      }
      const pose = { dir: b.dir, step: b.moving ? Math.floor(this.time * 7 + e.id) % 4 : -1 }
      let look = STAFF.porter
      let draw: (g: G) => void
      if (e.group === 0) {
        look = LOOKS[e.id % LOOKS.length]
        const p = w.people.f
        const o = w.objects.get(p.station[e.id])
        if (o && !b.moving) pose.dir = this.facing(o, x, y, pose.dir)
        let sit = false
        if (p.state[e.id] === State.GATE_WAIT && o && !b.moving) {
          const spot = gateSpot(p.slot[e.id])
          sit = spot.sit
          pose.dir = spot.look === 0 ? 0 : spot.look > 0 ? 1 : 3
        }
        let bag = (e.flags & HAS_BAG) !== 0
        if (bag && o?.kind === 'counter' && p.state[e.id] === State.SERVE) {
          // Při odbavení kufr leží na váze.
          bag = false
          const scale = o.tiles[o.tiles.length - 1]
          prims.push(...beltSuitcase((scale % w.width) + 0.5, Math.floor(scale / w.width) + 0.5, BELT_Z, (accessDir(o.rot, o.flip) + 2) % 4, w.boxes.f.shape[p.bag[e.id]], airline).prims)
        }
        draw = (c) => person(c, look, airline, {
          ...pose, sit, hand: (e.flags & CARRIES) !== 0, bag, bagVariant: w.boxes.f.shape[Math.max(0, p.bag[e.id])],
          mood: e.flags & NEEDS_TRAYS ? 'trays' : e.flags & STUCK ? 'stuck' : undefined,
        })
      } else draw = (c) => person(c, look, airlines[0], { ...pose, trays: e.flags })
      prims.push(...new Model(x - 0.5, y - 0.5, 1, 1).sprite(0.5, 0.5, 0.04, 0.3, 1.3, draw).prims)
    }
    paint(g, prims)
  }

  private bend(o: GameObject): number {
    const feed = feedOf(this.sim.world, o)
    return feed < 0 ? 0 : feed === (o.rot + 3) % 4 ? 1 : feed === (o.rot + 1) % 4 ? -1 : 0
  }

  /** Rentgen skenuje, rámem někdo prochází, na váze leží kufr. */
  private active(o: GameObject): boolean {
    const w = this.sim.world
    const c = w.cells
    if (o.kind === 'xray') { for (let i = o.cell; i < o.cell + o.length; i++) if (c.slow[i] && c.item[i] >= 0 && c.prog[i] < 120) return true }
    if (o.kind === 'frame') return o.slots.some((i) => i >= 0 && w.people.f.state[i] === State.SERVE)
    if (o.kind === 'counter') return c.item[o.cell + o.length] >= 0 || o.slots.some((i) => i >= 0 && w.people.f.state[i] === State.SERVE && w.people.f.bag[i] >= 0)
    return false
  }

  /** Odbavuje právě někoho pracovník u pultu? */
  private working(o: GameObject): boolean {
    const p = this.sim.world.people.f
    return o.kind === 'counter' ? o.slots.some((i) => i >= 0 && p.state[i] === State.SERVE)
      : o.kind === 'gate' && (this.sim.world.flights.get(o.flight)?.open ?? false)
  }

  /** Stojící člověk se dívá na svou stanici. */
  private facing(o: { x: number; y: number; tiles: number[] }, x: number, y: number, dir: number): number {
    for (let d = 0; d < 4; d++) {
      const t = (Math.floor(y) + DY[d]) * this.sim.world.width + Math.floor(x) + DX[d]
      if (o.tiles.includes(t)) return d
    }
    return dir
  }
}
