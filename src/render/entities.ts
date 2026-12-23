import { Particle, ParticleContainer, type Texture } from 'pixi.js'
import { AIRLINE_SHIFT, CARRIES, HAS_BAG, HEADER, IS_BAG, NEEDS_TRAYS, STRIDE, STUCK } from '../sim/snapshot.ts'
import { FRAME_MS } from '../worker/protocol.ts'
import { SPRITE_SCALE, type Atlas } from './atlas.ts'
import { TILE } from './theme.ts'

/** Větší skok mezi snímky není chůze, ale nová entita se stejným číslem. */
const MAX_JUMP = 4

/** Poslední dvě polohy entit jednoho druhu, podle jejich čísla. */
class Track {
  x0 = new Float32Array(256)
  y0 = new Float32Array(256)
  x1 = new Float32Array(256)
  y1 = new Float32Array(256)
  seen = new Int32Array(256)
  state = new Int32Array(256)
  ids = new Int32Array(256)
  count = 0

  read(s: Float32Array, from: number, count: number, frame: number): void {
    this.count = count
    if (count > this.ids.length) this.ids = new Int32Array(count * 2)
    for (let k = 0, o = from; k < count; k++, o += STRIDE) {
      const id = s[o]
      if (id >= this.seen.length) this.grow(id)
      const x = s[o + 1]
      const y = s[o + 2]
      const known = this.seen[id] === frame - 1 &&
        Math.abs(x - this.x1[id]) + Math.abs(y - this.y1[id]) < MAX_JUMP
      this.x0[id] = known ? this.x1[id] : x
      this.y0[id] = known ? this.y1[id] : y
      this.x1[id] = x
      this.y1[id] = y
      this.state[id] = s[o + 3]
      this.seen[id] = frame
      this.ids[k] = id
    }
  }

  private grow(id: number): void {
    const size = Math.max(id + 1, this.seen.length * 2)
    for (const k of ['x0', 'y0', 'x1', 'y1'] as const) {
      const a = new Float32Array(size)
      a.set(this[k])
      this[k] = a
    }
    for (const k of ['seen', 'state'] as const) {
      const a = new Int32Array(size)
      a.set(this[k])
      this[k] = a
    }
  }
}

/** Lidé a boxy. Všichni jsou v jednom ParticleContaineru, kreslí se jen ti v záběru. */
export class Entities {
  readonly layer = new ParticleContainer({
    dynamicProperties: { position: true, uvs: true, vertex: false, rotation: false, color: false },
  })
  private readonly atlas: Atlas
  private readonly people = new Track()
  private readonly boxes = new Track()
  private readonly porters = new Track()
  private readonly spare: Particle[] = []
  private frame = 1
  private at = 0
  private used = 0

  constructor(atlas: Atlas) {
    this.atlas = atlas
    this.layer.eventMode = 'none'
  }

  /** Po načtení jiné hry se staré polohy nesmí míchat s novými. */
  reset(): void {
    this.frame += 2
  }

  read(buffer: ArrayBuffer): void {
    const s = new Float32Array(buffer)
    this.frame++
    this.at = performance.now()
    this.people.read(s, HEADER, s[1], this.frame)
    this.boxes.read(s, HEADER + s[1] * STRIDE, s[2], this.frame)
    this.porters.read(s, HEADER + (s[1] + s[2]) * STRIDE, s[3], this.frame)
  }

  /** Rozmístí entity mezi posledními dvěma snímky. Meze záběru jsou v polích. */
  draw(now: number, left: number, top: number, right: number, bottom: number): void {
    const t = Math.min(1, Math.max(0, (now - this.at) / FRAME_MS))
    this.used = 0
    const a = this.atlas
    for (let k = 0; k < this.boxes.count; k++) {
      const id = this.boxes.ids[k]
      const flags = this.boxes.state[id]
      const set = a.airlines[(flags >> AIRLINE_SHIFT) & 7]
      this.put(this.boxes, id, t, flags & IS_BAG ? set.suitcase : set.tray, left, top, right, bottom)
    }
    for (let k = 0; k < this.people.count; k++) {
      const id = this.people.ids[k]
      const flags = this.people.state[id]
      const mood = flags & NEEDS_TRAYS ? 2 : flags & STUCK ? 1 : 0
      const load = (flags & CARRIES ? 1 : 0) + (flags & HAS_BAG ? 2 : 0)
      this.put(this.people, id, t, a.airlines[(flags >> AIRLINE_SHIFT) & 7].people[mood * 4 + load], left, top, right, bottom)
    }
    for (let k = 0; k < this.porters.count; k++) {
      const id = this.porters.ids[k]
      this.put(this.porters, id, t, this.porters.state[id] > 0 ? a.porterLoaded : a.porter, left, top, right, bottom)
    }
    const list = this.layer.particleChildren
    if (list.length !== this.used) {
      while (list.length > this.used) this.spare.push(list.pop() as Particle)
      this.layer.update()
    }
  }

  private put(
    from: Track, id: number, t: number, texture: Texture,
    left: number, top: number, right: number, bottom: number,
  ): void {
    const x = from.x0[id] + (from.x1[id] - from.x0[id]) * t
    const y = from.y0[id] + (from.y1[id] - from.y0[id]) * t
    if (x < left || x > right || y < top || y > bottom) return
    const list = this.layer.particleChildren
    let p = list[this.used] as Particle | undefined
    if (!p) {
      p = this.spare.pop() ?? new Particle({ texture, anchorX: 0.5, anchorY: 0.5, scaleX: SPRITE_SCALE, scaleY: SPRITE_SCALE })
      list.push(p)
      this.layer.update()
    }
    this.used++
    p.x = x * TILE
    p.y = y * TILE
    p.texture = texture
  }
}
