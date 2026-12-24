import { STRIDE } from '../sim/snapshot.ts'
import { heading } from './iso/heading.ts'

/** Větší skok mezi snímky není chůze, ale nová entita se stejným číslem. */
const MAX_JUMP = 4

/** Poslední dvě polohy entit jednoho druhu, podle jejich čísla. */
export class Track {
  /** Odkud a kam se entita mezi snímky posouvá. */
  x0 = new Float32Array(256)
  y0 = new Float32Array(256)
  x1 = new Float32Array(256)
  y1 = new Float32Array(256)
  /** Ušlá vzdálenost a její poslední přírůstek, podle nich se střídají nohy. */
  walked = new Float32Array(256)
  stride = new Float32Array(256)
  seen = new Int32Array(256)
  state = new Int32Array(256)
  pose = new Int32Array(256)
  dir = new Int32Array(256)
  ids = new Int32Array(256)
  count = 0

  /** `t` říká, jak daleko mezi minulými snímky je obraz teď. Odtud pohyb plynule naváže. */
  read(s: Float32Array, from: number, count: number, frame: number, t: number): void {
    this.count = count
    if (count > this.ids.length) this.ids = new Int32Array(count * 2)
    for (let k = 0, o = from; k < count; k++, o += STRIDE) {
      const id = s[o]
      if (id >= this.seen.length) this.grow(id)
      const x = s[o + 1]
      const y = s[o + 2]
      const dx = x - this.x1[id]
      const dy = y - this.y1[id]
      const recent = this.seen[id] === frame - 1
      if (recent && Math.abs(dx) + Math.abs(dy) < MAX_JUMP) {
        this.x0[id] += (this.x1[id] - this.x0[id]) * t
        this.y0[id] += (this.y1[id] - this.y0[id]) * t
        const d = Math.hypot(dx, dy)
        this.stride[id] = d
        // Po čtyřech krocích se chůze opakuje, číslo tak neroste donekonečna.
        this.walked[id] = (this.walked[id] + d) % 64
        this.dir[id] = heading(this.dir[id], dx, dy)
      } else {
        this.x0[id] = x
        this.y0[id] = y
        this.stride[id] = 0
        if (!recent) this.dir[id] = 0
      }
      this.x1[id] = x
      this.y1[id] = y
      this.state[id] = s[o + 3]
      this.pose[id] = s[o + 4]
      this.seen[id] = frame
      this.ids[k] = id
    }
  }

  private grow(id: number): void {
    const size = Math.max(id + 1, this.seen.length * 2)
    for (const k of ['x0', 'y0', 'x1', 'y1', 'walked', 'stride'] as const) {
      const a = new Float32Array(size)
      a.set(this[k])
      this[k] = a
    }
    for (const k of ['seen', 'state', 'pose', 'dir'] as const) {
      const a = new Int32Array(size)
      a.set(this[k])
      this[k] = a
    }
  }
}
